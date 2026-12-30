// mods/visualizer-lanterne/lanternLayout.mjs
// 舞台几何：哪一段是夜空、哪一段是水面、一行灯沿水面排成多宽、每盏灯落在哪。
// 全部是纯几何，不碰 DOM，也不读时钟——给同一个宽度、高度、灯数与字号，
// 任何时候都排在同一条弧线上，缩放窗口、暂停、拖动进度都是同一幅画。

import { clamp, TAU } from './lanternMath.mjs';
import { between, hashRandom } from './lanternRandom.mjs';
import { depthSpeed, worldScale } from './lanternPerspective.mjs';

/** 汉字的视觉宽度；拉丁字母与数字按半个字折算。 */
export const WIDE_CHAR = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;

export const tokenEmWidth = (text) => {
    const width = Array.from(text).reduce((sum, char) => sum + (WIDE_CHAR.test(char) ? 1 : 0.55), 0);
    return width > 0 ? width : 1;
};

/** 舞台的几条水平线：夜空占上面，水面从 horizon 往下，灯排在 baseY 上。 */
export const resolveStage = (width, height) => ({
    width,
    height,
    horizon: height * 0.38,
    baseY: height * 0.76,
    moon: { x: width * 0.78, y: height * 0.185, r: Math.min(width, height) * 0.115 },
});

/** 灯与灯之间的空当（以字号为单位）。 */
export const TOKEN_GAP = 0.34;
/** 整行排出来最多占屏宽的比例：最长的那一行按这个比例定整首歌的字号，短句排得窄一些。 */
export const LINE_FILL = 0.86;
/** 整行尽量围绕屏幕这条水平比例居中：偏左一些，让每行的第一盏灯更靠近屏幕中心。 */
export const LINE_OFFSET = 0.4;
/** 整行左右最多铺到屏幕边上的这两条比例：长句往右摊开，首灯不越过去。 */
export const LINE_LEFT = 0.12;
export const LINE_RIGHT = 0.98;
/** 相邻两盏灯的空当在这个比例上下随机：一行里各段宽窄不一，像被水推着走而不是量出来的格子。 */
export const GAP_JITTER = 0.8;
/** 灯心离地平线 / 屏幕底至少留这么多字号：偏移量再大也不把灯上的字顶出地平线、灯身掉出水面。 */
const ROW_TOP_MARGIN = 1.6;
const ROW_BOTTOM_MARGIN = 0.35;
/** 一盏灯（连同它上面那一个字）最大能有多大：再短的行也不越过这一档，按屏高的比例走。 */
export const MAX_SIZE = 96;
/** 屏幕不够高时按这个比例收小，免得一排灯顶到天花板。 */
export const MAX_SIZE_RATIO = 0.135;

/** 一行灯整行排出来有多宽（以字号为单位）：字宽之和加上字与字之间的空当。 */
const lineEm = (tokens) => tokens.reduce((sum, token) => sum + tokenEmWidth(token.text), 0)
    + TOKEN_GAP * Math.max(0, tokens.length - 1);

/**
 * 整首歌共用的字号（像素）：按最长的一行定，保证每个字都排得下。
 * 所有行都用这一个字号，短句只是排得窄——不同行的灯初始大小一致。
 * `size` 是旋钮，`fontScale` 是用户的全局歌词字号；两头都乘在自动缩好的一档上。
 */
export const resolveSongSize = (tokenLists, stage, { size = 1, fontScale = 1 } = {}) => {
    const widest = tokenLists.reduce((max, tokens) => Math.max(max, lineEm(tokens)), 0);
    const cap = Math.min(MAX_SIZE, stage.height * MAX_SIZE_RATIO);
    const fitted = widest > 0 ? clamp((stage.width * LINE_FILL) / widest, 16, cap) : cap;
    return fitted * size * fontScale;
};

/**
 * 一行灯怎么摆：整行沿水面排成一道很浅的弧。
 * 字号由调用方给（`fontPx`，整首歌共用的那一个，见 `resolveSongSize`；0 或负数当没给），
 * 没给就按这一行自己排得下的最大字号算。`size` 是旋钮，`fontScale` 是用户的全局歌词字号。
 * `offsetX` / `offsetY` 是初始位置的偏移量（屏宽 / 屏高的比例，正数往右、往下），整行一起挪。
 */
export const resolveLineLayout = (tokens, stage, { size = 1, fontScale = 1, seed = 0, fontPx = 0, offsetX = 0, offsetY = 0 } = {}) => {
    const count = tokens.length;
    if (count === 0) return { size: 0, slots: [], totalWidth: 0 };
    const ems = tokens.map((token) => tokenEmWidth(token.text));
    const totalEm = ems.reduce((sum, em) => sum + em, 0) + TOKEN_GAP * (count - 1);
    const fitted = clamp((stage.width * LINE_FILL) / totalEm, 16, Math.min(MAX_SIZE, stage.height * MAX_SIZE_RATIO));
    const px = Number.isFinite(fontPx) && fontPx > 0 ? fontPx : fitted * size * fontScale;
    const lineWidth = totalEm * px;
    // 每段空当在 TOKEN_GAP 上下随机（±GAP_JITTER），再减掉这一行的均值：整行宽度与字号照旧，
    // 只是一行里各段宽窄不同——同一句歌词每次排在同一条弧上，不同行、不同句不一样。
    const random = hashRandom('gap', seed, tokens.map((token) => token.text).join('|'));
    const span = Math.max(0, count - 1);
    const offsets = Array.from({ length: span }, () => (random() * 2 - 1) * GAP_JITTER * 0.5);
    const mean = span > 0 ? offsets.reduce((total, offset) => total + offset, 0) / span : 0;
    const gaps = offsets.map((offset) => (1 + offset - mean) * TOKEN_GAP * px);
    // 围绕 LINE_OFFSET 居中；长句摆不下就往右摊开，首灯始终留在屏幕左侧之内。
    const center = clamp(
        stage.width * LINE_OFFSET,
        stage.width * LINE_LEFT + lineWidth / 2,
        stage.width * LINE_RIGHT - lineWidth / 2,
    );
    const left = clamp(center - lineWidth / 2 + stage.width * offsetX, 0, Math.max(0, stage.width - lineWidth));
    // 上下偏移整行一起挪；夹在水面之内，灯上的字不越过地平线、灯身不掉出屏幕。
    const top = stage.horizon + px * ROW_TOP_MARGIN;
    const bottom = stage.height - px * ROW_BOTTOM_MARGIN;
    const rowY = clamp(stage.baseY + stage.height * offsetY, Math.min(top, stage.baseY), Math.max(bottom, stage.baseY));
    let cursor = left;
    const slots = ems.map((em, index) => {
        const x = cursor + (em * px) / 2;
        cursor += em * px + (gaps[index] ?? 0);
        const arc = count > 1 ? Math.sin((Math.PI * index) / (count - 1)) : 0.5;
        return { x, y: clamp(rowY - arc * px * 0.16, top, bottom) };
    });
    return { size: px, slots, totalWidth: lineWidth };
};

/** 远处水面上无字闲灯的位置格数：每一格按 `rate`（旋钮「闲灯概率」）决定出不出灯。 */
export const AMBIENT_BOATS = 14;
/** 闲灯走水平水路，因此只生成在远水那条带里（深度 0.04..0.18），不挤进近景歌词灯的水线。 */
export const AMBIENT_DEPTH = { far: 0.04, near: 0.18 };
/** 一盏闲灯从右缘外到左缘外走过的宽度（屏宽的倍数）。 */
const AMBIENT_SPAN = 1.22;
/**
 * 闲灯的大小与速度都按 `lanternPerspective` 同一条曲线来，和歌词灯共用一套近大远小：
 * 同一水面深度上两批灯一样大，远处的灯又小又慢，近处的大且快，不再另设尺寸上限。
 */
const AMBIENT_SPEED = 42;
/** 升空纸灯的大小（像素）与上升速度（像素每秒）：同样是越小的飞得越慢（约 20..35 秒升一趟）。 */
const SKY_SIZE = { small: 6, large: 11 };
const SKY_SPEED = { base: 0, perSize: 1.2 };
/** 闲灯概率的默认值：schema 里也是这个数；1 是改这一档之前的老样子，每格都出灯。 */
export const AMBIENT_RATE = 1;

/**
 * 不含歌词的闲灯：从画面**右侧远处**入画、贴着远处水面向左漂的无字河灯，以及往夜空升的纸灯。
 * 只由时间、种子与 `rate`（0..1，每格灯出现的概率，默认 `AMBIENT_RATE`）算出来：
 * 每盏灯照自己的深度定大小与速度（共用 `lanternPerspective`），相位各不相同，
 * 两端淡入淡出，所以不会在某个时刻突然出现或消失；同一首歌、同一时刻、同一个概率画出来总一样。
 */
export const resolveAmbient = (time, stage, seed, rate = AMBIENT_RATE, { lyricSize = 60, baselineY = stage.baseY } = {}) => {
    const chance = clamp(Number.isFinite(rate) ? rate : AMBIENT_RATE, 0, 1);
    const boats = [];
    const sky = [];
    const random = hashRandom(seed, 'ambient');
    const waterSpan = Math.max(1, stage.height - stage.horizon);
    const span = stage.width * AMBIENT_SPAN;
    // 闲灯与这一首歌的歌词灯用同一档最大尺寸：不同歌词长度的歌，闲灯也不会忽大忽小。
    const fullSize = clamp(Number.isFinite(lyricSize) && lyricSize > 0 ? lyricSize : 60, 16, MAX_SIZE);
    for (let index = 0; index < AMBIENT_BOATS; index += 1) {
        const depth = random();
        const phase = random() * TAU;
        const offsetRoll = random();
        const gate = random();
        if (gate >= chance) continue;
        const boatDepth = AMBIENT_DEPTH.far + depth * (AMBIENT_DEPTH.near - AMBIENT_DEPTH.far);
        const y = stage.horizon + waterSpan * boatDepth;
        // 按远水这盏灯自己的深度定尺寸：贴地平线的闲灯持续变小，越近越大，和歌词灯同一条全屏曲线。
        const size = fullSize * worldScale(boatDepth);
        // 速度只由深度定（同一深度的灯速度相同，越远越慢），因此按大小排就是按速度排。
        const speed = AMBIENT_SPEED * depthSpeed(boatDepth);
        const period = span / speed;
        const offset = offsetRoll * period;
        const u = (((time + offset) % period) + period) % period / period;
        const edge = Math.min(1, u / 0.14, (1 - u) / 0.14);
        boats.push({
            // 从右缘之外飘进来、从左缘出去；纵向只在远处那条带里，越远越小越淡。
            x: stage.width * 1.08 - u * span,
            y,
            size,
            speed,
            depth: boatDepth,
            alpha: clamp(edge, 0, 1) * (0.3 + depth * 0.46),
            phase,
            layerDepth: depth,
        });
    }
    const rise = stage.horizon * 0.92;
    for (let index = 0; index < 6; index += 1) {
        const size = between(random, SKY_SIZE.small, SKY_SIZE.large);
        const lane = between(random, 0.1, 0.9);
        const sway = between(random, 0.3, 0.7);
        const offsetRoll = random();
        const gate = random();
        if (gate >= chance) continue;
        const period = rise / (SKY_SPEED.base + size * SKY_SPEED.perSize);
        const offset = offsetRoll * period;
        const u = (((time + offset) % period) + period) % period / period;
        const edge = Math.min(1, u / 0.15, (1 - u) / 0.15);
        sky.push({
            x: stage.width * lane + Math.sin(time * 0.4 + index * 1.7) * 14 * sway,
            y: stage.horizon - 10 - u * rise,
            size,
            alpha: clamp(edge, 0, 1) * 0.95,
            phase: index * 2.1,
        });
    }
    return { boats, sky };
};

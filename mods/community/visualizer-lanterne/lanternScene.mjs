// mods/visualizer-lanterne/lanternScene.mjs
// 一帧里河面上有什么：每盏灯的位置、大小、明暗与文字浓度，全部只由「当前歌词时间」
// 算出来，不累加。于是暂停就停在那儿、拖动进度不会留下半开的动画、导出和播放看到同一帧。
//
// 一盏灯的一生（时间都是歌词时钟的秒）：
//   1. 出生前 FLOAT_IN 秒：在自己排好的水面上浮现（透明度渐入，灯一出来就是排好的成品大小、不在初始时缩放；
//      字号整首歌共用，不同行的灯初始一样大）；
//   2. 到这个词 / 字开口的那一刻（token.start）点亮：文字由冷色渐变成灯火色，同时出一圈涟漪；
//      那一刻灯心就在涟漪处的槽位上（位置只由「点亮了多久」决定，开口前后不换位置）；
//   3. 点亮后先 HOLD 秒留在原位，再在 DRIFT_RAMP 里平滑起步，之后沿水路走完自己那一段：
//      先快后慢（速度按 `DRIFT_DECAY` 衰减到 `DRIFT_FLOOR` 并保持，不停住）：一直往左后方漂，
//      横向走完自己那段路就到屏幕左缘外被裁掉，纵向（往地平线收近、缩小变暗）用
//      `approach(effort * DEPTH_RATE)` 指数趋近——**一直在往后退、退不到头，越退越慢**，
//      不会退到某条线就钉住、只省下横向在动；
//      **每盏灯从自己的点亮时刻起算**（`driftDistance(igniteAge)`，不是整行从开口起算）：
//      先说哪个字，哪盏灯才动，先亮的走得远、后亮的还在原位等着；越靠右的灯离消失点远、
//      每秒走的像素更多（透视）；纵深退得比横向快 `DEPTH_RATE` 倍，同屏的上一行因此和新开口的一行错开；
//   4. 字先走：这一句唱完（endTime）后字在 TEXT_FADE 秒内淡掉，换行时上一行的字在
//      LINE_TEXT_FADE 秒内淡掉，屏幕上可以同时读到两行歌词的文字；
//   5. 灯后走：灯比字晚很多才开始淡（FADE_FROM 起、FADE_LENGTH 秒内淡干净）。

import { clamp, easeOutCubic, smoothStep, smoothStepIntegral } from './lanternMath.mjs';
import { hashRandom, n1 } from './lanternRandom.mjs';
import { waterDepth, worldLanternSize } from './lanternPerspective.mjs';

/** 灯在开口前多久浮出水面。 */
export const FLOAT_IN = 0.5;
/** 点亮后先留在原位多久再顺水漂走（旋钮「起步延时」的默认值）。 */
export const HOLD = 0.55;
/** 从静止起步到最快那一档要多久：起步之后立刻开始减速（先快后慢）。 */
export const DRIFT_RAMP = 0.6;
/**
 * 过了最快那一档之后，速度按指数衰减到 `DRIFT_FLOOR`（原来那份速度的几分之几）：
 * 时间常数 `DRIFT_DECAY` 秒。`DRIFT_FLOOR` 不为 0，灯就一直贴着水面慢慢漂，不会停住。
 */
export const DRIFT_DECAY = 2.5;
export const DRIFT_FLOOR = 0.3;
/**
 * 漂流的速率范围（每秒走完「自己到消失点」这条路的多大比例，1 是走完全程）：
 * 一行共用一个速率（`lineDriftPace`），每盏灯沿自己到消失点的那条斜线、从自己的点亮
 * 时刻起按这个比例走，所以靠右的灯每秒走的像素更多（近快远慢的透视）。
 * 具体取多少由「这一行的字都唱完之后、最后一个字也来得及走出左缘」定，再夹进这个范围：
 * 唱得慢就漂得慢（字读得完），行短就漂得快（不堆在河面上）。
 */
export const DRIFT_PACE_MIN = 0.04;
export const DRIFT_PACE_MAX = 0.4;
/** 整行漂出屏幕左侧比字淡干净再晚这么多秒：字先走、灯后隐。 */
export const DRIFT_TAIL = 1.5;
/**
 * 点亮后多久开始淡出灯、淡多久。灯现在是一路漂出屏幕左缘被裁掉的，这个尾巴只给走得特别
 * 慢的灯（长句慢歌的最后那几盏）收尾：它走到 `MAX_AGE` 还没出屏，就在屏内慢慢隐去。
 */
export const FADE_FROM = 18;
export const FADE_LENGTH = 6;
/** 点亮后最多活多久（淡干净之后不再画）。 */
export const MAX_AGE = FADE_FROM + FADE_LENGTH;
/**
 * 词速关联度（旋钮「词速-漂流关联度」）拉到 1 时的两个换算：
 * - `WORD_RATE_PACE`：每秒唱几个词（灯）× 它 = 进度速率，也就是「快歌漂得快、慢歌漂得慢」的系数；
 * - `LINK_LIFETIME`：关联度拉满时灯多活几秒。慢歌漂得慢，不延长寿命就会在屏幕中间淡掉。
 */
export const WORD_RATE_PACE = 0.065;
export const LINK_LIFETIME = 10;
/** 这一句唱完之后，字多久淡干净（灯还在漂）。 */
export const TEXT_FADE = 12;
/** 下一行开口之后，上一行的字多久淡干净：留够时间，让屏幕上能同时读到两行歌词的文字。 */
export const LINE_TEXT_FADE = 6;

/**
 * 这一帧归哪一行：取「已经浮出水面」的最后一行（比开口早 `lead` 秒算起）。
 * 行间空档里上一句的灯还漂在河上，所以时间过了末尾也还是那一行。
 */
export const activeLineIndex = (lines, time, lead = FLOAT_IN) => {
    let found = -1;
    for (let index = 0; index < lines.length; index += 1) {
        const start = lines[index]?.startTime;
        if (!Number.isFinite(start)) continue;
        if (time >= start - lead) found = index;
        else break;
    }
    return found;
};

/** 起步前先停多久：没给或给了不是数的就用默认的 `HOLD`。 */
const waitOf = (hold) => (Number.isFinite(hold) && hold >= 0 ? hold : HOLD);

/** 关联度夹进 0..1：缺的、不是数的当 0（就是老样子）。 */
const linkOf = (wordLink) => clamp(Number.isFinite(wordLink) ? wordLink : 0, 0, 1);

/** 漂流速度倍率：缺的、不是数的当 1（旋钮「漂流速度」夹在 0.4..2）。 */
const driftOf = (drift) => (Number.isFinite(drift) && drift > 0 ? drift : 1);

/**
 * 一盏灯能活多久：`fadeFrom` 起开始淡、`maxAge` 之后不再画。
 * 关联度把两者一起按 `LINK_LIFETIME` 拉长——慢歌漂得慢，寿命够长才走得到屏幕左缘。
 */
export const lanternLife = (wordLink = 0) => {
    const fadeFrom = FADE_FROM + LINK_LIFETIME * linkOf(wordLink);
    return { fadeFrom, maxAge: fadeFrom + FADE_LENGTH };
};

/**
 * 漂流的速度倍率（以最快那一档的 1.0 为尺子，age 是这盏灯点亮之后过了多久）：
 * HOLD 内为 0，随后在 DRIFT_RAMP 里平滑起步到 1，之后按指数衰减到 `DRIFT_FLOOR`
 * 并一直保持——**先快后慢**：刚放手时被水推出去，越往后越慢，但不停住。
 * 全程连续，没有跳变。
 */
export const driftSpeed = (age, hold = HOLD) => {
    const left = age - waitOf(hold);
    if (!(left > 0)) return 0;
    if (left < DRIFT_RAMP) return smoothStep(left / DRIFT_RAMP);
    return DRIFT_FLOOR + (1 - DRIFT_FLOOR) * Math.exp(-(left - DRIFT_RAMP) / DRIFT_DECAY);
};

/**
 * 一盏灯「已经漂了多远」：`driftSpeed` 从 0 到 age 的定积分（单位是「最快档秒」），
 * `age` 是这盏灯点亮之后过了多久。位置只由时间算出来，不累加。
 */
export const driftDistance = (age, hold = HOLD) => {
    const left = age - waitOf(hold);
    if (!(left > 0)) return 0;
    const ramp = Math.min(left, DRIFT_RAMP);
    const ramped = DRIFT_RAMP * smoothStepIntegral(ramp / DRIFT_RAMP);
    const after = left - ramp;
    return ramped + DRIFT_FLOOR * after + (1 - DRIFT_FLOOR) * DRIFT_DECAY * (1 - Math.exp(-after / DRIFT_DECAY));
};

/**
 * 指数趋近：`1 - e^(-effort)`，**永远朝 1 走、到不了 1**——灯越漂越慢但一直在漂，
 * 不会走到某个位置就钉住、只剩下别的方向在动。
 * `effort` 是 `driftDistance` 攒出来的「漂了多远」，它一直线性增长（`DRIFT_FLOOR` 不为 0）。
 */
export const approach = (effort) => 1 - Math.exp(-Math.max(0, effort));

/**
 * 远处水面的消失点：就在屏幕左缘之外一点点，贴着地平线。
 * 放在「屏外不远」而不是很远处，灯在屏内要走的路程比例才够大：快出屏时已经走掉一整段，
 * 缩得小、抬得高，像真的退远了。
 */
export const VANISHING = { xRatio: -0.35, aboveHorizon: 0.01 };
/**
 * 走到最远处后整排还留多宽（相对原宽）：0 是全部收拢到消失点，1 是平行漂走。
 * 收得比 `FAR_SHRINK` 更拢，整排退远时不会摊成一片；远处灯的实际尺寸再叠
 * 全屏的深度曲线（`worldLanternSize`），不比同深度的闲灯大。
 */
const FAR_SPREAD_X = 0.12;
/** 走到最远处后离地平线还留多高（相对原位到地平线的高度）。 */
const FAR_SPREAD_Y = 0.05;
/** 最远处每条航道的偏移（像素）：让远处的灯不在同一条线上，但也不散成一片。 */
const FAR_LANE = { x: 6, y: 8 };
/**
 * 到最远处时缩到原样子的多少、暗下去多少。两者按 `p ^ FAR_EXP` 走（略高于线性）：
 * 近处几乎不缩，走出去后持续变小变暗，配合靠近地平线形成近大远小。
 */
const FAR_SHRINK = 0.7;
const FAR_DIM = 0.55;
const FAR_EXP = 1.05;
/** 退远后纵向扩开的范围（相对当前灯高的倍数）：同一行前后错开、不同行也拉出距离。 */
const FAR_EXPAND_Y = 0.62;
/** 灯身右沿离屏幕左缘不到这么多屏宽时就淡到看不见：滑出去是被裁掉，不是突然消失。 */
const EDGE_FADE = 0.04;
/**
 * 纵深（往地平线收近、缩小变暗）的推进速度是「漂了多远」的这么多倍：
 * `depthProgress = approach(effort * DEPTH_RATE)`。整排一边往左漂、一边更快地沉向远处，
 * 同屏的上一行很快就退到水面远处置，给刚开口的新一行让出近处的水线——不同行之间靠
 * 「前后运动的速度和距离」分开，而不是把各行摆在固定的带上。
 * 取 4 是量出来的（1280×720，8 句×3.6 秒，短句 / 长句 / 中英混排 / 慢歌）：
 * 取 1.5..2.5 时上一行的后几盏还留在近处、和刚开口的一行压字（慢歌相邻行相压的帧率
 * 22% 上下），取 5 时压字更少但灯在屏内就缩得比走得快（逐帧最大速度 255 px/s 起、
 * 慢歌也有 227）。4 在两者之间：灯在屏内还看得清它往后退，相邻行的字盒相压也比
 * 渐近前的 2.5 少（慢歌 22% → 16%、长句 14.6% → 10.5%）。
 */
export const DEPTH_RATE = 4;

/** 一盏灯漂到最远处时落在哪儿：`lane`（-1..1）让它略偏一点，远看不像挤在一点。 */
export const farPoint = (slot, stage, lane = 0) => {
    const vanishX = stage.width * VANISHING.xRatio;
    const vanishY = stage.horizon + stage.height * VANISHING.aboveHorizon;
    return {
        x: vanishX + (slot.x - vanishX) * FAR_SPREAD_X + lane * FAR_LANE.x,
        y: vanishY + (slot.y - vanishY) * FAR_SPREAD_Y + lane * FAR_LANE.y,
    };
};

/**
 * 一盏灯「已经走出画面」时，它的路程（从原位到消失点）走完了多少比例：0..1。
 * 灯身右沿越过画面左缘（还没算上 `EDGE_FADE` 的软边）就算走出去了。
 */
export const exitProgress = (slot, size, stage) => {
    const far = farPoint(slot, stage);
    const dx = slot.x - far.x;
    if (!(dx > 0)) return 1;
    return clamp((slot.x + size * 0.5) / dx, 0, 1);
};

/**
 * 一盏灯按路程比例走到哪儿：`progress` 是它自己那一段路走完的比例（0 原位，1 最远）。
 * 每盏灯沿自己到左侧消失点（在屏幕左边之外）的一条斜线走：往左为主、顺带往上（越远越小）。
 * 最远点在画面左边之外，所以灯是滑出屏幕左侧、被画布边缘裁掉，不会在屏内撞墙停住。
 * 闭式函数，不累加。返回 `{ x, y, p }`。
 */
export const driftPath = (slot, stage, progress, lane = 0) => {
    const far = farPoint(slot, stage, lane);
    const p = clamp(progress, 0, 1);
    return {
        x: slot.x + (far.x - slot.x) * p,
        y: slot.y + (far.y - slot.y) * p,
        p,
    };
};

/**
 * 这一行灯每秒走完「自己那段路」的多大比例（一行一个数，`driftDistance(igniteAge) * pace`
 * 就是那盏灯的进度）。一行共用一个速率，每盏灯沿自己到消失点的斜线走：
 * 靠右的灯离消失点远、每秒走的像素更多（近快远慢的透视）。
 * 计时起点是每盏灯各自的点亮时刻（`token.start`），所以开口那一刻灯心必然还在涟漪处。
 *
 * 取多少分两层：
 * - 中性档 `neutral`：想让「最后那盏灯」在（这一句唱完 + `TEXT_FADE` + `DRIFT_TAIL`）之后
 *   走出左缘；但不能快到「最前面那盏灯」在唱完之前就滑出屏幕（那样字还没读完就没了），
 *   也不能慢到最后一盏灯活到头还在屏上（那样它会在屏幕中间淡掉，就是「没漂远」）。
 * - 词速关联 `wordLink`（0..1）：`neutral * (1 - link) + 词速 * link * WORD_RATE_PACE`，
 *   词速 = 这一句每秒唱几个词（灯数 ÷ 这一句的时长）。快歌每秒词多、漂得快；慢歌每秒词少、
 *   漂得慢；关联度 0 就是纯中性档，和没有这一档之前一模一样。
 *   关联度也把灯的寿命拉长（`lanternLife`），慢歌漂得慢也不会在屏中间淡掉；
 *   出屏的时限始终兜底，灯一定会被漂出左缘。
 *
 * 旋钮「漂流速度」`drift` 由 `resolveLantern` 乘在 `effort` 上（`effort = driftDistance * drift * pace`），
 * 所以两条硬时限（`readable` / `mustExit`）的分母也乘上 `drift`：`drift` 调到 0.4 也照样漂出左缘，
 * 不会按 `drift = 1` 定的时限失效、在屏幕中间淡掉。`wanted` 不折，调慢就该整句留得久。
 */
export const lineDriftPace = (layout, tokens, line, stage, hold = HOLD, wordLink = 0, drift = 1) => {
    const slots = layout?.slots;
    const wait = waitOf(hold);
    const startTime = Number.isFinite(line?.startTime) ? line.startTime : null;
    if (!slots || slots.length === 0 || startTime === null) return DRIFT_PACE_MAX;
    const end = Number.isFinite(line.endTime) ? line.endTime : startTime + 1;
    const count = slots.length;
    const link = linkOf(wordLink);
    const times = Array.from({ length: count }, (_, index) => {
        const time = tokens?.[index]?.start;
        return Number.isFinite(time) ? time : startTime;
    });
    const exits = slots.map((slot) => exitProgress(slot, layout.size, stage));
    // 「漂流速度」旋钮乘在 `resolveLantern` 的 `effort` 上（`effort = driftDistance * drift * pace`）：
    // 「想多快」那一档不折（调慢就该留得久），两条硬时限（可读、出屏）按实际速度算，分母乘上它。
    const speed = driftOf(drift);
    // 想多快：最后那盏灯在（这一句的字淡完）之后再漂 `DRIFT_TAIL` 秒走出左缘。
    const wanted = exits[count - 1] / Math.max(0.5, driftDistance(Math.max(0, end + TEXT_FADE + DRIFT_TAIL - times[count - 1]), wait));
    // 最快也只能让最前面那盏灯在（唱完 + DRIFT_TAIL）时才出屏：字得读得完。
    const readable = exits[0] / Math.max(0.5, driftDistance(Math.max(0, end + DRIFT_TAIL - times[0]), wait)) / speed;
    // 再慢也不能让最后一盏灯活到头还在画面里：那样它只能在屏幕中间淡掉。
    const { maxAge } = lanternLife(link);
    const mustExit = exits[count - 1] / Math.max(1, driftDistance(maxAge - 1, wait)) / speed;
    const neutral = Math.max(mustExit, Math.min(wanted, readable));
    // 词速：这一句每秒唱几个词，乘上内部系数就是同样快慢的进度速率。
    const wordPace = (count / Math.max(0.25, end - startTime)) * WORD_RATE_PACE;
    const mixed = neutral * (1 - link) + wordPace * link;
    return clamp(Math.max(mustExit, Math.min(mixed, readable)), DRIFT_PACE_MIN, DRIFT_PACE_MAX);
};

const shapeOf = (random) => ({
    phase: random() * 6.28,
    wander: random() * 6.28,
    depth: random(),
});

/**
 * 一盏灯现在长什么样；还没浮出水面、或者已经漂没了，返回 null。
 * `token` 来自 lanternTiming，`slot` 来自 lanternLayout，`shape` 由灯的序号定种子。
 */
export const resolveLantern = ({ token, slot, shape, stage, time, textFade, knobs, pace, lineIndex, order, wordLink = 0 }) => {
    const born = token.start - FLOAT_IN;
    if (time < born) return null;
    const age = time - token.start;
    const { fadeFrom, maxAge } = lanternLife(wordLink);
    if (age > maxAge) return null;

    const igniteAge = age >= 0 ? age : -1;
    const lit = igniteAge >= 0 ? 1 - Math.exp(-7 * igniteAge) : 0;
    const bornFor = time - born;
    let x = slot.x;
    let y = slot.y;
    let scale = 1;
    let alpha = Math.min(1, bornFor / 0.22);
    // 每盏灯的进度都从**自己点亮那一刻**起算（`igniteAge`）：没点亮的灯钉在排好的槽位上，
    // 开口那一刻灯心就在涟漪那儿，点亮 HOLD 秒之后才起步——不是整排一起从这一行开口就漂走。
    // `progress` 是横向推进走完的比例，`depthProgress` 是往地平线收近（沉向远处）走完的比例，
    // 后者快 `DEPTH_RATE` 倍，于是整排一边往左漂、一边更快地沉向远处，
    // 同屏的上一行很快就给新开口的一行让出水线。
    // `effort` 是这盏灯攒了多远（速度曲线的定积分），一直涨、不会停：位置只由它算出来。
    const effort = igniteAge >= 0 ? driftDistance(igniteAge, knobs.delay) * knobs.drift * pace : 0;
    // 横向走完自己那段路就在屏外被裁掉（`clamp`）。
    const progress = clamp(effort, 0, 1);
    // 纵深用指数收拢 `approach(effort * DEPTH_RATE)`：**一直往后退、退不到头**，
    // 退远的速度越来越慢——不是退到某条线就钉住、从此只剩横向在动。
    const depthProgress = approach(effort * DEPTH_RATE);
    const path = driftPath(slot, stage, progress, shape.depth * 2 - 1);
    const far = farPoint(slot, stage, shape.depth * 2 - 1);
    // 贴着水面漂的时候留一点随波摆动（点亮后渐入，不然开口那一刻横向会突然弹一下），
    // 越漂远越收拢。
    const sway = smoothStep(clamp(igniteAge / 0.9, 0, 1));
    x = path.x + n1(time * 0.5 + shape.wander) * 4.5 * (1 - progress * 0.7) * sway;
    // 退远时纵向慢慢散开：近景各行保持同一条水线，漂到远处后逐盏错开，
    // 让同屏的几行在画面上拉开距离，不叠成一排；错开随退远渐入，开口第一帧不跳。
    const spread = Math.min(1, depthProgress) * FAR_EXPAND_Y * slot.size * smoothStep(clamp(igniteAge / 0.9, 0, 1));
    y = slot.y + (far.y - slot.y) * depthProgress + (shape.depth * 2 - 1) * spread;
    // 浮出水面时从水面下方 16px 升上来；尺寸按最终水线算好，出生第一帧不缩水。
    const finalY = igniteAge < 0 ? y + 16 * (1 - easeOutCubic(clamp(bornFor / FLOAT_IN, 0, 1))) : y;
    // 缩小与变暗跟着路程走：近处几乎不缩，越远越明显变小变暗。
    const depth = Math.pow(progress, FAR_EXP);
    scale = 1 - FAR_SHRINK * depth;
    alpha *= 1 - FAR_DIM * depth;
    // 全屏一份近大远小：同一水面深度上，歌词灯和闲灯用 worldLanternSize 算出同一个屏上尺寸。
    // 浮出水面那半秒仍用排好的字号，开口后才按全屏深度曲线收小，出生不缩水、不跳变。
    const size = igniteAge < 0
        ? slot.size
        : worldLanternSize(finalY, slot.y, slot.size * scale, stage.horizon, stage.height);
    if (igniteAge < 0) y = finalY;
    // 快到屏幕左缘时淡掉：滑出画面是被裁掉，不会在边缘上突然消失。
    alpha *= clamp((x + slot.size * 0.5) / (stage.width * EDGE_FADE), 0, 1);
    if (igniteAge > fadeFrom) alpha *= 1 - smoothStep((igniteAge - fadeFrom) / FADE_LENGTH);
    // 字比灯先走：这一句唱完就淡，或者换行之后上一行的字迅速淡掉（只留灯火继续漂）。
    const textAlpha = clamp(textFade * Math.min(1, bornFor / 0.35), 0, 1);
    // 随波上下轻晃：灯越大晃得越开。倒影和各层都用同一个值，不会错开。
    const bob = Math.sin(time * 1.25 + shape.phase) * (2.2 + clamp(size / 70, 0, 1) * 2.6);
    return {
        key: `${lineIndex}:${order}`,
        text: token.text,
        x,
        y,
        bob,
        size,
        alpha,
        lit,
        textAlpha,
        igniteAge,
        phase: shape.phase,
        wander: shape.wander,
    };
};

/** 还可能有灯活着的行：从当前行往回找，一整行都超过 `maxAge` 就停。 */
const livingLines = (lines, lineIndex, time, tokensOf, maxAge) => {
    const indices = [];
    for (let index = lineIndex; index >= 0; index -= 1) {
        const tokens = tokensOf(index);
        if (!tokens || tokens.length === 0) continue;
        const newest = tokens.reduce((max, token) => (token.start > max ? token.start : max), -Infinity);
        if (time - newest > maxAge) break;
        indices.push(index);
    }
    return indices.reverse();
};

/**
 * 这一帧河面上的灯与涟漪。
 * `tokensOf(index)` 给出那一行的灯（带时刻），`layoutOf(index)` 给出那一行排好的位置。
 */
export const resolveScene = ({ time, lines, stage, knobs, tokensOf, layoutOf }) => {
    const lineIndex = activeLineIndex(lines, time);
    const { maxAge } = lanternLife(knobs.wordLink);
    const indices = lineIndex >= 0 ? livingLines(lines, lineIndex, time, tokensOf, maxAge) : [];
    const lanterns = [];
    const ripples = [];
    indices.forEach((index) => {
        const tokens = tokensOf(index);
        const layout = layoutOf(index);
        if (!tokens || !layout || tokens.length === 0) return;
        const random = hashRandom('lantern', index);
        const pace = lineDriftPace(layout, tokens, lines[index], stage, knobs.delay, knobs.wordLink, knobs.drift);
        tokens.forEach((token, order) => {
            const slot = layout.slots[order];
            if (!slot) return;
            const endTime = lines[index]?.endTime;
            const nextStart = lines[index + 1]?.startTime;
            // 这一句唱完 TEXT_FADE 秒内淡字；换行之后上一行的字在 LINE_TEXT_FADE 秒内淡干净。
            const endFade = Number.isFinite(endTime) ? 1 - smoothStep((time - endTime) / TEXT_FADE) : 1;
            const nextFade = Number.isFinite(nextStart) ? 1 - smoothStep((time - nextStart) / LINE_TEXT_FADE) : 1;
            const textFade = clamp(Math.min(endFade, nextFade), 0, 1);
            const lantern = resolveLantern({
                token,
                slot: { x: slot.x, y: slot.y, size: layout.size },
                shape: shapeOf(random),
                stage,
                time,
                textFade,
                knobs,
                pace,
                lineIndex: index,
                order,
                wordLink: knobs.wordLink,
            });
            if (!lantern) return;
            lanterns.push(lantern);
            if (lantern.igniteAge >= 0 && lantern.igniteAge <= 1.1) {
                ripples.push({
                    x: slot.x,
                    y: slot.y + layout.size * 0.34,
                    size: lantern.size,
                    progress: lantern.igniteAge / 1.1,
                });
            }
        });
    });
    lanterns.sort((left, right) => left.y - right.y);
    return { lineIndex, lanterns, ripples };
};

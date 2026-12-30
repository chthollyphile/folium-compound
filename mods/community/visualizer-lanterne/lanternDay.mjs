// mods/visualizer-lanterne/lanternDay.mjs
// 亮色主题（晴天的湖）的远景：明澈蓝天、整朵连续轮廓的体积感积云、柔和炽白太阳与镜头光斑、
// 三重带雾气层次的蓝色远山、真实透视的无缝焦散水波网、碎裂波纹状日光倒影与飞鸟。
//
// 静态重资源（天与太阳、每朵积云的一张贴图、三重远山与湖面底色、两张整幅透视焦散层）
// 全部预渲染进 sprites.layer 缓存，每帧零新建画布、仅做贴图与轻量动画叠加。

import { TAU } from './lanternMath.mjs';
import { cssRgb } from './lanternColor.mjs';
import { between, n1 } from './lanternRandom.mjs';
import { sunGeometry } from './lanternSky.mjs';

/**
 * 积云簇位置（相对屏宽 / 屏高）：左侧高低错落的宽幅主云团、中景贴山小簇、右侧衬托太阳的云缘。
 * 每朵云由一张连续轮廓的贴图整体漂移与轻微呼吸，云底、云腹、云顶不再相对移动。
 */
const DAY_CLOUDS = [
    { x: 0.11, base: 0.376, span: 0.34, tall: 0.23, speed: 1.5, dir: 1, phase: 0.4 },
    { x: 0.28, base: 0.378, span: 0.22, tall: 0.115, speed: 2.0, dir: 1, phase: 1.7 },
    { x: 0.565, base: 0.38, span: 0.17, tall: 0.088, speed: 1.7, dir: 1, phase: 2.9 },
    { x: 0.96, base: 0.378, span: 0.24, tall: 0.135, speed: 1.2, dir: -1, phase: 4.1 },
    { x: 1.07, base: 0.37, span: 0.17, tall: 0.095, speed: 0.9, dir: -1, phase: 5.3 },
];

/** 三重远山脊线：[横向位置, 峰高, 半宽]（相对屏宽）。 */
const PEAKS_FAR = [
    [-0.02, 0.52, 0.15], [0.145, 0.96, 0.135], [0.275, 0.58, 0.125], [0.43, 0.54, 0.115],
    [0.56, 0.44, 0.11], [0.725, 0.88, 0.145], [0.85, 0.48, 0.12], [0.99, 0.66, 0.14],
];
const PEAKS_MID = [
    [0.04, 0.55, 0.14], [0.21, 0.46, 0.13], [0.35, 0.62, 0.13], [0.51, 0.72, 0.145],
    [0.64, 0.44, 0.11], [0.79, 0.52, 0.135], [0.94, 0.58, 0.15],
];
const PEAKS_NEAR = [
    [0.02, 0.56, 0.13], [0.125, 0.86, 0.105], [0.26, 0.5, 0.11], [0.38, 0.48, 0.1],
    [0.485, 0.88, 0.125], [0.62, 0.42, 0.11], [0.75, 0.54, 0.12], [0.88, 0.6, 0.13],
    [1.01, 0.58, 0.13],
];

/** 计算一批云团的外接框（含阴影与高光余量）。 */
const puffsBox = (puffs, span, tall) => {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    puffs.forEach((puff) => {
        const rx = puff.r * span * 0.72;
        const ry = rx * puff.sy;
        left = Math.min(left, puff.x * span - rx);
        right = Math.max(right, puff.x * span + rx);
        top = Math.min(top, puff.y * tall - ry);
        bottom = Math.max(bottom, puff.y * tall + ry);
    });
    const pad = Math.max(10, tall * 0.24);
    return {
        x: left - pad,
        y: top - pad,
        width: Math.max(1, right - left + pad * 2),
        height: Math.max(1, bottom - top + pad * 2),
    };
};

/**
 * 一次生成整朵宽幅、不对称的动漫积云：云底宽瓣连成云墙，中部宽肩托起顶部隆起，
 * 所有云瓣同属一个整体，避免多子层漂移造成的上下分离与硬边。
 */
const buildCloudPuffs = (random, tallRatio) => {
    const puffs = [];

    const baseCount = 14;
    for (let i = 0; i < baseCount; i += 1) {
        const u = (i + 0.5) / baseCount;
        const bell = Math.sin(Math.PI * u);
        puffs.push({
            x: (u - 0.5) * 1.02 + (random() - 0.5) * 0.04,
            y: between(random, -0.02, 0.02) - bell * 0.03,
            r: (0.105 + 0.075 * bell) * between(random, 0.9, 1.14),
            sy: between(random, 0.68, 0.84),
        });
    }

    const towers = tallRatio > 0.16 ? 5 : 3;
    for (let i = 0; i < towers; i += 1) {
        const center = 0.14 + (i / Math.max(1, towers - 1)) * 0.72 + between(random, -0.06, 0.06);
        const bell = Math.sin(Math.PI * Math.min(0.94, Math.max(0.06, center)));
        const peak = (0.28 + 0.64 * bell) * between(random, 0.78, 1.15);

        // 中部宽肩云团：与云底宽瓣充分重叠，托起上方隆起。
        puffs.push({
            x: center - 0.5 + between(random, -0.03, 0.03),
            y: -peak * 0.3,
            r: (0.115 + 0.07 * bell) * between(random, 0.88, 1.16),
            sy: between(random, 0.76, 0.94),
        });
        puffs.push({
            x: center - 0.5 + between(random, -0.08, 0.08),
            y: -peak * 0.18 + between(random, -0.02, 0.02),
            r: (0.095 + 0.055 * bell) * between(random, 0.86, 1.16),
            sy: between(random, 0.72, 0.9),
        });

        // 顶部不规则隆起云峰：与宽肩重叠，避免圆球堆叠与上下断裂。
        const topCount = 2 + (bell > 0.65 ? 1 : 0);
        for (let j = 0; j < topCount; j += 1) {
            const offset = (j - (topCount - 1) * 0.5) * between(random, 0.06, 0.11);
            puffs.push({
                x: center - 0.5 + offset,
                y: -peak * (0.46 + (j === 1 ? 0.14 : 0) + between(random, -0.03, 0.03)),
                r: (0.086 + 0.052 * bell) * between(random, 0.86, 1.14),
                sy: between(random, 0.78, 0.96),
            });
        }
    }

    return puffs;
};

/** 一串峰在 `x` 处的高度（平滑圆肩锥峰）。 */
const peakHeight = (peaks, x) => {
    let best = 0;
    for (const [cx, height, half] of peaks) {
        const d = Math.abs(x - cx);
        if (d >= half) continue;
        const u = d / half;
        const value = height * Math.pow(1 - Math.pow(u, 1.3), 0.85);
        if (value > best) best = value;
    }
    return best;
};

/** 远山的脊线：平滑主脊 + 细微岩石起伏；`forested` 为真时叠加树冠起伏。 */
const ridgePoints = (peaks, amplitude, base, width, seed, forested = false) => {
    const step = forested ? 6 : 8;
    const points = [];
    for (let x = -40; x <= width + 40; x += step) {
        const u = x / width;
        const rock = n1(x * 0.016 + seed) * 0.011 + n1(x * 0.048 + seed * 2.1) * 0.005;
        const trees = forested
            ? (Math.abs(n1(x * 0.14 + seed * 3.7)) * 0.032 + n1(x * 0.29 + seed * 5.2) * 0.014)
            : 0;
        points.push([x, base - (peakHeight(peaks, u) + rock + trees) * amplitude]);
    }
    return points;
};

/**
 * 直接生成一整张带真实透视畸变的柔和焦散水波网图像（零横条纹）。
 * 相比规则蜂窝：提高横向压扁比形成修长水波弧、叠加多频扭曲打断直边、
 * 加入断裂遮罩与三叉交汇光斑，让光网只在前景（尤其右下方受光区）柔和浮现。
 */
const paintPerspectiveCaustics = (context, texW, texH, seed, sunNormX) => {
    if (!context || typeof context.createImageData !== 'function') return;
    const image = context.createImageData(texW, texH);
    if (!image || !image.data) return;
    const data = image.data;

    const hash = (a, b, c) => {
        const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + seed * 23.17) * 43758.5453123;
        return s - Math.floor(s);
    };

    const gridX = 24;
    const gridY = 24;
    const points = new Float32Array(gridX * gridY * 2);
    for (let gy = 0; gy < gridY; gy += 1) {
        for (let gx = 0; gx < gridX; gx += 1) {
            const i = (gy * gridX + gx) * 2;
            points[i] = gx + 0.1 + hash(gx, gy, 1) * 0.8;
            points[i + 1] = gy + 0.1 + hash(gx, gy, 2) * 0.8;
        }
    }

    for (let py = 0; py < texH; py += 1) {
        const v = py / (texH - 1);
        // 远处保持宁静湖面，焦散只在偏前景逐渐浮现。
        const vFade = Math.pow(Math.max(0, (v - 0.24) / 0.76), 1.65);
        if (vFade <= 0.004) continue;

        // 透视深度：让晶格在横向更修长、纵深处更致密扁平。
        const z = 1.0 / (0.18 + v * 0.92);

        for (let px = 0; px < texW; px += 1) {
            const nx = px / (texW - 1);
            // 右下方太阳受光区更通透亮眼，左侧柔和淡隐。
            const sunProx = Math.exp(-Math.pow((nx - (sunNormX - 0.03)) / 0.36, 2));
            const rightBoost = Math.pow(Math.max(0, (nx - 0.2) / 0.8), 1.15);
            const areaGain = 0.18 + 0.4 * sunProx + 0.26 * rightBoost;

            // 横向修长、纵向强烈压扁，贴合参考图低仰角湖面的焦散椭圆波纹比例。
            const wxBase = (nx - 0.5) * z * 6.4;
            const wyBase = z * 4.45;

            // 较强多频域扭曲，彻底打散直边多边形轮廓。
            const warpX = Math.sin(wyBase * 2.0 + wxBase * 0.75 + seed) * 0.3
                + Math.cos(wxBase * 1.5 - wyBase * 1.6 + seed * 1.7) * 0.16;
            const warpY = Math.cos(wxBase * 1.5 + wyBase * 1.5 + seed * 1.2) * 0.28
                + Math.sin(wyBase * 2.5 - wxBase * 0.9 + seed * 0.6) * 0.14;

            const u = wxBase + warpX;
            const w = wyBase + warpY;
            const gx0 = Math.floor(u);
            const gy0 = Math.floor(w);

            let d1 = 99;
            let d2 = 99;
            let d3 = 99;
            for (let oy = -1; oy <= 1; oy += 1) {
                const gy = ((gy0 + oy) % gridY + gridY) % gridY;
                const row = gy * gridX;
                for (let ox = -1; ox <= 1; ox += 1) {
                    const gx = ((gx0 + ox) % gridX + gridX) % gridX;
                    const idxP = (row + gx) * 2;
                    const pxCell = (gx0 + ox) + (points[idxP] - gx);
                    const pyCell = (gy0 + oy) + (points[idxP + 1] - gy);
                    // 横向拉长距离度量，让光环呈现贴近水面的椭圆波纹感。
                    const dx = (pxCell - u) * 0.74;
                    const dy = (pyCell - w) * 1.38;
                    const dist = Math.hypot(dx, dy);
                    if (dist < d1) {
                        d3 = d2;
                        d2 = d1;
                        d1 = dist;
                    } else if (dist < d2) {
                        d3 = d2;
                        d2 = dist;
                    } else if (dist < d3) {
                        d3 = dist;
                    }
                }
            }

            // 断裂遮罩：让部分连线自然断开、渐隐，避免封闭的铁丝网感。
            const breakup = 0.22 + 0.78 * Math.pow(
                0.5 + 0.5 * Math.sin(wxBase * 1.35 + wyBase * 1.9 + seed * 2.1),
                2.2,
            );

            const edge = Math.max(0, d2 - d1);
            const nodeEdge = Math.max(0, d3 - d1);
            // 柔和的丝带状光脊（不锐利发硬）+ 交汇处明亮光晕节点。
            const ribbon = Math.exp(-edge * 12.5) * 0.5 * breakup;
            const softWash = Math.exp(-edge * 4.5) * 0.13 * breakup;
            const knot = Math.pow(Math.exp(-edge * 6.5), 1.8) * Math.pow(Math.exp(-nodeEdge * 3.8), 1.3) * 0.68;

            const intensity = Math.min(1, (ribbon + softWash + knot) * vFade * areaGain);
            if (intensity <= 0.006) continue;

            // 交汇节点偏暖白，连线本身呈清透浅青白，贴合参考图阳光折射质感。
            const warm = Math.min(1, knot * 1.35 + sunProx * 0.35 * ribbon);
            const idx = (py * texW + px) * 4;
            data[idx] = Math.round(186 + 69 * warm);
            data[idx + 1] = Math.round(230 + 24 * warm);
            data[idx + 2] = Math.round(255 - 12 * warm);
            data[idx + 3] = Math.round(intensity * 255);
        }
    }

    context.putImageData(image, 0, 0);
};

/** 白天远景里与时间无关的数据：整朵积云、航迹、薄云、光斑、碎光路切片、轻浪、飞鸟与三重山脊。 */
export const buildDayBackdrop = (width, height, horizon, random) => {
    const sun = sunGeometry(width, height);
    const water = Math.max(1, height - horizon);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const axisX = cx - sun.x;
    const axisY = cy - sun.y;

    const clouds = DAY_CLOUDS.map((cloud) => {
        const span = width * cloud.span;
        const wantedTall = height * cloud.tall;
        // 云高相对云宽封顶：窄屏或接近方形的窗口里云高不跟着屏高猛涨，云瓣半径（跟着 span）与云高保持同一比例，
        // 云顶才不会散成一串小圆球；16:9 等宽屏仍由 height * cloud.tall 决定。
        const tall = Math.min(wantedTall, span * 0.42);
        // 云高被封顶时把云底相应抬起，免得云团整朵埋在远山后面（未触发封顶时差值为 0）。
        const base = height * cloud.base - (wantedTall - tall) * 0.65;
        const puffs = buildCloudPuffs(random, cloud.tall);
        const group = {
            puffs,
            box: puffsBox(puffs, span, tall),
            swayAmp: height * 0.0032,
            swayFreq: 0.17,
            scaleAmp: 0.022,
            phase: cloud.phase,
        };
        return {
            x: width * cloud.x,
            base,
            span,
            tall,
            speed: cloud.speed,
            dir: cloud.dir,
            group,
        };
    });

    // 日光倒影水波带参数：远景密、前景疏，每行 1–3 段各自独立长度、偏移与透明度，
    // 真实模拟碎波把太阳反射切成错落晃动暖光丝的效果，而不是等宽连续光柱。
    const glitterRows = Array.from({ length: 88 }, (_, index) => {
        const t = index / 87;
        const u = 0.004 + Math.pow(t, 1.85) * 0.96;
        const y = horizon + water * u;
        const spread = width * (0.014 + 0.095 * Math.pow(t, 1.25));
        const segments = t < 0.25 ? 2 : (1 + Math.floor(random() * 3));
        return {
            t,
            u,
            y,
            spread,
            thickness: Math.max(1.0, height * (0.0018 + 0.0052 * t) * between(random, 0.75, 1.25)),
            alpha: (0.9 - 0.34 * t) * between(random, 0.55, 1.0),
            phase: between(random, 0, TAU),
            speed: between(random, 1.1, 2.5),
            segments,
            offsets: [between(random, -0.55, 0.55), between(random, -0.95, 0.95), between(random, -1.15, 1.15)],
            lenFactors: [between(random, 0.45, 1.15), between(random, 0.25, 0.65), between(random, 0.18, 0.5)],
            alphas: [between(random, 0.7, 1), between(random, 0.45, 0.9), between(random, 0.35, 0.8)],
        };
    });

    // 轻柔的横向微风水面反光弧线：延伸到靠近地平线，填补远水过平的区域。
    const ripples = Array.from({ length: 46 }, () => {
        const t = random();
        return {
            y: horizon + water * (0.02 + 0.9 * Math.pow(t, 1.3)),
            x: between(random, -0.08, 1.08) * width,
            length: width * (0.06 + 0.14 * t) * between(random, 0.6, 1.4),
            bow: height * (0.002 + 0.0045 * t),
            alpha: between(random, 0.05, 0.12) * (1 - t * 0.25),
            speed: between(random, 2.5, 8) * (0.45 + t),
        };
    });

    const flareSpecs = [
        [0.23, 0.1, 0.24, [255, 250, 232]],
        [0.33, 0.18, 0.14, [212, 238, 255]],
        [0.44, 0.08, 0.22, [255, 244, 220]],
        [0.54, 0.12, 0.12, [218, 240, 255]],
    ];
    const bokeh = flareSpecs.map(([k, rMul, alpha, rgb]) => ({
        x: sun.x + axisX * k,
        y: sun.y + axisY * k,
        r: sun.r * rMul,
        alpha,
        rgb,
    }));

    return {
        clouds,
        trails: [
            { x: width * 0.33, y: height * 0.032, length: width * 0.11, tilt: 0.42, width: 1.4, alpha: 0.4 },
            { x: width * 0.56, y: height * 0.115, length: width * 0.34, tilt: 0.39, width: 1.5, alpha: 0.32 },
            { x: width * 0.29, y: height * 0.14, length: width * 0.13, tilt: 0.18, width: 5.0, alpha: 0.26 },
            { x: width * 0.95, y: height * 0.12, length: width * 0.12, tilt: -0.46, width: 4.0, alpha: 0.3 },
        ],
        wisps: Array.from({ length: 5 }, (_, index) => ({
            x: width * (0.1 + index * 0.2),
            y: height * between(random, 0.05, 0.22),
            length: width * between(random, 0.08, 0.16),
            tilt: between(random, -0.1, 0.14),
            alpha: between(random, 0.1, 0.2),
            speed: between(random, 0.5, 1.3),
        })),
        bokeh,
        glitterRows,
        ripples,
        birds: [
            { x: width * 0.14, y: height * 0.105, size: height * 0.014, speed: 6.5, phase: 0.4 },
            { x: width * 0.37, y: height * 0.205, size: height * 0.011, speed: 7.8, phase: 1.5 },
            { x: width * 0.445, y: height * 0.195, size: height * 0.017, speed: 9.0, phase: 2.3 },
            { x: width * 0.405, y: height * 0.225, size: height * 0.01, speed: 6.2, phase: 3.1 },
            { x: width * 0.475, y: height * 0.258, size: height * 0.012, speed: 8.1, phase: 0.9 },
            { x: width * 0.62, y: height * 0.082, size: height * 0.0085, speed: 5.5, phase: 4.0 },
            { x: width * 0.90, y: height * 0.21, size: height * 0.011, speed: 7.2, phase: 2.8 },
        ],
        ridgeFar: ridgePoints(PEAKS_FAR, height * 0.108, horizon - height * 0.006, width, 3.1, false),
        ridgeMid: ridgePoints(PEAKS_MID, height * 0.072, horizon - height * 0.003, width, 5.9, false),
        ridgeNear: ridgePoints(PEAKS_NEAR, height * 0.046, horizon, width, 9.4, true),
        shoreLights: Array.from({ length: 6 }, () => ({
            x: between(random, width * 0.08, width * 0.92),
            y: horizon - height * between(random, 0.002, 0.012),
            r: between(random, 0.9, 1.8),
            alpha: between(random, 0.35, 0.72),
            phase: between(random, 0, TAU),
        })),
    };
};

/** 影响静态贴图颜色的调色板键。 */
const paletteKey = (palette) => [
    palette.skyTop, palette.skyMid, palette.skyLow, palette.hazeRgb.join(','),
    palette.sunCore, palette.sunMid, palette.sunEdge,
    palette.sunHaloRgb.join(','), palette.flameRgb.join(','),
    palette.cloudLight, palette.cloudMid, palette.cloudShade, palette.cloudWarm,
    palette.waterTop, palette.waterMid, palette.waterBottom,
    palette.ridgeFar, palette.ridgeMid, palette.ridgeNear,
    palette.ridgeFarTop, palette.ridgeMidTop, palette.ridgeNearTop,
    palette.glitterRgb.join(','),
].join('|');

/** 当前设备像素比（限制在 1..2 之间）。 */
const pixelRatio = (context) => {
    const matrix = typeof context.getTransform === 'function' ? context.getTransform() : null;
    const scale = matrix && Number.isFinite(matrix.a) ? matrix.a : 1;
    return Math.min(2, Math.max(1, scale));
};

/** 预渲染一条离屏图像带，`draw` 内直接使用主画布的 CSS 像素坐标。 */
const paintLayer = (sprites, key, width, height, y, scale, draw) => sprites.layer(
    key,
    width * scale,
    height * scale,
    (context) => {
        if (typeof context.setTransform === 'function') {
            context.setTransform(scale, 0, 0, scale, 0, -y * scale);
        }
        draw(context);
    },
);

/** 天空与太阳：明澈蓝天、柔和空气感大光晕、无橙黄硬边的炽白日轮与极轻的星芒辉光。 */
const paintSky = (context, width, height, horizon, palette, sprites) => {
    const sky = context.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(0.36, palette.skyMid);
    sky.addColorStop(0.76, '#9ed1fb');
    sky.addColorStop(1, palette.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, width, horizon + 2);

    const { x, y, r } = sunGeometry(width, height);
    // 围绕太阳铺一层柔和暖白大气散射，过渡自然且保留周围天空的蔚蓝。
    const skyWash = context.createRadialGradient(x, y, r * 0.5, x, y, Math.max(width, height) * 0.34);
    skyWash.addColorStop(0, 'rgba(255, 253, 240, 0.36)');
    skyWash.addColorStop(0.42, 'rgba(218, 238, 255, 0.14)');
    skyWash.addColorStop(1, 'rgba(130, 195, 255, 0)');
    context.fillStyle = skyWash;
    context.fillRect(0, 0, width, horizon + 2);

    const haze = context.createLinearGradient(0, horizon * 0.72, 0, horizon);
    haze.addColorStop(0, cssRgb(palette.hazeRgb, 0));
    haze.addColorStop(1, cssRgb(palette.hazeRgb, 0.34));
    context.fillStyle = haze;
    context.fillRect(0, horizon * 0.72, width, horizon - horizon * 0.72 + 2);

    // 太阳光晕：先用宽范围暖白柔光，再叠近身亮白晕，避免发黄发脏。
    context.save();
    context.globalAlpha = 0.42;
    context.drawImage(sprites.glow(palette.sunHaloRgb), x - r * 3.8, y - r * 3.8, r * 7.6, r * 7.6);
    context.globalAlpha = 0.62;
    context.drawImage(sprites.glow(palette.flameRgb), x - r * 2.25, y - r * 2.25, r * 4.5, r * 4.5);

    // 极轻的星芒斜光，细而通透，不会形成粗重斜条。
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 1;
    const rays = [
        { angle: -0.68, len: r * 4.2, half: r * 0.24, alpha: 0.085 },
        { angle: 2.46, len: r * 4.6, half: r * 0.28, alpha: 0.08 },
        { angle: 0.85, len: r * 3.2, half: r * 0.2, alpha: 0.045 },
        { angle: -2.28, len: r * 3.0, half: r * 0.2, alpha: 0.04 },
    ];
    rays.forEach((ray) => {
        context.save();
        context.translate(x, y);
        context.rotate(ray.angle);
        context.scale(ray.len, ray.half);
        const beam = context.createRadialGradient(0.08, 0, 0.01, 0.28, 0, 0.82);
        beam.addColorStop(0, `rgba(255, 255, 248, ${ray.alpha})`);
        beam.addColorStop(0.5, `rgba(255, 252, 236, ${ray.alpha * 0.36})`);
        beam.addColorStop(1, 'rgba(255, 252, 236, 0)');
        context.fillStyle = beam;
        context.beginPath();
        context.ellipse(0.28, 0, 0.82, 0.82, 0, 0, TAU);
        context.fill();
        context.restore();
    });
    context.restore();

    // 炽白柔边日轮：参考图太阳内部洁白微微泛暖，外缘平滑融入光晕，没有橙黄蛋黄边。
    const disc = context.createRadialGradient(x, y, r * 0.08, x, y, r * 1.15);
    disc.addColorStop(0, '#ffffff');
    disc.addColorStop(0.56, '#fffef4');
    disc.addColorStop(0.8, '#fff6d8');
    disc.addColorStop(0.94, 'rgba(255, 246, 208, 0.38)');
    disc.addColorStop(1, 'rgba(255, 244, 204, 0)');
    context.fillStyle = disc;
    context.beginPath();
    context.ellipse(x, y, r * 1.15, r * 1.15, 0, 0, TAU);
    context.fill();
};

/** 整朵体积感积云贴图：剪影 + source-atop 上下渐变、迎光暖边、云腹背光与云顶高光。 */
const paintCloudGroup = (context, group, span, tall, dir, palette) => {
    const ox = -group.box.x;
    const oy = -group.box.y;

    context.save();
    context.fillStyle = palette.cloudLight;
    context.beginPath();
    group.puffs.forEach((puff) => {
        const px = ox + puff.x * span;
        const py = oy + puff.y * tall;
        const rx = puff.r * span * 0.72;
        const ry = rx * puff.sy;
        context.moveTo(px + rx, py);
        context.ellipse(px, py, rx, ry, 0, 0, TAU);
    });
    // 贴山的连续云墙底边，与云底宽瓣连成整体（画在山之前，下沿会被山脊自然遮住）。
    const bx = ox - span * 0.56;
    const by = oy + tall * 0.01;
    const bw = span * 1.12;
    const bh = tall * 0.2;
    context.moveTo(bx, by);
    context.lineTo(bx + bw, by);
    context.lineTo(bx + bw, by + bh);
    context.lineTo(bx, by + bh);
    context.closePath();
    context.fill();

    context.globalCompositeOperation = 'source-atop';

    const bodyGrad = context.createLinearGradient(0, 0, 0, group.box.height);
    bodyGrad.addColorStop(0, palette.cloudLight);
    bodyGrad.addColorStop(0.56, palette.cloudMid);
    bodyGrad.addColorStop(0.86, palette.cloudShade);
    bodyGrad.addColorStop(1, '#a2c2e8');
    context.fillStyle = bodyGrad;
    context.fillRect(0, 0, group.box.width, group.box.height);

    // 迎光侧淡淡的暖奶油边缘光。
    const rimGrad = context.createLinearGradient(
        dir > 0 ? group.box.width : 0,
        0,
        dir > 0 ? group.box.width * 0.35 : group.box.width * 0.65,
        group.box.height * 0.72,
    );
    rimGrad.addColorStop(0, 'rgba(255, 248, 228, 0.56)');
    rimGrad.addColorStop(0.45, 'rgba(255, 253, 244, 0.18)');
    rimGrad.addColorStop(1, 'rgba(255, 253, 244, 0)');
    context.fillStyle = rimGrad;
    context.fillRect(0, 0, group.box.width, group.box.height);

    // 柔和云腹背光。
    group.puffs.forEach((puff) => {
        const px = ox + puff.x * span - dir * puff.r * span * 0.1;
        const py = oy + puff.y * tall + puff.r * span * 0.2;
        const rad = puff.r * span * 0.62;
        const shade = context.createRadialGradient(px, py, rad * 0.08, px, py, rad);
        shade.addColorStop(0, 'rgba(150, 186, 228, 0.28)');
        shade.addColorStop(0.65, 'rgba(170, 202, 236, 0.1)');
        shade.addColorStop(1, 'rgba(170, 202, 236, 0)');
        context.fillStyle = shade;
        context.beginPath();
        context.ellipse(px, py, rad, rad, 0, 0, TAU);
        context.fill();
    });

    // 顶缘高光。
    group.puffs.forEach((puff) => {
        if (puff.y > -0.04) return;
        const px = ox + puff.x * span + dir * puff.r * span * 0.09;
        const py = oy + puff.y * tall - puff.r * span * 0.12;
        const rad = puff.r * span * 0.42;
        const lit = context.createRadialGradient(px, py, 0, px, py, rad);
        lit.addColorStop(0, 'rgba(255, 255, 252, 0.72)');
        lit.addColorStop(1, 'rgba(255, 255, 252, 0)');
        context.fillStyle = lit;
        context.beginPath();
        context.ellipse(px, py, rad, rad, 0, 0, TAU);
        context.fill();
    });

    context.restore();
};

/** 填充一层远山剪影并叠加上浅下深的空气透视渐变。 */
const fillRidge = (context, points, horizon, topColor, bottomColor) => {
    const crest = points.reduce((min, [, y]) => (y < min ? y : min), Infinity);
    const gradient = context.createLinearGradient(0, crest, 0, horizon);
    gradient.addColorStop(0, topColor);
    gradient.addColorStop(1, bottomColor);
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(points[0][0], horizon + 4);
    points.forEach(([x, y]) => context.lineTo(x, y));
    context.lineTo(points[points.length - 1][0], horizon + 4);
    context.closePath();
    context.fill();
};

/** 静态层：三重雾气远山、澄澈湖面蓝渐变、岸边微山影倒影与太阳下方克制的暖光过渡。 */
const paintGround = (context, width, height, horizon, backdrop, palette) => {
    const sun = sunGeometry(width, height);
    const waterHeight = Math.max(1, height - horizon);

    fillRidge(context, backdrop.ridgeFar, horizon, palette.ridgeFarTop, palette.ridgeFar);

    const farMist = context.createLinearGradient(0, horizon - height * 0.08, 0, horizon);
    farMist.addColorStop(0, 'rgba(218, 238, 255, 0)');
    farMist.addColorStop(1, 'rgba(212, 235, 255, 0.34)');
    context.fillStyle = farMist;
    context.fillRect(0, horizon - height * 0.08, width, height * 0.08 + 2);

    fillRidge(context, backdrop.ridgeMid, horizon, palette.ridgeMidTop, palette.ridgeMid);

    // 太阳下方的暖光过渡：横向铺 0.25 屏宽，纵向正好在光带顶边衰减到零。
    // 用矩形裁一张比它大的径向渐变会在矩形边上留下硬切，这一层又会被湖面图层的顶边再裁一次，
    // 所以把渐变压成椭圆、让它的零停靠点落在矩形边上。
    const mistTop = horizon - height * 0.16;
    const mistCenterY = horizon - height * 0.02;
    const mistRadiusX = width * 0.25;
    const mistRadiusY = mistCenterY - mistTop;
    context.save();
    context.translate(sun.x, mistCenterY);
    context.scale(1, mistRadiusY / mistRadiusX);
    const sunMountainMist = context.createRadialGradient(0, 0, 0, 0, 0, mistRadiusX);
    sunMountainMist.addColorStop(0, 'rgba(255, 250, 230, 0.3)');
    sunMountainMist.addColorStop(0.5, 'rgba(214, 236, 255, 0.12)');
    sunMountainMist.addColorStop(1, 'rgba(214, 236, 255, 0)');
    context.fillStyle = sunMountainMist;
    context.fillRect(-mistRadiusX, -mistRadiusX, mistRadiusX * 2, mistRadiusX * 2);
    context.restore();

    fillRidge(context, backdrop.ridgeNear, horizon, palette.ridgeNearTop, palette.ridgeNear);

    // 湖水主渐变：远浅近深，通透湛蓝。
    const water = context.createLinearGradient(0, horizon, 0, height);
    water.addColorStop(0, palette.waterTop);
    water.addColorStop(0.14, '#6fb5ee');
    water.addColorStop(0.42, palette.waterMid);
    water.addColorStop(0.76, '#398cd8');
    water.addColorStop(1, palette.waterBottom);
    context.fillStyle = water;
    context.fillRect(0, horizon, width, waterHeight);

    const edgeShade = context.createRadialGradient(
        width * 0.54, horizon + waterHeight * 0.35, width * 0.15,
        width * 0.5, horizon + waterHeight * 0.5, width * 0.72,
    );
    edgeShade.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
    edgeShade.addColorStop(1, 'rgba(18, 76, 152, 0.24)');
    context.fillStyle = edgeShade;
    context.fillRect(0, horizon, width, waterHeight);

    if (typeof context.clip === 'function') {
        context.save();
        context.beginPath();
        context.moveTo(0, horizon);
        context.lineTo(width, horizon);
        context.lineTo(width, horizon + waterHeight * 0.18);
        context.lineTo(0, horizon + waterHeight * 0.18);
        context.closePath();
        context.clip();
        // 山影倒影：先按 `scale(1, -0.32)` 把 `y` 翻成水面下的镜像，再平移回水天交界
        // （`horizon - 0.32 * horizon` → `horizon`，所以平移到 `horizon * 1.32`）。
        // 平移到 `horizon * 2` 会让倒影落到 1.68 倍地平线处，整块落在上面的裁剪带之外、永远画不出来。
        context.translate(0, horizon * 1.32);
        context.scale(1, -0.32);
        context.globalAlpha = 0.22;
        fillRidge(context, backdrop.ridgeFar, horizon, palette.ridgeFar, palette.ridgeFar);
        context.globalAlpha = 0.2;
        fillRidge(context, backdrop.ridgeNear, horizon, palette.ridgeNear, palette.ridgeNear);
        context.restore();
    }

    // 太阳正下方湖面的柔暖底晕（克制透明度，避免糊成一整块白块）。
    const warm = context.createRadialGradient(sun.x, horizon, 0, sun.x, horizon, Math.max(width, height) * 0.44);
    warm.addColorStop(0, cssRgb(palette.glitterRgb, 0.24));
    warm.addColorStop(0.36, cssRgb(palette.glitterRgb, 0.09));
    warm.addColorStop(1, cssRgb(palette.glitterRgb, 0));
    context.fillStyle = warm;
    context.fillRect(0, horizon, width, waterHeight);

    const seam = context.createLinearGradient(0, horizon - 1, 0, horizon + height * 0.012);
    seam.addColorStop(0, palette.seamTop);
    seam.addColorStop(1, palette.seamFade);
    context.fillStyle = seam;
    context.fillRect(0, horizon - 1, width, height * 0.012 + 1);
};

/** 航迹云与高空斜向卷云。 */
const drawTrails = (context, backdrop) => {
    backdrop.trails.forEach((trail) => {
        context.save();
        context.translate(trail.x, trail.y);
        context.rotate(trail.tilt);
        const gradient = context.createLinearGradient(-trail.length * 0.5, 0, trail.length * 0.5, 0);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gradient.addColorStop(0.35, `rgba(255, 255, 255, ${trail.alpha})`);
        gradient.addColorStop(0.75, `rgba(255, 255, 255, ${trail.alpha * 0.85})`);
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        context.strokeStyle = gradient;
        context.lineWidth = trail.width;
        context.lineCap = 'round';
        context.beginPath();
        context.moveTo(-trail.length * 0.5, 0);
        context.lineTo(trail.length * 0.5, 0);
        context.stroke();
        context.restore();
    });
};

/** 缓慢飘动的高空薄云丝。 */
const drawWisps = (context, width, backdrop, time) => {
    backdrop.wisps.forEach((wisp, index) => {
        const span = width + wisp.length;
        const x = (((wisp.x + time * wisp.speed) % span) + span) % span - wisp.length * 0.5;
        const breathe = 0.72 + 0.28 * Math.sin(time * 0.18 + index * 1.6);
        context.save();
        context.translate(x, wisp.y + Math.sin(time * 0.14 + index) * 2.5);
        context.rotate(wisp.tilt);
        const grad = context.createLinearGradient(-wisp.length * 0.5, 0, wisp.length * 0.5, 0);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(0.5, `rgba(255, 255, 255, ${wisp.alpha * breathe})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        context.fillStyle = grad;
        context.beginPath();
        context.ellipse(0, 0, wisp.length * 0.5, Math.max(1.8, wisp.length * 0.025), 0, 0, TAU);
        context.fill();
        context.restore();
    });
};

/**
 * 太阳向左下方延伸的镜头光斑：中心一团柔亮的光，靠边一圈略亮的环，再柔和地淡出，
 * 像真正的散景光斑；不画描边，也不整片平涂——那样在蓝天上只是一块浅色的圆片。
 */
const drawBokeh = (context, backdrop, time) => {
    context.save();
    context.globalCompositeOperation = 'lighter';
    backdrop.bokeh.forEach((spot, index) => {
        const pulse = 0.76 + 0.24 * Math.sin(time * 0.55 + index * 1.4);
        const alpha = spot.alpha * pulse;

        // 先一圈比光斑本身大得多的外发光，让光斑周围的天空也被照亮，而不是孤零零一个圆片。
        const bloom = context.createRadialGradient(spot.x, spot.y, spot.r * 0.6, spot.x, spot.y, spot.r * 2.6);
        bloom.addColorStop(0, cssRgb(spot.rgb, alpha * 0.16));
        bloom.addColorStop(0.5, cssRgb(spot.rgb, alpha * 0.06));
        bloom.addColorStop(1, cssRgb(spot.rgb, 0));
        context.fillStyle = bloom;
        context.beginPath();
        context.ellipse(spot.x, spot.y, spot.r * 2.6, spot.r * 2.6, 0, 0, TAU);
        context.fill();

        // 光斑本体：中心透亮、中段略收、靠边一圈稍亮的环，最外一圈柔和淡出。
        const grad = context.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, spot.r);
        grad.addColorStop(0, cssRgb(spot.rgb, alpha * 0.3));
        grad.addColorStop(0.5, cssRgb(spot.rgb, alpha * 0.26));
        grad.addColorStop(0.8, cssRgb(spot.rgb, alpha * 0.4));
        grad.addColorStop(0.93, cssRgb(spot.rgb, alpha * 0.56));
        grad.addColorStop(1, cssRgb(spot.rgb, 0));
        context.fillStyle = grad;
        context.beginPath();
        context.ellipse(spot.x, spot.y, spot.r, spot.r, 0, 0, TAU);
        context.fill();
    });
    context.restore();
};

/** 天空中缓慢滑翔的白色飞鸟剪影。 */
const drawBirds = (context, width, backdrop, time) => {
    context.save();
    context.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    context.lineWidth = 1.45;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    backdrop.birds.forEach((bird) => {
        const span = width + 180;
        const x = (((bird.x - time * bird.speed) % span) + span) % span - 90;
        const flap = bird.size * (0.28 + 0.26 * Math.sin(time * 2.6 + bird.phase));
        context.beginPath();
        context.moveTo(x - bird.size, bird.y - flap * 0.45);
        context.quadraticCurveTo(x - bird.size * 0.42, bird.y - flap * 1.05, x, bird.y + bird.size * 0.08);
        context.quadraticCurveTo(x + bird.size * 0.42, bird.y - flap * 1.05, x + bird.size, bird.y - flap * 0.45);
        context.stroke();
    });
    context.restore();
};

/** 远岸若隐若现的微弱水岸反光点。 */
const drawShoreLights = (context, backdrop, time) => {
    context.save();
    context.globalCompositeOperation = 'lighter';
    backdrop.shoreLights.forEach((light) => {
        const flicker = 0.6 + 0.4 * Math.sin(time * 1.7 + light.phase);
        context.fillStyle = `rgba(255, 244, 212, ${light.alpha * flicker})`;
        context.beginPath();
        context.ellipse(light.x, light.y, light.r, light.r, 0, 0, TAU);
        context.fill();
    });
    context.restore();
};

/**
 * 整幅无缝透视焦散水波网：
 * 预烘焙两张完整透视的焦散层（一次性绘入湖面，绝不切横条，彻底消除横条纹），
 * 每帧以相反微位移与缓慢呼吸透明交替叠加，呈现流动的水波光网。
 */
const drawCaustics = (context, width, height, horizon, sprites, time) => {
    const waterHeight = Math.max(1, height - horizon);
    const sun = sunGeometry(width, height);
    const sunNormX = sun.x / Math.max(1, width);
    const texW = 512;
    const texH = 256;

    const texA = sprites.layer(`day-persp-caustic-v5-a|${Math.round(sunNormX * 100)}`, texW, texH, (ctx) => {
        paintPerspectiveCaustics(ctx, texW, texH, 1.7, sunNormX);
    });
    const texB = sprites.layer(`day-persp-caustic-v5-b|${Math.round(sunNormX * 100)}`, texW, texH, (ctx) => {
        paintPerspectiveCaustics(ctx, texW, texH, 9.3, sunNormX);
    });

    const shiftA = Math.sin(time * 0.36) * 14;
    const shiftB = Math.cos(time * 0.29 + 1.2) * 16;
    const breathA = 0.34 + 0.08 * Math.sin(time * 0.68);
    const breathB = 0.24 + 0.08 * Math.cos(time * 0.58 + 0.9);

    context.save();
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = breathA;
    context.drawImage(texA, shiftA - 18, horizon, width + 36, waterHeight);
    context.globalAlpha = breathB;
    context.drawImage(texB, shiftB - 18, horizon + Math.sin(time * 0.48) * 1.4, width + 36, waterHeight);
    context.restore();
};

/**
 * 太阳在水面的碎裂波纹倒影：
 * 用多层细密的横向暖金高光丝逐行错落排列（行间留出湛蓝水缝，不再糊成一片白块或整齐圆点），
 * 靠近地平线紧凑明亮、越往前景越被水波拉碎摇曳。
 */
const drawGlitter = (context, width, height, horizon, backdrop, palette, time) => {
    const sun = sunGeometry(width, height);
    context.save();
    context.globalCompositeOperation = 'lighter';

    backdrop.glitterRows.forEach((row) => {
        // 用柔和的慢波控制每一行随时间明暗呼吸与微晃。
        const wave = 0.64 + 0.36 * Math.sin(time * row.speed + row.phase);
        const driftX = Math.sin(time * 0.9 + row.phase * 1.3) * (width * (0.003 + row.t * 0.014));

        for (let s = 0; s < row.segments; s += 1) {
            const halfLen = row.spread * row.lenFactors[s] * (0.85 + 0.15 * wave);
            const cx = sun.x + driftX + row.spread * row.offsets[s] * (row.t < 0.2 ? 0.35 : 0.85);
            const ry = row.thickness * (0.48 + 0.2 * wave);
            const alpha = row.alpha * wave * (row.alphas[s] ?? 0.6);
            if (halfLen < 1.2 || alpha <= 0.012) continue;

            const grad = context.createLinearGradient(cx - halfLen, row.y, cx + halfLen, row.y);
            grad.addColorStop(0, cssRgb(palette.glitterRgb, 0));
            grad.addColorStop(0.24, cssRgb([255, 244, 206], alpha * 0.55));
            grad.addColorStop(0.5, cssRgb([255, 254, 244], alpha));
            grad.addColorStop(0.76, cssRgb([255, 244, 206], alpha * 0.55));
            grad.addColorStop(1, cssRgb(palette.glitterRgb, 0));
            context.fillStyle = grad;
            context.beginPath();
            context.ellipse(cx, row.y, halfLen, ry, 0, 0, TAU);
            context.fill();
        }
    });

    context.restore();
};

/** 湖面轻柔的横向微风涟漪弧线。 */
const drawRipples = (context, width, height, backdrop, time) => {
    context.save();
    context.lineCap = 'round';
    context.lineWidth = Math.max(1, height * 0.0014);
    backdrop.ripples.forEach((ripple) => {
        const span = width + ripple.length + 120;
        const x = (((ripple.x - time * ripple.speed) % span) + span) % span - ripple.length - 60;
        const grad = context.createLinearGradient(x, ripple.y, x + ripple.length, ripple.y);
        grad.addColorStop(0, 'rgba(220, 244, 255, 0)');
        grad.addColorStop(0.5, `rgba(228, 248, 255, ${ripple.alpha})`);
        grad.addColorStop(1, 'rgba(220, 244, 255, 0)');
        context.strokeStyle = grad;
        context.beginPath();
        context.moveTo(x, ripple.y);
        context.quadraticCurveTo(x + ripple.length * 0.5, ripple.y - ripple.bow, x + ripple.length, ripple.y);
        context.stroke();
    });
    context.restore();
};

/** 整屏白天底图：天与太阳 → 薄云/航迹 → 整朵连续积云 → 光斑/飞鸟 → 山与湖 → 整幅焦散/细浪/碎光倒影。 */
export const drawDayScene = (context, width, height, horizon, backdrop, palette, sprites, time) => {
    const scale = pixelRatio(context);
    const key = `${width}x${height}|${scale}|${paletteKey(palette)}`;
    const skyBand = horizon + 2;

    context.drawImage(
        paintLayer(sprites, `day-sky|${key}`, width, skyBand, 0, scale, (layer) => {
            paintSky(layer, width, height, horizon, palette, sprites);
        }),
        0, 0, width, skyBand,
    );

    drawWisps(context, width, backdrop, time);
    drawTrails(context, backdrop);

    // 每朵积云预渲染成一张贴图，只整体平移与轻微呼吸，云底、云腹、云顶不再相对移动。
    backdrop.clouds.forEach((cloud, cloudIdx) => {
        const group = cloud.group;
        const image = paintLayer(
            sprites,
            `day-cloud|${cloudIdx}|${key}`,
            group.box.width, group.box.height, 0, scale,
            (layer) => paintCloudGroup(layer, group, cloud.span, cloud.tall, cloud.dir, palette),
        );
        const period = width + group.box.width * 1.4;
        const rawX = cloud.x + group.box.x + group.box.width + time * cloud.speed;
        const x = ((rawX % period) + period) % period - group.box.width * 1.2;
        const swayY = Math.sin(time * group.swayFreq + group.phase) * group.swayAmp;
        const scaleX = 1 + Math.sin(time * group.swayFreq * 0.8 + group.phase) * group.scaleAmp;
        const scaleY = 1 + Math.cos(time * group.swayFreq * 0.95 + group.phase) * group.scaleAmp * 1.2;
        const drawW = group.box.width * scaleX;
        const drawH = group.box.height * scaleY;
        const drawX = x - (drawW - group.box.width) * 0.5;
        const drawY = cloud.base + group.box.y + swayY - (drawH - group.box.height);
        context.drawImage(image, drawX, drawY, drawW, drawH);
    });

    drawBirds(context, width, backdrop, time);

    const crest = Math.min(
        backdrop.ridgeFar.reduce((min, [, y]) => Math.min(min, y), Infinity),
        backdrop.ridgeMid.reduce((min, [, y]) => Math.min(min, y), Infinity),
        backdrop.ridgeNear.reduce((min, [, y]) => Math.min(min, y), Infinity),
    );
    // 湖面图层的上边缘要盖过太阳下方那层暖光（`paintGround` 的 `sunMountainMist`，从 `horizon - 0.16h` 起），
    // 否则光晕会被图层的矩形顶边齐齐切一刀，在天上留下一条贯穿全宽的亮度台阶。
    const groundTop = Math.max(0, Math.min(crest - 6, horizon - height * 0.16 - 1));
    context.drawImage(
        paintLayer(sprites, `day-ground|${key}`, width, height - groundTop, groundTop, scale, (layer) => {
            paintGround(layer, width, height, horizon, backdrop, palette);
        }),
        0, groundTop, width, height - groundTop,
    );

    // 镜头光斑在镜头里，压在远山与湖面之上：先画就会被山脊切成半圆。
    drawBokeh(context, backdrop, time);
    drawShoreLights(context, backdrop, time);
    drawCaustics(context, width, height, horizon, sprites, time);
    drawRipples(context, width, height, backdrop, time);
    drawGlitter(context, width, height, horizon, backdrop, palette, time);
};

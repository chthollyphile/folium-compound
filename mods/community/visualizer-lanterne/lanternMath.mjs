// mods/visualizer-lanterne/lanternMath.mjs
// 运动与绘制共用的小算术：夹取、缓动、缓出弹性。

export const TAU = Math.PI * 2;

export const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);

/** 1 - (1 - t)^3：点亮后顺水加速用的缓出。 */
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/** 0 → 1 的平滑过渡（缓入缓出），速度曲线和淡入淡出都用它。 */
export const smoothStep = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
};

/** smoothStep 从 0 到 t 的定积分（从速度曲线算走过的距离用）。 */
export const smoothStepIntegral = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * c - (c * c * c * c) / 2;
};

/** 落位那一下的弹性：从 0 弹到 1。 */
export const easeOutElastic = (t) => {
    const c = clamp(t, 0, 1);
    if (c <= 0) return 0;
    if (c >= 1) return 1;
    return Math.pow(2, -10 * c) * Math.sin((c * 10 - 0.75) * (TAU / 3)) + 1;
};

// mods/visualizer-lanterne/lanternColor.mjs
// 颜色的混色与写法：灯焰、莲瓣与文字在冷暗与暖亮两态之间按数值混色，
// 画的时候再拼回 css 的 rgba()。

/** 两个 rgb 之间按 t（0–1）混出一个新的 rgb。 */
export const mixRgb = (from, to, t) => {
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return [
        Math.round(from[0] + (to[0] - from[0]) * k),
        Math.round(from[1] + (to[1] - from[1]) * k),
        Math.round(from[2] + (to[2] - from[2]) * k),
    ];
};

export const cssRgb = (rgb, alpha = 1) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

/**
 * 亮度倍率：`factor` < 1 向黑压暗，> 1 朝白提亮（过半时最多提亮一半）；
 * 色相不动，只有明暗变化。旋钮「灯火亮度」就乘在这里。
 */
export const levelRgb = (rgb, factor) => {
    const k = Number.isFinite(factor) && factor > 0 ? factor : 1;
    if (k <= 1) return [Math.round(rgb[0] * k), Math.round(rgb[1] * k), Math.round(rgb[2] * k)];
    return mixRgb(rgb, [255, 255, 255], Math.min(0.5, (k - 1) * 0.5));
};

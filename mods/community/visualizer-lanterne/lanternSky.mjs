// mods/visualizer-lanterne/lanternSky.mjs
// 夜空里的月亮与白天的太阳：位置、大小与月面环形山的相对坐标都在这里，
// 画法在 lanternBackdrop，数值本身也能被单测钉住。

/** 月亮：比旧版小一圈，贴着山影上方；月海大小、浓淡各不相同，不像几粒对称圆点。 */
export const moonGeometry = (width, height) => ({
    x: width * 0.78,
    y: height * 0.19,
    r: Math.min(width, height) * 0.072,
    maria: [
        [-0.28, -0.24, 0.19, 0.2],
        [0.22, -0.16, 0.14, 0.16],
        [-0.06, 0.22, 0.16, 0.18],
        [0.3, 0.28, 0.1, 0.12],
        [-0.4, 0.1, 0.09, 0.1],
        [0.04, -0.42, 0.07, 0.09],
    ],
});

/**
 * 太阳：白天高空偏右，日轮圆盘约屏高的 8.8% 半径（外围再叠多层大光晕），
 * 与参考图的耀眼太阳比例一致。
 */
export const sunGeometry = (width, height) => ({
    x: width * 0.785,
    y: height * 0.165,
    r: Math.min(width, height) * 0.088,
});

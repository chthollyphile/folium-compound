// mods/visualizer-lanterne/lanternPerspective.mjs
// 全屏一份近大远小：地平线（深度 0）到屏幕底（深度 1）共用同一条尺寸与速度曲线。
// 歌词灯与无字闲灯都经 worldLanternSize 换算，于是同一水面深度上两批灯一样大：
// 近处又大又快，远处又小又慢，不会出现「远处歌词灯很大、旁边闲灯却缩成一小粒」。

import { clamp } from './lanternMath.mjs';

/** 全屏共用的尺寸倍率：地平线 0.16 倍，屏幕底 1 倍。 */
export const WORLD_DEPTH = { far: 0.16, near: 1 };
/** 同一深度下行进速度的倍率（近处的水流显得更快）。 */
export const PERSPECTIVE_SPEED = { far: 0.35, near: 1 };

/** 水面上一盏灯的深度：0 在地平线，1 在屏幕底。 */
export const waterDepth = (y, horizon, height) => clamp((y - horizon) / Math.max(1, height - horizon), 0, 1);

/** 全屏共用的尺寸倍率。 */
export const worldScale = (depth) => WORLD_DEPTH.far + clamp(depth, 0, 1) * (WORLD_DEPTH.near - WORLD_DEPTH.far);

/** 速度倍率：按深度在 `PERSPECTIVE_SPEED.far`..`near` 之间取值。 */
export const depthSpeed = (depth) => PERSPECTIVE_SPEED.far + clamp(depth, 0, 1) * (PERSPECTIVE_SPEED.near - PERSPECTIVE_SPEED.far);

/** 深度 `depth` 处一盏灯该多大：`baselineSize` 是歌词灯排在自己那一行（`baselineY`）的字号。 */
export const worldLanternSize = (y, baselineY, baselineSize, horizon, height) => {
    const baseline = worldScale(waterDepth(baselineY, horizon, height));
    return baseline > 0 ? baselineSize * (worldScale(waterDepth(y, horizon, height)) / baseline) : baselineSize;
};

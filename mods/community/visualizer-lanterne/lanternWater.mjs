// mods/visualizer-lanterne/lanternWater.mjs
// 水面上的那几层：灯光的倒影（柔光池 + 分段波光柱 + 近水面高光 + 冷色水线），
// 以及点亮时的涟漪。全部只读一帧算好的数，不碰时钟之外的输入。

import { clamp, TAU } from './lanternMath.mjs';
import { cssRgb } from './lanternColor.mjs';
import { n1 } from './lanternRandom.mjs';

/** 灯的倒影落在水上的那一线：灯心（含上下浮动）往下挪三分之一盏灯高。 */
export const reflectionTop = (lantern, bob) => lantern.y + bob + lantern.size * 0.34;

/** 柔光池 + 分段波光柱 + 近水面镜面高光 + 冷色水线。`horizon` 是舞台的水天分界线。 */
export const drawReflection = (context, lantern, horizon, palette, sprites, time, knobs) => {
    const { lit, alpha, size, x, y } = lantern;
    if (lit < 0.04 || alpha < 0.05 || size < 3) return;
    const depth = clamp((y - horizon) / Math.max(1, horizon * 1.5), 0, 1);
    const length = size * (1.5 + depth * 2.4);
    const beamWidth = size * (0.26 + depth * 0.22);
    const surfaceY = reflectionTop(lantern, lantern.bob);
    const flick = 0.8 + 0.2 * n1(time * 6 + lantern.phase * 7);
    // 白天水面本身很亮，倒影得压重一些才看得见（还是 source-over，不能用加色，否则糊成白）。
    const strength = Math.min(1, lit * alpha * knobs.glow * (palette.daylight ? 1.7 : 1));
    const segments = size > 30 ? 7 : 5;

    context.save();
    context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
    context.globalAlpha = Math.min(1, strength * 0.09);
    context.drawImage(
        sprites.glow(palette.lanternRgb),
        x - beamWidth * 2.25, surfaceY + length * 0.3 - length * 0.55, beamWidth * 4.5, length * 1.1,
    );
    context.restore();

    context.save();
    context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
    for (let index = 0; index < segments; index += 1) {
        const u = index / (segments - 1);
        const yy = surfaceY + u * length;
        const wobble = n1(time * 2 + lantern.phase + index * 1.83) * (1.5 + u * u * 11) * (size / 55);
        const width = beamWidth * (0.5 + u * 2.1) * (0.78 + 0.28 * n1(time * 1.7 + lantern.phase + index * 2.7));
        const height = Math.max(1.1, size * 0.05 * (1 - u * 0.45));
        context.fillStyle = cssRgb(palette.lanternRgb, strength * (0.3 * Math.pow(1 - u, 1.6) + 0.02));
        context.beginPath();
        context.roundRect(x + wobble - width / 2, yy, width, height, height / 2);
        context.fill();
    }
    for (let index = 0; index < 3; index += 1) {
        const yy = surfaceY + size * (0.05 + index * 0.15) + n1(time * 3 + lantern.phase + index) * 1.5;
        const width = beamWidth * (0.6 - index * 0.15) * (0.8 + 0.3 * n1(time * 4 + lantern.phase + index * 2));
        context.fillStyle = cssRgb(palette.flameRgb, strength * (0.5 - index * 0.14) * flick);
        context.beginPath();
        context.roundRect(x - width / 2, yy, width, Math.max(1.2, size * 0.035), 1);
        context.fill();
    }
    context.restore();

    context.save();
    context.strokeStyle = cssRgb(palette.surfaceRgb, 0.12 * strength);
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(x, surfaceY + size * 0.02, beamWidth * 1.1, size * 0.06, 0, 0, TAU);
    context.stroke();
    context.restore();

    context.save();
    context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
    context.globalAlpha = Math.min(1, 0.18 * strength * flick);
    const pool = beamWidth * 2.2;
    context.drawImage(sprites.glow(palette.lanternRgb), x - pool / 2, surfaceY - pool / 2, pool, pool);
    context.restore();
};

/** 点亮时荡开的一圈涟漪：外圈冷色、内圈暖色，随进度变淡；白天按灯的尺寸缩放并收淡。 */
export const drawRipple = (context, ripple, palette, daylight = palette.daylight) => {
    const spread = daylight ? Math.max(0.25, Math.min(0.7, (ripple.size || 60) / 90)) : 1;
    const radius = 6 + ripple.progress * 55 * spread;
    const alpha = (1 - ripple.progress) * (daylight ? 0.22 : 0.5);
    if (alpha <= 0.01) return;
    context.save();
    context.strokeStyle = cssRgb(palette.rippleRgb, alpha);
    context.lineWidth = daylight ? 1 : 1.5;
    context.beginPath();
    context.ellipse(ripple.x, ripple.y, radius, radius * 0.32, 0, 0, TAU);
    context.stroke();
    context.strokeStyle = cssRgb(palette.lanternRgb, alpha * 0.5);
    context.beginPath();
    context.ellipse(ripple.x, ripple.y, radius * 0.6, radius * 0.19, 0, 0, TAU);
    context.stroke();
    context.restore();
};

// mods/visualizer-lanterne/lanternBackdrop.mjs
// 与时间弱相关的远景与闲灯：夜空 / 白天远景、月亮、山影、水天分界线的城镇灯火、水面波光，
// 以及往夜空升的纸灯与顺流漂的无字河灯。亮色那一套的天、山、水在 lanternDay 里。
// 远景按尺寸建一次，窗口改了才重建。

import { clamp, TAU } from './lanternMath.mjs';
import { cssRgb } from './lanternColor.mjs';
import { between, hashRandom, n1 } from './lanternRandom.mjs';
import { drawLotus } from './lanternLotus.mjs';
import { waterDepth, worldScale } from './lanternPerspective.mjs';
import { moonGeometry } from './lanternSky.mjs';
import { MOON_DISC_RATIO, moonImage } from './lanternMoonImage.mjs';
import { buildDayBackdrop, drawDayScene } from './lanternDay.mjs';

const ridgePoints = (seed, amplitude, base, width) => {
    const points = [];
    for (let x = -40; x <= width + 40; x += 22) {
        const y = base - (n1(x * 0.004 + seed) * 0.5 + 0.5) * amplitude - n1(x * 0.013 + seed * 2.7) * amplitude * 0.22;
        points.push([x, y]);
    }
    return points;
};

/** 与尺寸有关、与时间无关的远景：按尺寸建一次，窗口改了才重建。 */
export const buildBackdrop = (width, height) => {
    const horizon = height * 0.38;
    const random = hashRandom('backdrop', Math.round(width / 64), Math.round(height / 64));
    const water = Math.max(1, height - horizon);
    return {
        horizon,
        // 白天那一套另起一条随机流：天数朵云、湖上多少道细浪不会因为夜里要不要画星星而变。
        day: buildDayBackdrop(width, height, horizon, hashRandom('backdrop-day', Math.round(width / 64), Math.round(height / 64))),
        stars: Array.from({ length: clamp(Math.round((width * horizon) / 7000), 70, 170) }, () => ({
            x: between(random, 0, width),
            y: between(random, 0, horizon * 0.94),
            r: between(random, 0.5, 1.6),
            phase: between(random, 0, TAU),
            speed: between(random, 0.6, 2.2),
        })),
        shimmer: Array.from({ length: 40 }, () => {
            const y = horizon + between(random, 10, Math.max(12, height - horizon - 16));
            return {
                x: between(random, 0, width),
                y,
                length: between(random, 26, 120) * (0.5 + (y - horizon) / water),
                speed: between(random, 6, 26),
                alpha: between(random, 0.03, 0.1),
                phase: between(random, 0, TAU),
            };
        }),
        town: Array.from({ length: 22 }, () => ({
            x: between(random, width * 0.04, width * 0.96),
            y: horizon - between(random, 1, 7),
            phase: between(random, 0, TAU),
        })),
        ridgeFar: ridgePoints(3.1, height * 0.075, horizon - height * 0.035, width),
        ridgeNear: ridgePoints(8.7, height * 0.05, horizon - height * 0.012, width),
    };
};

const fillRidge = (context, points, horizon) => {
    context.beginPath();
    context.moveTo(points[0][0], horizon + 4);
    points.forEach(([x, y]) => context.lineTo(x, y));
    context.lineTo(points[points.length - 1][0], horizon + 4);
    context.closePath();
    context.fill();
};

/** 夜里的月亮：柔和大气光晕 + 带不规则环形山与明暗面的银白圆盘 + 细亮边。 */
const drawMoon = (context, width, height, palette, sprites) => {
    const moon = moonGeometry(width, height);
    const { x, y, r } = moon;
    context.globalAlpha = 0.28;
    context.drawImage(sprites.glow([200, 215, 245]), x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
    context.globalAlpha = 1;

    // 内嵌的透明背景月亮图：月海、环形山与边缘昏暗都在图里，画一次就到位。
    // 贴图外圈留了一圈柔光，月面只占半宽的 `MOON_DISC_RATIO`：按它放大，月面才正好落在 r 上。
    const image = moonImage();
    if (image) {
        const half = r / MOON_DISC_RATIO;
        context.drawImage(image, x - half, y - half, half * 2, half * 2);
        return;
    }

    // 首帧图片还没解码完时的兜底：同样的月面与明暗面，不空着一轮。
    const disc = context.createRadialGradient(x - r * 0.22, y - r * 0.25, r * 0.08, x, y, r);
    disc.addColorStop(0, '#f5f4ec');
    disc.addColorStop(0.68, '#e4e3d8');
    disc.addColorStop(1, '#b9bcc0');
    context.fillStyle = disc;
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.fill();

    // 月海（环形山）：大小、浓淡不一，边缘用径向渐变融进月面，避免几粒规整圆点。
    moon.maria.forEach(([dx, dy, radius, alpha]) => {
        const mx = x + r * dx;
        const my = y + r * dy;
        const mr = r * radius;
        const maria = context.createRadialGradient(mx - mr * 0.15, my - mr * 0.15, mr * 0.1, mx, my, mr);
        maria.addColorStop(0, `rgba(126, 134, 148, ${alpha})`);
        maria.addColorStop(0.72, `rgba(142, 149, 160, ${alpha * 0.65})`);
        maria.addColorStop(1, 'rgba(150, 156, 166, 0)');
        context.fillStyle = maria;
        context.beginPath();
        context.arc(mx, my, mr, 0, TAU);
        context.fill();
    });
    // 右下角稍暗的阴影，让球面有立体感。
    const shade = context.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.2, x, y, r * 1.15);
    shade.addColorStop(0, 'rgba(20, 28, 48, 0)');
    shade.addColorStop(1, 'rgba(20, 28, 48, 0.16)');
    context.fillStyle = shade;
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.fill();

    context.strokeStyle = 'rgba(250, 248, 236, 0.35)';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, r - 0.5, 0, TAU);
    context.stroke();
};

/** 夜里的远景：天光、星、月、两层山影与镇上的灯火。 */
const drawNightSky = (context, width, height, horizon, backdrop, palette, sprites, time) => {
    // 地平线附近一层薄薄的暖光：镇子的灯映在夜气里。
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 0.1;
    context.drawImage(sprites.glow(palette.lanternRgb), width * 0.5 - width * 0.45, horizon - width * 0.25, width * 0.9, width * 0.5);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;

    backdrop.stars.forEach((star) => {
        const alpha = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(time * star.speed + star.phase));
        context.fillStyle = cssRgb(palette.starRgb, alpha);
        context.beginPath();
        context.arc(star.x, star.y, star.r, 0, TAU);
        context.fill();
    });
    drawMoon(context, width, height, palette, sprites);

    context.fillStyle = palette.ridgeFar;
    fillRidge(context, backdrop.ridgeFar, horizon);
    context.fillStyle = palette.ridgeNear;
    fillRidge(context, backdrop.ridgeNear, horizon);
    backdrop.town.forEach((house) => {
        const alpha = 0.4 + 0.4 * (0.5 + 0.5 * n1(time * 2 + house.phase));
        context.fillStyle = cssRgb(palette.lanternRgb, alpha);
        context.fillRect(house.x - 0.8, house.y - 0.8, 1.6, 1.6);
    });
};

/** 夜里的水面：水天线上一道暗过渡，再叠一层流动的波光。 */
const drawNightWater = (context, width, horizon, backdrop, palette, time) => {
    const seam = context.createLinearGradient(0, horizon, 0, horizon + 70);
    seam.addColorStop(0, palette.seamTop);
    seam.addColorStop(1, palette.seamFade);
    context.fillStyle = seam;
    context.fillRect(0, horizon, width, 70);

    context.globalCompositeOperation = 'lighter';
    backdrop.shimmer.forEach((streak) => {
        const span = width + streak.length;
        const x = ((((streak.x - time * streak.speed) % span) + span) % span) - streak.length;
        const alpha = streak.alpha * (0.6 + 0.4 * Math.sin(time * 1.3 + streak.phase));
        context.fillStyle = cssRgb(palette.starRgb, alpha);
        context.fillRect(x, streak.y, streak.length, 1.4);
    });
    context.globalCompositeOperation = 'source-over';
};

/** 画整屏的底：夜空与星月、河面与波光（亮色那一套整张交给 lanternDay）。透明表面与宿主画背景时整块不画。 */
export const drawBackdrop = (context, width, height, backdrop, palette, sprites, time) => {
    if (palette.daylight) {
        drawDayScene(context, width, height, backdrop.horizon, backdrop.day, palette, sprites, time);
        return;
    }
    const { horizon } = backdrop;
    const sky = context.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(0.45, palette.skyMid);
    sky.addColorStop(1, palette.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, width, horizon + 2);
    drawNightSky(context, width, height, horizon, backdrop, palette, sprites, time);

    const water = context.createLinearGradient(0, horizon, 0, height);
    water.addColorStop(0, palette.waterTop);
    water.addColorStop(0.12, palette.waterMid);
    water.addColorStop(1, palette.waterBottom);
    context.fillStyle = water;
    context.fillRect(0, horizon, width, height - horizon);
    drawNightWater(context, width, horizon, backdrop, palette, time);
};

/** 往夜空升的纸灯：灯下暖、灯口暗，顶上带一点亮光。 */
export const drawSkyLanterns = (context, sky, palette, sprites, time) => {
    sky.forEach((lantern) => {
        const flick = 0.8 + 0.2 * n1(time * 5 + lantern.phase);
        const width = lantern.size * 0.9;
        const height = lantern.size * 1.1;
        context.save();
        context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
        context.globalAlpha = Math.min(1, lantern.alpha * 0.5 * flick);
        const glowSize = lantern.size * 4.4;
        context.drawImage(sprites.glow(palette.lanternRgb), lantern.x - glowSize / 2, lantern.y - glowSize / 2, glowSize, glowSize);
        context.restore();

        context.save();
        context.globalAlpha = lantern.alpha;
        const body = context.createLinearGradient(lantern.x, lantern.y - height * 0.7, lantern.x, lantern.y + height * 0.3);
        body.addColorStop(0, palette.daylight ? '#f0a860' : '#ffb45e');
        body.addColorStop(1, palette.daylight ? '#c9783c' : '#d97a3e');
        context.fillStyle = body;
        context.beginPath();
        context.roundRect(lantern.x - width / 2, lantern.y - height * 0.7, width, height, 2);
        context.fill();
        context.fillStyle = palette.daylight ? 'rgba(90, 50, 22, 0.5)' : 'rgba(140, 60, 30, 0.6)';
        context.fillRect(lantern.x - width / 2, lantern.y + height * 0.28, width, height * 0.14);
        context.restore();
    });
};

/** 一盏无字闲灯：和歌词灯同一朵莲、同样点火，只是不写歌词。 */
export const drawAmbientBoat = (context, boat, palette, sprites, time, knobs, stage) => {
    if (boat.size < 2 || boat.alpha <= 0.01) return;
    // 与歌词灯同一套近大远小：按闲灯当时的水面深度再校正一次（含随波上下浮动）。
    const y = boat.y + Math.sin(time * 1.2 + boat.phase) * 2;
    const size = stage
        ? boat.size * (worldScale(waterDepth(y, stage.horizon, stage.height)) / worldScale(boat.depth))
        : boat.size;
    const lantern = {
        x: boat.x,
        y,
        size,
        alpha: boat.alpha * 0.9,
        lit: 1,
        igniteAge: 10,
        phase: boat.phase,
        text: '',
        textAlpha: 0,
    };
    // 莲灯的所有形状都以灯心为原点画，这里把画布原点挪到闲灯的水线上。
    context.save();
    context.translate(lantern.x, lantern.y);
    context.globalAlpha = lantern.alpha;
    // 闲灯是点缀，光晕比歌词灯收一半；旋钮「灯火亮度」照旧乘上去。
    drawLotus(context, lantern, palette, sprites, time, { ...knobs, glow: knobs.glow * 0.62 });
    context.restore();
};

// mods/visualizer-lanterne/lanternRender.mjs
// 唯一碰 canvas 的层：把一帧算好的场景按「远景 → 纸灯 → 涟漪 → 倒影 → 闲灯 → 灯与字 → 暗角」
// 的顺序叠到 canvas 上。几何、时间与颜色都在别的文件里算好，这里只负责画。

import { buildBackdrop, drawBackdrop, drawSkyLanterns, drawAmbientBoat } from './lanternBackdrop.mjs';
import { drawLotus, drawLotusText, lanternBob } from './lanternLotus.mjs';
import { drawReflection, drawRipple } from './lanternWater.mjs';
import { createSprites } from './lanternSprites.mjs';
import { withGlow } from './lanternPalette.mjs';

/** 水面上的灯：投影、光晕、莲瓣、火苗，再叠上那个字（`showText` 为假时只画灯）。 */
const drawLantern = (context, lantern, palette, font, sprites, time, knobs, showText) => {
    const size = lantern.size;
    if (size < 2 || lantern.alpha <= 0.01) return;
    const bob = lantern.bob ?? lanternBob(lantern, time);
    context.save();
    context.translate(lantern.x, lantern.y + bob);
    context.rotate(Math.sin(time * 0.9 + lantern.phase) * 0.045);
    context.globalAlpha = lantern.alpha;
    drawLotus(context, lantern, palette, sprites, time, knobs);
    if (showText) drawLotusText(context, lantern, palette, font, time, knobs, sprites);
    context.restore();
};

/**
 * 一帧画一套：按尺寸缓存远景，按颜色缓存光晕精灵与预渲染图层，
 * `draw` 只消费 scene.resolveScene 与 layout.resolveAmbient 算出来的数。
 */
export const createLanternRenderer = () => {
    const sprites = createSprites();
    let backdrop = null;
    let backdropSize = { width: -1, height: -1 };

    return {
        /**
         * `frame` 是 `resolveScene` 的解，`ambient` 是 `resolveAmbient` 的解，
         * `font` 是 `{ stack, weight }`，`knobs` 是夹好的旋钮，`showText` 是宿主是否要歌词文字。
         * 旋钮「灯火亮度」（`knobs.glow`）在这一层统一落到画面上（`withGlow`），
         * 所以调用方传进来的是没乘过亮度的那套配色。
         */
        draw(context, { width, height, frame, ambient, palette: basePalette, font, time, knobs, surface, showText = true }) {
            const palette = withGlow(basePalette, knobs.glow);
            if (!(width > 0) || !(height > 0)) return;
            if (backdropSize.width !== width || backdropSize.height !== height) {
                backdrop = buildBackdrop(width, height);
                backdropSize = { width, height };
            }
            // 旋钮「显示背景」关掉后不画内置天空 / 河面与暗角，露出宿主设置的背景；
            // 透明表面与宿主画背景时照旧整块不画。
            const bare = Boolean(surface?.transparent || surface?.hostBackground || knobs.showBackdrop === false);
            if (!bare) drawBackdrop(context, width, height, backdrop, palette, sprites, time);
            // 白天没有升空纸灯；关掉背景时也不画它们（它们属于天空，不属于灯 / 文字 / 倒影）。
            if (!bare && !palette.daylight) drawSkyLanterns(context, ambient.sky, palette, sprites, time);

            // 涟漪在水面上、灯身之下；白天涟漪更淡，免得在亮色河面上盖过灯本身。
            if (knobs.reflection) {
                frame.ripples.forEach((ripple) => drawRipple(context, ripple, palette));
            }

            // 倒影先铺在水上，再让船身和闲灯压在上面。
            if (knobs.reflection) {
                frame.lanterns.forEach((lantern) => {
                    drawReflection(context, lantern, backdrop.horizon, palette, sprites, time, knobs);
                });
            }
            ambient.boats.forEach((boat) => drawAmbientBoat(context, boat, palette, sprites, time, knobs, {
                horizon: backdrop.horizon, height,
            }));
            frame.lanterns.forEach((lantern) => drawLantern(context, lantern, palette, font, sprites, time, knobs, showText));
            if (!bare) {
                const vignette = context.createRadialGradient(
                    width / 2, height * 0.55, Math.min(width, height) * 0.42,
                    width / 2, height * 0.55, Math.hypot(width, height) * 0.62,
                );
                vignette.addColorStop(0, 'rgba(2, 4, 12, 0)');
                vignette.addColorStop(1, palette.vignette);
                context.fillStyle = vignette;
                context.fillRect(0, 0, width, height);
            }
        },
        /** 换主题、尺寸变化时不强求重建，但可以主动丢掉缓存。 */
        clear() {
            sprites.clear();
            backdrop = null;
            backdropSize = { width: -1, height: -1 };
        },
    };
};

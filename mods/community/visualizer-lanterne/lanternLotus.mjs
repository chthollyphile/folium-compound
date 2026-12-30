// mods/visualizer-lanterne/lanternLotus.mjs
// 一盏河灯的画法：四层莲瓣、灯芯座、火苗、水面投影，以及灯上那一个单词 / 汉字。
// 颜色全部从 palette 的冷暖两态里按 `lit` 混出来：没点亮时是 `petals` / `wickRgb` 的前一态，
// 点亮后莲瓣转暖、火苗长出来、字换成由上到下的渐变并罩一层光晕（两套主题各有各的光晕）。

import { clamp, easeOutElastic, TAU } from './lanternMath.mjs';
import { cssRgb, mixRgb } from './lanternColor.mjs';
import { n1 } from './lanternRandom.mjs';

/** 灯在水面上的上下浮动（像素）：灯越大晃得越开。 */
export const lanternBob = (lantern, time) => Math.sin(time * 1.25 + lantern.phase) * (2.2 + clamp(lantern.size / 70, 0, 1) * 2.6);

/** 一片从原点朝外伸的莲瓣：两侧弧线在尖端收成一点，`width` 是瓣最宽处。 */
const petalPath = (context, length, width) => {
    context.moveTo(0, 0);
    context.quadraticCurveTo(length * 0.45, width, length, 0);
    context.quadraticCurveTo(length * 0.45, -width, 0, 0);
};

const petal = (context, angle, length, width) => {
    context.save();
    context.rotate(-Math.PI / 2 + angle);
    petalPath(context, length, width);
    context.restore();
};

/** 火苗：外层灯火色、内焰暖白，底下一点冷蓝的焰根；`flameScale` 管它有没有长出来。 */
const drawFlame = (context, lantern, palette, sprites, time, knobs, flameY, flameScale, flicker) => {
    const size = lantern.size;
    if (flameScale <= 0.02) {
        context.strokeStyle = cssRgb(palette.wickRgb, 0.8);
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(0, flameY);
        context.lineTo(0, flameY - size * 0.06);
        context.stroke();
        return;
    }
    const flameHeight = size * 0.46 * flameScale * flicker;
    const flameWidth = flameHeight * 0.44;
    const lean = n1(time * 3.1 + lantern.phase) * 0.16;
    context.save();
    context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
    context.globalAlpha = Math.min(1, lantern.alpha * flameScale * 0.5 * knobs.glow);
    const glowSize = flameHeight * 4.4;
    context.drawImage(sprites.glow(palette.lanternRgb), -glowSize / 2, flameY - flameHeight * 0.45 - glowSize / 2, glowSize, glowSize);
    context.restore();

    context.save();
    context.translate(0, flameY);
    context.fillStyle = cssRgb(palette.wickRgb, 0.4);
    context.beginPath();
    context.ellipse(0, flameHeight * 0.02, flameWidth * 0.62, flameHeight * 0.14, 0, 0, TAU);
    context.fill();
    context.fillStyle = cssRgb(palette.lanternRgb, 0.95);
    context.beginPath();
    context.moveTo(-flameWidth / 2, 0);
    context.quadraticCurveTo(-flameWidth * 0.62, -flameHeight * 0.52, lean * flameHeight * 0.55, -flameHeight);
    context.quadraticCurveTo(flameWidth * 0.62, -flameHeight * 0.52, flameWidth / 2, 0);
    context.closePath();
    context.fill();
    context.fillStyle = cssRgb(palette.flameRgb, 0.95);
    const coreHeight = flameHeight * 0.55;
    const coreWidth = flameWidth * 0.5;
    context.beginPath();
    context.moveTo(-coreWidth / 2, 0);
    context.quadraticCurveTo(-coreWidth * 0.6, -coreHeight * 0.5, lean * coreHeight * 0.5, -coreHeight);
    context.quadraticCurveTo(coreWidth * 0.6, -coreHeight * 0.5, coreWidth / 2, 0);
    context.closePath();
    context.fill();
    context.restore();
};

/**
 * 一朵莲灯：投影、光晕、四层莲瓣、灯芯座与火苗。只画灯，不画字。
 * 画之前调用方已经 `translate` 到灯心，这里只管以原点为水线的那些形状。
 */
export const drawLotus = (context, lantern, palette, sprites, time, knobs) => {
    const size = lantern.size;
    if (size < 2 || lantern.alpha <= 0.01) return;
    const lit = lantern.lit;
    const flicker = 0.85 + 0.15 * n1(time * 7 + lantern.phase * 9);
    const width = size * 1.3;
    const height = size * 0.5;

    // 水面投影：灯底下那一小片暗。
    context.fillStyle = palette.shadow;
    context.beginPath();
    context.ellipse(0, height * 0.42, width * 0.62, height * 0.3, 0, 0, TAU);
    context.fill();

    if (lit > 0.03) {
        const glowSize = width * 2.3;
        context.save();
        // 白天的底本来就亮，`lighter` 加一点点就够，再多就把粉瓣糊成一片白。
        context.globalCompositeOperation = 'lighter';
        context.globalAlpha = Math.min(1, lantern.alpha * lit * flicker * knobs.glow * (palette.daylight ? 0.1 : 0.3));
        context.drawImage(sprites.glow(palette.daylight ? palette.flameRgb : palette.lanternRgb), -glowSize / 2, height * 0.1 - glowSize / 2, glowSize, glowSize);
        context.restore();
    }

    // 后三瓣：亮起来时由暗红渐成暖橙。
    context.fillStyle = cssRgb(mixRgb(palette.petals.back[0], palette.petals.back[1], lit));
    context.beginPath();
    context.save();
    context.translate(0, -height * 0.05);
    petal(context, -0.85, width * 0.5, width * 0.13);
    petal(context, 0, width * 0.56, width * 0.14);
    petal(context, 0.85, width * 0.5, width * 0.13);
    context.restore();
    context.fill();
    // 中两瓣。
    context.fillStyle = cssRgb(mixRgb(palette.petals.mid[0], palette.petals.mid[1], lit));
    context.beginPath();
    context.save();
    context.translate(0, -height * 0.02);
    petal(context, -0.45, width * 0.44, width * 0.13);
    petal(context, 0.45, width * 0.44, width * 0.13);
    context.restore();
    context.fill();
    // 灯芯座：暗时是 `wickRgb`（夜里水面的冷蓝、白天是粉瓣的暖色，都不发灰），
    // 亮起来转成暖白，藏在火苗底下；白天用暖杏色，才不会在粉瓣中间立起一根白柱子。
    context.fillStyle = cssRgb(mixRgb(
        palette.wickRgb,
        palette.daylight ? [255, 222, 176] : [246, 232, 200],
        lit,
    ));
    context.beginPath();
    context.roundRect(-size * 0.075, -height * 0.12 - size * 0.2, size * 0.15, size * 0.2, 2);
    context.fill();

    const flameY = -height * 0.12 - size * 0.2;
    const flameScale = lit * (lantern.igniteAge < 0 ? 0 : easeOutElastic(clamp(lantern.igniteAge / 0.55, 0, 1)));
    drawFlame(context, lantern, palette, sprites, time, knobs, flameY, flameScale, flicker);

    // 前三瓣：一个兜住火苗的小船。
    const front = mixRgb(palette.petals.front[0], palette.petals.front[1], lit);
    context.fillStyle = cssRgb(front);
    context.beginPath();
    context.moveTo(-width / 2, -height * 0.08);
    context.quadraticCurveTo(-width * 0.34, height * 0.62, 0, height * 0.62);
    context.quadraticCurveTo(width * 0.34, height * 0.62, width / 2, -height * 0.08);
    context.quadraticCurveTo(0, height * 0.2, -width / 2, -height * 0.08);
    context.closePath();
    context.fill();
    // 前方两片翘起的花瓣。
    context.fillStyle = cssRgb(mixRgb(palette.petals.front2[0], palette.petals.front2[1], lit));
    context.beginPath();
    context.save();
    context.translate(0, height * 0.1);
    petal(context, -1.22, width * 0.34, width * 0.1);
    petal(context, 1.22, width * 0.34, width * 0.1);
    context.restore();
    context.fill();
    // 点亮时船沿描一圈暖光。
    if (lit > 0.03) {
        context.strokeStyle = cssRgb(palette.lanternRgb, 0.5 * lit);
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(-width / 2, -height * 0.08);
        context.quadraticCurveTo(0, height * 0.2, width / 2, -height * 0.08);
        context.stroke();
    }
    // 点亮时灯芯往外透光：粉瓣靠灯芯那一圈被映成暖白，越往外越淡。白天水亮、粉瓣浅，
    // 靠这一层才看得出灯是亮的；夜里灯本来就是亮的（光晕与火苗够了），不叠。
    if (lit > 0.03 && palette.daylight) {
        const coreY = flameY + size * 0.1;
        const reach = size * 0.46;
        const core = context.createRadialGradient(0, coreY, size * 0.03, 0, coreY, reach);
        core.addColorStop(0, cssRgb(palette.flameRgb, 0.5 * lit));
        core.addColorStop(0.4, cssRgb(palette.lanternRgb, 0.3 * lit));
        core.addColorStop(1, cssRgb(palette.lanternRgb, 0));
        context.save();
        context.globalCompositeOperation = 'lighter';
        context.globalAlpha = Math.min(1, lantern.alpha * 0.55);
        context.fillStyle = core;
        context.beginPath();
        context.arc(0, coreY, reach, 0, TAU);
        context.fill();
        context.restore();
    }
};

/**
 * 灯上的那一个字 / 单词：没亮时是水面的冷色，亮起来之后是上暖白、下灯火金的竖向渐变，
 * 背后衬一层灯光。字的字号只跟灯走，开口时不放缩放动画。
 */
export const drawLotusText = (context, lantern, palette, font, time, knobs, sprites) => {
    const size = lantern.size;
    const textAlpha = lantern.textAlpha;
    if (textAlpha <= 0.02 || !lantern.text || size < 2) return;
    const lit = lantern.lit;
    context.save();
    context.translate(0, -size * 1.05);
    context.font = `${font.weight} ${size}px ${font.stack || 'serif'}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    if (lit > 0.02) {
        context.save();
        context.globalCompositeOperation = palette.daylight ? 'source-over' : 'lighter';
        context.globalAlpha = Math.min(1, lantern.alpha * lit * textAlpha * 0.24 * knobs.glow);
        const glowSize = size * 1.9;
        context.drawImage(sprites.glow(palette.lanternRgb), -glowSize / 2, -glowSize / 2, glowSize, glowSize);
        context.restore();

        context.save();
        context.globalAlpha = Math.min(1, lantern.alpha * lit * textAlpha);
        const gradient = context.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
        gradient.addColorStop(0, cssRgb(palette.textWarm.top));
        gradient.addColorStop(0.55, cssRgb(palette.textWarm.mid));
        gradient.addColorStop(1, cssRgb(palette.textWarm.bottom));
        context.fillStyle = gradient;
        // 发光（canvas 的 `shadowBlur`，相当于 CSS 的 text-shadow）：
        // 夜里字是暖白，罩一层灯火色；白天的字是墨蓝，罩一层暖白光晕，亮底上也浮得起来。
        if (lit > 0.5 && size > 30) {
            context.shadowColor = cssRgb(palette.daylight ? palette.flameRgb : palette.lanternRgb, palette.daylight ? 0.85 : 0.9);
            context.shadowBlur = size * (palette.daylight ? 0.3 : 0.2);
        }
        context.fillText(lantern.text, 0, 0);
        context.restore();
    }
    if (lit < 0.999) {
        context.save();
        context.globalAlpha = (1 - lit) * lantern.alpha * (palette.daylight ? 0.72 : 0.55) * textAlpha;
        context.fillStyle = cssRgb(palette.textCool.mid);
        context.fillText(lantern.text, 0, 0);
        context.restore();
    }
    context.restore();
};

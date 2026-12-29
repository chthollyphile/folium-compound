// 空间幕布：歌词是悬浮在空间里的字面；横排西文保持整行，中文按竖卷换列。

import {
    TAU, clamp, lerp, smoothstep, easeInQuad, easeOutCubic, hashString, mulberry32, rgba, withAlpha,
} from './util.mjs';
import { getPalette, fontString } from './palette.mjs';
import {
    buildGlyphTimeline, glyphFillProgress, isSpaceGlyph, isCjkText, graphemes, resolveLineIndex,
} from './lyrics.mjs';
import { mountCanvas } from './lifecycle.mjs';
import { LiveAudio } from './audio.mjs';
import { applyKeywordColors, keywordInkAndDim } from './keywords.mjs';

const EXIT_DURATION = 0.9;

const measureGlyph = (g, state, font, ch) => {
    const key = `${font}|${ch}`;
    let value = state.measures.get(key);
    if (value === undefined) {
        g.font = font;
        value = g.measureText(ch).width;
        state.measures.set(key, value);
    }
    return value;
};

/**
 * Lay a line out in local CSS pixels around the origin. Every item has its own centre and advance
 * width so the projection can give each glyph its own perspective-correct affine transform.
 */
const layoutLine = (g, state, palette, line, width, height, folium, ctx) => {
    const glyphs = buildGlyphTimeline(line);
    if (glyphs.length === 0) return null;
    applyKeywordColors(folium, ctx, line, glyphs);
    const vertical = isCjkText(line.fullText);
    const weight = Math.max(600, Number(palette.weight) || 650);
    let size = Math.max(18, height * 0.132) * palette.fontScale;
    if (vertical) {
        // Fit the longest plausible chorus line on narrow stages by shrinking a little, never below
        // a size that still reads as a lyric. Typical 4–16 character lines keep the full size.
        const visibleCount = glyphs.filter((glyph) => !isSpaceGlyph(glyph.ch)).length;
        const maxColumnsAtFull = Math.max(1, Math.floor((width * 0.86) / (size * 1.36)));
        const maxRowsAtFull = Math.max(2, Math.floor((height * 0.62) / (size * 1.04)));
        if (Math.ceil(visibleCount / maxRowsAtFull) > maxColumnsAtFull) {
            const needed = visibleCount / (maxColumnsAtFull * maxRowsAtFull);
            size *= Math.max(0.56, Math.min(1, Math.sqrt(1 / needed)));
        }
        const lineHeight = size * 1.035;
        const columnWidth = size * 1.36;
        let rowsPerColumn = Math.max(2, Math.floor((height * 0.60) / lineHeight));
        const columnsAllowed = Math.max(1, Math.floor((width * 0.88) / columnWidth));
        const visible = glyphs.filter((glyph) => !isSpaceGlyph(glyph.ch));
        while (Math.ceil(visible.length / rowsPerColumn) > columnsAllowed && rowsPerColumn < visible.length) rowsPerColumn += 1;
        const columns = Math.ceil(visible.length / rowsPerColumn);
        // Balance the last column instead of leaving a one-character orphan when the line allows it.
        rowsPerColumn = Math.ceil(visible.length / columns);
        const items = visible.map((glyph, index) => {
            const column = Math.floor(index / rowsPerColumn);
            const row = index % rowsPerColumn;
            return {
                glyph,
                lx: ((columns - 1) * 0.5 - column) * columnWidth,
                ly: (-(rowsPerColumn - 1) * 0.5 + row) * lineHeight,
                w: size,
            };
        });
        return { vertical, size, items };
    }

    const font = fontString(palette, size, weight);
    let widths = glyphs.map((glyph) => measureGlyph(g, state, font, glyph.ch));
    let total = widths.reduce((sum, value) => sum + value, 0);
    if (total > width * 0.88) {
        size *= (width * 0.88) / total;
        size = Math.max(18, size);
        const nextFont = fontString(palette, size, weight);
        widths = glyphs.map((glyph) => measureGlyph(g, state, nextFont, glyph.ch));
        total = widths.reduce((sum, value) => sum + value, 0);
    }
    let cursor = -total * 0.5;
    const items = glyphs.map((glyph, index) => {
        const lx = cursor + widths[index] * 0.5;
        cursor += widths[index];
        return { glyph, lx, ly: 0, w: widths[index] };
    }).filter((item) => !isSpaceGlyph(item.glyph.ch));
    return { vertical, size, items };
};

const identityPose = () => ({ tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0, roll: 0 });

const projectLocal = (lx, ly, pose, width, height) => {
    const roll = pose.roll;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const rx = lx * cr - ly * sr;
    const ry = lx * sr + ly * cr;
    let x = rx;
    let y = -ry;
    let z = 0;
    const cyaw = Math.cos(pose.yaw);
    const syaw = Math.sin(pose.yaw);
    const x1 = x * cyaw + z * syaw;
    const z1 = -x * syaw + z * cyaw;
    const cp = Math.cos(pose.pitch);
    const sp = Math.sin(pose.pitch);
    const y1 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const wx = x1 + pose.tx;
    const wy = y1 + pose.ty;
    const wz = z2 + pose.tz;
    const distance = Math.max(height * 1.2, 4 * height + wz);
    return {
        x: width * 0.5 + (wx * (4 * height)) / distance,
        y: height * 0.5 - (wy * (4 * height)) / distance,
    };
};

const activePose = (t, index, width, height, pulse, motion) => {
    const phase = t * 0.69 + index * 1.618;
    return {
        tx: Math.sin(phase) * width * 0.050 * motion + pulse * width * 0.004 * Math.cos(phase) * motion,
        ty: height * 0.081
            + Math.sin(phase * 0.79 + 1.2 + index * 0.41) * height * 0.020 * motion
            + pulse * height * 0.012 * motion,
        tz: Math.cos(phase * 0.84 + index * 0.63) * height * 0.19 * motion + pulse * height * 0.065 * motion,
        yaw: Math.sin(phase * 0.88 + index * 0.9) * 0.225 * motion + pulse * 0.045 * Math.sin(phase) * motion,
        pitch: Math.sin(phase * 0.64 + index * 0.78) * 0.075 * motion,
        roll: Math.sin(phase * 0.74 + index * 0.52) * 0.060 * motion + pulse * 0.010 * Math.cos(phase) * motion,
    };
};

const lifecycle = (line, index, lines, time, width, height) => {
    const start = line.startTime ?? 0;
    const end = line.endTime ?? start + 3;
    const nextStart = lines[index + 1]?.startTime;
    let exitAt;
    if (Number.isFinite(nextStart)) exitAt = Math.min(nextStart - 0.68, end + 0.72);
    else exitAt = end + 0.32;
    exitAt = Math.max(start + 0.72, exitAt);
    const age = time - start;
    const enter = smoothstep(0, 0.38, age);
    const u = clamp((time - exitAt) / EXIT_DURATION);
    const direction = index % 2 === 0 ? -1 : 1;
    return { enter, u, direction, active: u <= 0 };
};

const drawDust = (g, state, width, height, palette, time, pulse) => {
    const hm = Math.min(width, height);
    for (const dot of state.dust) {
        const twinkle = 0.55 + 0.45 * Math.sin(time * dot.speed + dot.phase);
        const alpha = (palette.dark ? 0.15 : 0.11) * dot.alpha * twinkle;
        if (alpha < 0.018) continue;
        const x = dot.x * width + Math.sin(time * 0.11 + dot.phase) * hm * 0.006;
        const y = dot.y * height + Math.cos(time * 0.09 + dot.phase) * hm * 0.005;
        const r = Math.max(0.55, hm * 0.00125 * dot.size * (1 + pulse * 0.16));
        g.fillStyle = rgba(palette.ink, alpha);
        g.fillRect(x - r, y - r, r * 2, r * 2);
    }
};

const drawDotFloor = (g, width, height, palette, values, pulse) => {
    const cols = values.length;
    const rows = 9;
    const cx = width * 0.5;
    const hm = Math.min(width, height);
    const dot = Math.max(2.1, hm * 0.0147);
    const gapY = dot * 2.1;
    const span = width * 0.595;
    const baseline = height * 0.925;
    const curve = height * 0.044;
    const common = (palette.dark ? 1 : 0.82);
    for (let j = 0; j < cols; j += 1) {
        const u = cols === 1 ? 0 : (j / (cols - 1)) * 2 - 1;
        const x = cx + u * span * 0.5;
        const bottom = baseline - curve * u * u;
        const edge = Math.pow(clamp(1 - Math.abs(u) * 0.92), 0.42);
        const energy = values[j];
        const levelMax = rows - 1;
        for (let r = 0; r < rows; r += 1) {
            const level = r / levelMax;
            const y = bottom - r * gapY;
            const lit = clamp((energy * (rows + 0.5) - r) / 1.35);
            const unlitAlpha = (palette.dark ? 0.060 : 0.052) * edge;
            const hot = Math.pow(level, 1.2) * (0.24 + pulse * 0.13);
            const alpha = (unlitAlpha + lit * (0.115 + hot) * common) * (0.66 + edge * 0.34);
            const side = dot * (0.72 + lit * (0.18 + level * 0.17));
            g.fillStyle = rgba(palette.ink, alpha);
            g.fillRect(x - side * 0.5, y - side * 0.5, side, side);
        }
    }
};

const drawBarFloor = (g, width, height, palette, values, time, pulse) => {
    const cols = values.length;
    const left = width * 0.032;
    const right = width * 0.968;
    const baseline = height * 0.925;
    const maxH = height * 0.36;
    const lineWidth = Math.max(1.4, width * 0.0042);
    g.lineCap = 'butt';
    for (let j = 0; j < cols; j += 1) {
        const u = cols === 1 ? 0.5 : j / (cols - 1);
        const x = lerp(left, right, u);
        const shape = 0.58 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(u * 12.5 + 0.73 + Math.sin(time * 0.17) * 0.3), 1.4);
        const h = maxH * (0.07 + values[j] * 0.93 * shape) * (1 + pulse * 0.10);
        const top = Math.max(height * 0.19, baseline - h);
        const topAlpha = (palette.dark ? 0.60 : 0.62) + pulse * 0.10;
        const gradient = g.createLinearGradient(0, top, 0, baseline);
        gradient.addColorStop(0, rgba(palette.ink, topAlpha));
        gradient.addColorStop(0.55, rgba(palette.ink, topAlpha * 0.47));
        gradient.addColorStop(1, rgba(palette.ink, 0));
        g.strokeStyle = gradient;
        g.lineWidth = lineWidth;
        g.beginPath();
        g.moveTo(x, baseline);
        g.lineTo(x, top);
        g.stroke();
    }
};

const paintLine = (g, state, palette, layout, pose, time, alphaMultiply, width, height, dpr) => {
    if (!layout || alphaMultiply <= 0.002) return;
    const weight = Math.max(600, Number(palette.weight) || 650);
    const font = fontString(palette, layout.size, weight);
    const opacity = clamp(alphaMultiply);
    const baseAlpha = (palette.dark ? 0.33 : 0.30) * opacity;
    const brightAlpha = (palette.dark ? 0.965 : 0.94) * opacity;
    g.save();
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const bright = rgba(palette.ink, brightAlpha);
    const dim = rgba(palette.ink, baseAlpha);
    const tints = new Map();
    const tint = (color) => {
        let value = tints.get(color);
        if (!value) {
            value = keywordInkAndDim(color, palette).ink;
            tints.set(color, value);
        }
        return value;
    };
    for (const item of layout.items) {
        const p0 = projectLocal(item.lx, item.ly, pose, width, height);
        const px = projectLocal(item.lx + 1, item.ly, pose, width, height);
        const py = projectLocal(item.lx, item.ly + 1, pose, width, height);
        const a = px.x - p0.x;
        const b = py.x - p0.x;
        const c = px.y - p0.y;
        const d = py.y - p0.y;
        g.setTransform(dpr * a, dpr * c, dpr * b, dpr * d, dpr * p0.x, dpr * p0.y);
        const keyword = item.glyph.color ? tint(item.glyph.color) : null;
        g.fillStyle = keyword ? withAlpha(keyword, baseAlpha) : dim;
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        g.fillText(item.glyph.ch, 0, 0);
        const progress = glyphFillProgress(item.glyph, time);
        if (progress <= 0) continue;
        g.save();
        if (progress < 0.999) {
            g.beginPath();
            if (layout.vertical) {
                const top = -layout.size * 0.62;
                g.rect(-item.w * 0.62, top, item.w * 1.24, layout.size * 1.24 * progress);
            } else {
                const left = -item.w * 0.54;
                g.rect(left, -layout.size * 0.66, item.w * 1.08 * progress, layout.size * 1.32);
            }
            g.clip();
        }
        g.fillStyle = keyword ? withAlpha(keyword, brightAlpha) : bright;
        g.shadowColor = keyword ? withAlpha(keyword, (palette.dark ? 0.36 : 0.15) * opacity) : rgba(palette.ink, (palette.dark ? 0.36 : 0.15) * opacity);
        g.shadowBlur = layout.size * (palette.dark ? 0.13 : 0.060);
        g.shadowOffsetY = layout.size * (palette.dark ? 0.018 : 0.010);
        g.fillText(item.glyph.ch, 0, 0);
        g.restore();
    }
    g.restore();
};

const drawLineWithLifecycle = (g, state, palette, env, index, isActive, folium) => {
    const { ctx, width, height, time, dpr, staticMode } = env;
    const line = ctx.lines[index];
    if (!line) return;
    const layout = layoutLine(g, state, palette, line, width, height, folium, ctx);
    if (!layout) return;
    let life = lifecycle(line, index, ctx.lines, time, width, height);
    if (staticMode) life = { enter: 1, u: 0, direction: index % 2 === 0 ? -1 : 1, active: true };
    if (!isActive && (life.u >= 0.999 || life.enter <= 0)) return;
    if (life.u >= 0.999) return;
    const pose = activePose(time, index, width, height, state.audio.pulse, state.motion);
    if (life.u > 0) {
        const e = easeInQuad(life.u);
        pose.tx += life.direction * width * 0.44 * e;
        pose.ty -= height * 0.34 * e;
        pose.tz += height * 0.10 * life.u;
        pose.yaw += life.direction * 0.62 * e;
        pose.roll += life.direction * 0.34 * e;
        pose.pitch += life.direction * 0.08 * e;
    }
    if (life.enter < 0.999) {
        pose.tz -= height * 0.22 * (1 - easeOutCubic(life.enter));
        pose.ty += height * 0.035 * (1 - easeOutCubic(life.enter));
    }
    const opacity = life.enter * (1 - smoothstep(0.35, 1, life.u));
    paintLine(g, state, palette, layout, pose, time, opacity, width, height, dpr);
};

export const createHallRenderer = (folium, options = {}) => {
    const seed = hashString(options.seed ?? 'superdeep-hall');
    const dustRng = mulberry32(seed ^ 0xa551);
    const dust = Array.from({ length: 72 }, () => ({
        x: dustRng(), y: dustRng() * 0.88 + 0.02, size: dustRng.range(0.55, 1.65),
        phase: dustRng() * TAU, speed: dustRng.range(0.35, 1.15), alpha: dustRng.range(0.25, 0.95),
    }));
    const state = { audio: new LiveAudio('hall'), measures: new Map(), dust, motion: 1 };
    return (g, env) => {
        const { ctx, width, height, dpr, time, timestamp, staticMode, showText } = env;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        const palette = getPalette(folium, ctx);
        g.fillStyle = rgba(palette.paper, 1);
        g.fillRect(0, 0, width, height);
        state.audio.update(ctx, timestamp, time, staticMode);
        const theme = ctx.getTheme();
        const animation = theme.animationIntensity === 'calm' ? 0.58 : theme.animationIntensity === 'chaotic' ? 1.25 : 1;
        state.motion = clamp(Number(ctx.getSettings?.().motion ?? 1), 0.35, 1.6) * animation * (options.motion ?? 1);
        const wide = width / height >= 1.18;
        const columnCount = wide ? 27 : 32;
        const energies = state.audio.energies(ctx, time, columnCount);
        drawDust(g, state, width, height, palette, time, state.audio.pulse);
        if (wide) drawDotFloor(g, width, height, palette, energies, state.audio.pulse);
        else drawBarFloor(g, width, height, palette, energies, time, state.audio.pulse);
        if (showText) {
            const index = resolveLineIndex(ctx, time);
            const allowed = options.allowed;
            if (index >= 0 && (!allowed || allowed[index])) {
                const previous = index - 1;
                if (!staticMode && previous >= 0 && (!allowed || allowed[previous])) {
                    drawLineWithLifecycle(g, state, palette, env, previous, false, folium);
                }
                drawLineWithLifecycle(g, state, palette, env, index, true, folium);
            }
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
};

export const mountHall = (folium, container, ctx) => mountCanvas(container, ctx, createHallRenderer(folium));

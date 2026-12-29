// 平面：一张会逐字填色的编辑设计海报，配旧句残影、裁切角标和方块均衡器。

import {
    clamp, lerp, smoothstep, hashString, hashInts, mulberry32, rgba, truncateGraphemes, withAlpha,
} from './util.mjs';
import { getPalette, fontString } from './palette.mjs';
import {
    buildGlyphTimeline, glyphFillProgress, isSpaceGlyph, splitCaptionRows, graphemes, resolveLineIndex,
} from './lyrics.mjs';
import { mountCanvas } from './lifecycle.mjs';
import { LiveAudio } from './audio.mjs';
import {
    applyKeywordColors, keywordInkAndDim, keywordSlabColor, wordColorRanges,
} from './keywords.mjs';

const PAGE_W = 720;
const PAGE_H = 770;

export const posterGeometry = (width, height) => {
    const k = Math.min((width * 0.88) / PAGE_W, (height * 0.90) / PAGE_H);
    const pageW = PAGE_W * k;
    const pageH = PAGE_H * k;
    return { k, pageW, pageH, ox: (width - pageW) * 0.5, oy: height * 0.485 - pageH * 0.5 };
};

const measure = (g, state, font, text) => {
    const key = `${font}|${text}`;
    let value = state.measures.get(key);
    if (value === undefined) {
        g.font = font;
        value = g.measureText(text).width;
        state.measures.set(key, value);
    }
    return value;
};

const fitFontSize = (g, state, palette, text, desired, maxWidth, weight) => {
    let size = desired;
    let width = measure(g, state, fontString(palette, size, weight), text);
    if (width > maxWidth) {
        size *= maxWidth / width;
        width = maxWidth;
    }
    return { size: Math.max(8, size), width };
};

const drawCorner = (g, x, y, dx, dy, length) => {
    g.beginPath();
    g.moveTo(x + dx * length, y);
    g.lineTo(x, y);
    g.lineTo(x, y + dy * length);
    g.stroke();
};

/**
 * The ink slab is an ink-coloured band carrying the current lyric in paper colour. Smart Cuts keeps
 * it underneath the first poster caption after a cut; it is also the shape its wipe contracts into.
 */
export const tickerMetrics = (env, line, palette) => {
    const { width, height } = env;
    const geometry = posterGeometry(width, height);
    const { k, oy } = geometry;
    const glyphs = line ? buildGlyphTimeline(line) : [];
    const rows = line ? splitCaptionRows(glyphs) : [];
    const baseline = rows.length >= 2 ? 568 : 368;
    const virtualCenter = baseline + 133;
    return {
        k,
        centerY: oy + virtualCenter * k,
        height: Math.max(38, 136 * k),
        size: Math.max(15, 50 * k * clamp(palette.fontScale, 0.82, 1.24)),
        weight: Math.max(580, Number(palette.weight) || 620),
        rows: rows.length,
    };
};

export const drawPosterTicker = (g, env, folium, line, time, visibility = 1) => {
    if (!line || visibility <= 0.001) return;
    const { width, height, dpr } = env;
    const palette = getPalette(folium, env.ctx);
    const metrics = tickerMetrics(env, line, palette);
    const { centerY, height: bandHeight, size, weight } = metrics;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save();
    g.globalAlpha = clamp(visibility);
    g.fillStyle = rgba(palette.slab, 1);
    g.fillRect(0, centerY - bandHeight * 0.5, width, bandHeight);
    const glyphs = buildGlyphTimeline(line);
    applyKeywordColors(folium, env.ctx, line, glyphs);
    if (glyphs.length === 0) {
        g.restore();
        return;
    }
    const font = fontString(palette, size, weight);
    g.font = font;
    const widths = glyphs.map((glyph) => g.measureText(glyph.ch).width);
    let total = widths.reduce((sum, value) => sum + value, 0);
    let fitted = size;
    if (total > width * 0.86) {
        fitted *= (width * 0.86) / total;
        g.font = fontString(palette, fitted, weight);
        for (let i = 0; i < widths.length; i += 1) widths[i] = g.measureText(glyphs[i].ch).width;
        total = widths.reduce((sum, value) => sum + value, 0);
    }
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(1, fitted * 0.033);
    let x = (width - total) * 0.5;
    for (let i = 0; i < glyphs.length; i += 1) {
        const glyph = glyphs[i];
        if (!isSpaceGlyph(glyph.ch)) {
            g.strokeStyle = rgba(palette.onSlab, 0.58);
            g.strokeText(glyph.ch, x, centerY + fitted * 0.025);
            const progress = glyphFillProgress(glyph, time);
            if (progress > 0) {
                g.save();
                g.beginPath();
                g.rect(x - 1, centerY - fitted * 0.75, (widths[i] + 1.5) * progress, fitted * 1.5);
                g.clip();
                g.fillStyle = glyph.color ? withAlpha(keywordSlabColor(glyph.color, palette), 0.97) : rgba(palette.onSlab, 0.95);
                g.fillText(glyph.ch, x, centerY + fitted * 0.025);
                g.restore();
            }
        }
        x += widths[i];
    }
    g.restore();
};

const drawProgressGlyph = (g, glyph, x, baseline, width, fontSize, time, palette) => {
    const progress = glyphFillProgress(glyph, time);
    const keyword = glyph.color ? keywordInkAndDim(glyph.color, palette) : null;
    g.strokeStyle = keyword ? keyword.dim : rgba(palette.ink, palette.dark ? 0.63 : 0.61);
    g.lineWidth = Math.max(1.2, fontSize * 0.026);
    g.strokeText(glyph.ch, x, baseline);
    if (progress <= 0) return;
    g.save();
    if (progress < 0.999) {
        g.beginPath();
        g.rect(x - 1, baseline - fontSize * 0.92, (width + 1.5) * progress, fontSize * 1.25);
        g.clip();
    }
    g.fillStyle = keyword ? withAlpha(keyword.ink, palette.dark ? 0.985 : 0.99) : rgba(palette.ink, palette.dark ? 0.955 : 0.975);
    g.fillText(glyph.ch, x, baseline);
    g.restore();
};

const drawHeadlineRow = (g, state, palette, row, size, startX, baseline, time, weight) => {
    if (!row || row.length === 0) return { width: 0, endProgress: 0 };
    const font = fontString(palette, size, weight);
    const widths = row.map((glyph) => measure(g, state, font, glyph.ch));
    const tracking = size * 0.012;
    const total = widths.reduce((sum, value) => sum + value, 0) + tracking * Math.max(0, row.length - 1);
    g.save();
    g.font = font;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    let x = startX;
    for (let i = 0; i < row.length; i += 1) {
        if (!isSpaceGlyph(row[i].ch)) drawProgressGlyph(g, row[i], x, baseline, widths[i], size, time, palette);
        x += widths[i] + tracking;
    }
    g.restore();
    return { width: total, endProgress: 0 };
};

const drawEqualizer = (g, state, palette, values, time, pulse) => {
    const cols = values.length;
    const rows = 6;
    const x0 = 104;
    const x1 = 622;
    const yBottom = 722;
    const gapX = (x1 - x0 - 14) / (cols - 1);
    const gapY = 21.2;
    for (let j = 0; j < cols; j += 1) {
        const x = x0 + j * gapX;
        const v = values[j];
        for (let b = 0; b < rows; b += 1) {
            const y = yBottom - b * gapY;
            const lit = clamp((v * (rows + 0.46) - b) / 1.18);
            const strength = 1 - b / (rows - 1);
            const unlit = palette.dark ? 0.068 : 0.048;
            const litAlpha = (0.095 + strength * 0.30 + pulse * 0.025) * lit;
            const alpha = (unlit + litAlpha) * (palette.dark ? 1 : 0.95);
            const side = 13.6;
            g.fillStyle = rgba(palette.ink, alpha);
            g.fillRect(x - side * 0.5, y - side * 0.5, side, side);
        }
    }
};

export const createPosterRenderer = (folium) => {
    const seed = hashString('superdeep-poster');
    const state = { audio: new LiveAudio('poster'), measures: new Map(), seed };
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
        const pulse = state.audio.pulse;
        const geom = posterGeometry(width, height);
        const { k, ox, oy } = geom;
        const energies = state.audio.energies(ctx, time, 22);
        const index = resolveLineIndex(ctx, time);
        const line = index >= 0 ? ctx.lines[index] : null;
        const theme = ctx.getTheme();
        const weight = Math.max(580, Number(palette.weight) || 620);
        const headlineWeight = Math.max(600, weight);
        g.save();
        g.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);

        // Paper-card furniture: crop marks, left guide rail and a thin header rule.
        g.lineCap = 'square';
        g.lineJoin = 'miter';
        g.strokeStyle = rgba(palette.ink, palette.dark ? 0.56 : 0.58);
        g.lineWidth = Math.max(1, 1.18 / k);
        const bracketLength = 35;
        drawCorner(g, 24, 30, 1, 1, bracketLength);
        drawCorner(g, 696, 30, -1, 1, bracketLength);
        drawCorner(g, 24, 740, 1, -1, bracketLength);
        drawCorner(g, 696, 740, -1, -1, bracketLength);
        g.strokeStyle = rgba(palette.ink, palette.dark ? 0.28 : 0.29);
        g.lineWidth = Math.max(0.8, 0.9 / k);
        g.beginPath();
        g.moveTo(52, 78);
        g.lineTo(52, 726);
        g.stroke();
        g.beginPath();
        g.moveTo(52, 726);
        g.lineTo(68, 726);
        g.stroke();

        // Four little page ticks and a hairline: the active quarter is filled.
        const activeQuarter = index < 0 ? 0 : ((index % 4) + 4) % 4;
        for (let q = 0; q < 4; q += 1) {
            const x = 21 + q * 13;
            if (q === activeQuarter) {
                g.fillStyle = rgba(palette.ink, 0.91);
                g.fillRect(x, 6, 7.4, 7.4);
            } else {
                g.strokeStyle = rgba(palette.ink, 0.43);
                g.lineWidth = Math.max(0.75, 0.95 / k);
                g.strokeRect(x + 0.5, 6.5, 6.4, 6.4);
            }
        }
        g.strokeStyle = rgba(palette.ink, 0.37);
        g.lineWidth = Math.max(0.75, 0.9 / k);
        g.beginPath();
        g.moveTo(88, 10);
        g.lineTo(clamp(243 + ((index < 0 ? 0 : index) % 5) * 18, 242, 382), 10);
        g.stroke();

        if (showText) {
            // Small running head: song title.
            const title = truncateGraphemes(ctx.song?.title ?? '', 24);
            if (title) {
                const header = fitFontSize(g, state, palette, title, 15.4 * palette.fontScale, 430, weight);
                g.font = fontString(palette, header.size, weight);
                g.fillStyle = rgba(palette.ink, palette.dark ? 0.58 : 0.34);
                g.textAlign = 'left';
                g.textBaseline = 'middle';
                g.fillText(title, 71, 54);
            }

            // Yesterday's lines stay as editorial ghosts above the new headline.
            const ghostLines = [];
            for (let i = index - 1; i >= 0 && ghostLines.length < 3; i -= 1) {
                const text = (ctx.lines[i]?.fullText ?? '').trim();
                if (text) ghostLines.push({ index: i, text });
            }
            ghostLines.reverse();
            ghostLines.forEach((ghost, order) => {
                const fromNewest = ghostLines.length - 1 - order;
                const size = 31.5 * clamp(palette.fontScale, 0.82, 1.2);
                const fitted = fitFontSize(g, state, palette, ghost.text, size, 548, weight);
                const ghostFont = fontString(palette, fitted.size, weight);
                g.font = ghostFont;
                const baseAlpha = palette.dark ? 0.36 : 0.28;
                const ghostAlpha = baseAlpha * Math.pow(0.82, fromNewest);
                g.textAlign = 'left';
                g.textBaseline = 'middle';
                const ranges = wordColorRanges(folium, ctx.lines[ghost.index], theme.wordColors);
                if (ranges.length === 0) {
                    g.fillStyle = rgba(palette.ink, ghostAlpha);
                    g.fillText(ghost.text, 98, 105 + order * 38);
                } else {
                    // Ghosts colour their keyword spans too, at the same quiet poster opacity.
                    let at = 0;
                    let x = 98;
                    for (const range of ranges) {
                        const start = clamp(range.startOffset, 0, ghost.text.length);
                        const end = clamp(range.endOffset, start, ghost.text.length);
                        if (start > at) {
                            const part = ghost.text.slice(at, start);
                            g.fillStyle = rgba(palette.ink, ghostAlpha);
                            g.fillText(part, x, 105 + order * 38);
                            x += measure(g, state, ghostFont, part);
                        }
                        if (end > start) {
                            const part = ghost.text.slice(start, end);
                            const color = keywordInkAndDim(range.color, palette).ink;
                            g.fillStyle = withAlpha(color, Math.min(0.86, ghostAlpha * 1.62));
                            g.fillText(part, x, 105 + order * 38);
                            x += measure(g, state, ghostFont, part);
                        }
                        at = Math.max(at, end);
                    }
                    if (at < ghost.text.length) {
                        g.fillStyle = rgba(palette.ink, ghostAlpha);
                        g.fillText(ghost.text.slice(at), x, 105 + order * 38);
                    }
                }
            });

            if (line) {
                const glyphs = buildGlyphTimeline(line);
                applyKeywordColors(folium, ctx, line, glyphs);
                const rows = splitCaptionRows(glyphs);
                const rowTexts = rows.map((row) => row.map((glyph) => glyph.ch).join(''));
                let headlineSize = 83 * clamp(palette.fontScale, 0.78, 1.32);
                for (const text of rowTexts) {
                    const f = fitFontSize(g, state, palette, text, headlineSize, 592, headlineWeight);
                    headlineSize = Math.min(headlineSize, f.size);
                }
                headlineSize = Math.max(25, headlineSize);
                const baseline1 = rows.length > 1 ? 368 : 399;
                // Row one, flush left.
                const font1 = fontString(palette, headlineSize, headlineWeight);
                const width1 = measure(g, state, font1, rowTexts[0] ?? '') + headlineSize * 0.012 * Math.max(0, (rows[0]?.length ?? 1) - 1);
                const start1 = rows.length > 1 ? 96 : (PAGE_W - width1) * 0.5;
                const drawn1 = drawHeadlineRow(g, state, palette, rows[0], headlineSize, start1, baseline1, time, headlineWeight);
                if (rows.length > 1) {
                    const baseline2 = 568;
                    const font2 = fontString(palette, headlineSize, headlineWeight);
                    const width2 = measure(g, state, font2, rowTexts[1] ?? '') + headlineSize * 0.012 * Math.max(0, (rows[1]?.length ?? 1) - 1);
                    const start2 = 686 - width2;
                    // The diagonal rule sits in the breathing room between the two phrase rows.
                    const sx = clamp(start1 + drawn1.width - headlineSize * 0.48, 270, 470);
                    const sy = baseline1 + headlineSize * 1.08;
                    g.strokeStyle = rgba(palette.ink, palette.dark ? 0.83 : 0.84);
                    g.lineWidth = Math.max(1.15, headlineSize * 0.018);
                    g.lineCap = 'round';
                    g.beginPath();
                    g.moveTo(sx, sy);
                    g.lineTo(sx + headlineSize * 1.2, sy - headlineSize * 1.03);
                    g.stroke();
                    drawHeadlineRow(g, state, palette, rows[1], headlineSize, start2, baseline2, time, headlineWeight);
                    const underlineY = baseline2 + headlineSize * 0.265;
                    g.lineCap = 'butt';
                    g.strokeStyle = rgba(palette.ink, palette.dark ? 0.77 : 0.84);
                    g.lineWidth = Math.max(1.35, headlineSize * 0.025);
                    g.beginPath();
                    g.moveTo(start2, underlineY);
                    g.lineTo(686, underlineY);
                    g.stroke();
                    const duration = Math.max(0.1, (line.endTime ?? 0) - (line.startTime ?? 0));
                    const overall = clamp((time - (line.startTime ?? 0)) / duration);
                    g.strokeStyle = rgba(palette.ink, palette.dark ? 0.96 : 0.97);
                    g.lineWidth = Math.max(1.8, headlineSize * 0.047);
                    g.beginPath();
                    g.moveTo(start2, underlineY + 0.4);
                    g.lineTo(lerp(start2, 686, overall), underlineY + 0.4);
                    g.stroke();
                } else {
                    // A short word still gets a quiet underline; it grows with the sung fraction.
                    const duration = Math.max(0.1, (line.endTime ?? 0) - (line.startTime ?? 0));
                    const overall = clamp((time - (line.startTime ?? 0)) / duration);
                    const uy = baseline1 + headlineSize * 0.32;
                    g.lineCap = 'butt';
                    g.strokeStyle = rgba(palette.ink, palette.dark ? 0.80 : 0.85);
                    g.lineWidth = Math.max(1.4, headlineSize * 0.027);
                    g.beginPath();
                    g.moveTo(start1, uy);
                    g.lineTo(lerp(start1, start1 + drawn1.width, overall), uy);
                    g.stroke();
                }
            }
        }

        drawEqualizer(g, state, palette, energies, time, pulse);
        g.restore();
    };
};

export const mountPoster = (folium, container, ctx) => mountCanvas(container, ctx, createPosterRenderer(folium));

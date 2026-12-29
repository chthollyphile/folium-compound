// Official-cinema backgrounds + Folia's real timed lyrics.
// The WebGL stage runs the real player.huberhayu.com film with only its baked wordmark glyph commands hidden.
// A transparent Canvas 2D layer draws the current Folia lyric in the same typographic places and colours.

import { mountOfficial, officialShowTime } from './mount.mjs';
import { mountCanvas } from '../lifecycle.mjs';
import { getPalette, fontString } from '../palette.mjs';
import {
    clamp, lerp, smoothstep, rgba, withAlpha,
} from '../util.mjs';
import {
    buildGlyphTimeline, glyphFillProgress, isSpaceGlyph, resolveLineIndex, splitCaptionRows,
} from '../lyrics.mjs';
import { applyKeywordColors, keywordInkAndDim, keywordSlabColor } from '../keywords.mjs';
import { drawCityOverlay } from '../city.mjs';
import { prepareGenericLyrics } from './generic-lyrics.mjs';

export const OFFICIAL_FILMS = {
    city: { segments: [{ start: 9.0, end: 31.6 }, { start: 96.0, end: 103.5 }] },
    poster: { segments: [{ start: 33.0, end: 51.8 }, { start: 104.0, end: 121.0 }] },
    hall: { segments: [{ start: 122.0, end: 142.3 }] },
    smart: { segments: [{ start: 0.55, end: 144.0 }] },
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

const timedLine = (folium, ctx, line) => {
    const glyphs = buildGlyphTimeline(line);
    applyKeywordColors(folium, ctx, line, glyphs);
    return glyphs;
};

/** Bright text suspended over the official dot field / bars, matching the site's big centred wordmark. */
const drawSweepOverlay = (g, state, folium, ctx, palette, line, time, width, height, options = {}) => {
    const glyphs = timedLine(folium, ctx, line);
    if (glyphs.length === 0) return;
    const weight = Math.max(600, Number(palette.weight) || 650);
    const vertical = options.sizeRatio ?? 0.155;
    let size = Math.min(height * vertical, width * 0.16) * clamp(palette.fontScale, 0.8, 1.32);
    const layout = (fontSize) => {
        const font = fontString(palette, fontSize, weight);
        const widths = glyphs.map((glyph) => measure(g, state, font, glyph.ch));
        return { font, widths, total: widths.reduce((sum, value) => sum + value, 0) };
    };
    let metrics = layout(size);
    const maxWidth = width * 0.86;
    if (metrics.total > maxWidth) {
        size *= maxWidth / metrics.total;
        metrics = layout(size);
    }
    const dark = options.foreground === 'light' ? true : palette.dark;
    const ink = options.foreground === 'light' ? [246, 246, 246] : palette.ink;
    const normalDim = dark ? 0.30 : 0.24;
    const normalBright = dark ? 0.965 : 0.86;
    const tints = new Map();
    const tint = (color) => {
        let value = tints.get(color);
        if (!value) {
            value = keywordInkAndDim(color, { ...palette, dark, ink, paper: options.foreground === 'light' ? [0, 0, 0] : palette.paper }).ink;
            tints.set(color, value);
        }
        return value;
    };
    const centerY = height * (options.centerRatio ?? 0.475);
    let x = (width - metrics.total) * 0.5;
    g.save();
    g.font = metrics.font;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    for (let i = 0; i < glyphs.length; i += 1) {
        const glyph = glyphs[i];
        const advance = metrics.widths[i];
        if (!isSpaceGlyph(glyph.ch)) {
            const keyword = glyph.color ? tint(glyph.color) : null;
            g.shadowBlur = 0;
            g.shadowColor = 'transparent';
            g.fillStyle = keyword ? withAlpha(keyword, normalDim) : rgba(ink, normalDim);
            g.fillText(glyph.ch, x, centerY);
            const progress = glyphFillProgress(glyph, time);
            if (progress > 0) {
                g.save();
                if (progress < 0.999) {
                    g.beginPath();
                    g.rect(x - 1, centerY - size * 0.70, (advance + 2) * progress, size * 1.4);
                    g.clip();
                }
                g.fillStyle = keyword ? withAlpha(keyword, normalBright) : rgba(ink, normalBright);
                g.shadowColor = keyword ? withAlpha(keyword, dark ? 0.28 : 0.17) : rgba(ink, dark ? 0.32 : 0.18);
                g.shadowBlur = size * (dark ? 0.12 : 0.065);
                g.shadowOffsetY = size * (dark ? 0.012 : 0.025);
                g.fillText(glyph.ch, x, centerY);
                g.restore();
            }
        }
        x += advance;
    }
    g.restore();
};

const drawPosterRow = (g, state, palette, glyphs, size, baseline, align, time) => {
    if (!glyphs || glyphs.length === 0) return 0;
    const weight = Math.max(600, Number(palette.weight) || 650);
    const font = fontString(palette, size, weight);
    const widths = glyphs.map((glyph) => measure(g, state, font, glyph.ch));
    const total = widths.reduce((sum, value) => sum + value, 0);
    let x = align === 'center' ? (g.canvas ? 0 : 0) : 0;
    return { font, widths, total, weight };
};

const paintPosterRow = (g, state, palette, glyphs, size, baseline, startX, time, mode = 'main') => {
    const weight = Math.max(600, Number(palette.weight) || 650);
    const font = fontString(palette, size, weight);
    const widths = glyphs.map((glyph) => measure(g, state, font, glyph.ch));
    g.save();
    g.font = font;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    const tints = new Map();
    const tint = (color) => {
        let value = tints.get(color);
        if (!value) {
            value = mode === 'ticker' ? keywordSlabColor(color, palette) : keywordInkAndDim(color, palette).ink;
            tints.set(color, value);
        }
        return value;
    };
    let x = startX;
    for (let i = 0; i < glyphs.length; i += 1) {
        const glyph = glyphs[i];
        if (!isSpaceGlyph(glyph.ch)) {
            const keyword = glyph.color ? tint(glyph.color) : null;
            if (mode === 'ticker') {
                g.lineWidth = Math.max(1.1, size * 0.027);
                g.strokeStyle = keyword ? withAlpha(keyword, 0.72) : rgba(palette.onSlab, 0.58);
                g.strokeText(glyph.ch, x, baseline);
                const progress = glyphFillProgress(glyph, time);
                if (progress > 0) {
                    g.save();
                    if (progress < 0.999) {
                        g.beginPath();
                        g.rect(x - 1, baseline - size * 0.8, (widths[i] + 1.5) * progress, size * 1.2);
                        g.clip();
                    }
                    g.fillStyle = keyword ? withAlpha(keyword, 0.975) : rgba(palette.onSlab, 0.955);
                    g.fillText(glyph.ch, x, baseline);
                    g.restore();
                }
            } else {
                const outline = keyword ? withAlpha(keyword, palette.dark ? 0.60 : 0.46) : rgba(palette.ink, palette.dark ? 0.60 : 0.46);
                g.lineWidth = Math.max(1.35, size * 0.021);
                g.strokeStyle = outline;
                g.strokeText(glyph.ch, x, baseline);
                const progress = glyphFillProgress(glyph, time);
                if (progress > 0) {
                    g.save();
                    if (progress < 0.999) {
                        g.beginPath();
                        g.rect(x - 1, baseline - size * 0.91, (widths[i] + 1.5) * progress, size * 1.24);
                        g.clip();
                    }
                    g.fillStyle = keyword ? withAlpha(keyword, palette.dark ? 0.975 : 0.975) : rgba(palette.ink, palette.dark ? 0.96 : 0.975);
                    g.fillText(glyph.ch, x, baseline);
                    g.restore();
                }
            }
        }
        x += widths[i];
    }
    g.restore();
};

/** Editorial poster act: the same big karaoke headline and inverted ticker the official page uses. */
const drawPosterOverlay = (g, state, folium, ctx, palette, line, index, time, width, height) => {
    const glyphs = timedLine(folium, ctx, line);
    if (glyphs.length === 0) return;
    const weight = Math.max(600, Number(palette.weight) || 650);
    const bandTop = height * 0.562;
    const bandBottom = height * 0.720;
    const rows = splitCaptionRows(glyphs);
    const small = Math.max(17, width * 0.0182);
    // Tiny editorial furniture: song name at left, previous lines in the right rail.
    const title = String(ctx.song?.title ?? '').trim();
    if (title) {
        const titleFont = fontString(palette, small, weight);
        g.save();
        g.font = titleFont;
        g.fillStyle = rgba(palette.ink, palette.dark ? 0.55 : 0.31);
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(title, width * 0.055, height * 0.235);
        g.restore();
    }
    const ghosts = [];
    for (let i = index - 1; i >= 0 && ghosts.length < 2; i -= 1) {
        const text = String(ctx.lines[i]?.fullText ?? '').trim();
        if (text) ghosts.push(text);
    }
    ghosts.reverse();
    g.save();
    g.font = fontString(palette, small, weight);
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    ghosts.forEach((text, order) => {
        g.fillStyle = rgba(palette.ink, (palette.dark ? 0.58 : 0.44) - (ghosts.length - 1 - order) * 0.13);
        g.fillText(text, width * 0.947, height * (0.253 + order * 0.047), width * 0.30);
    });
    g.restore();

    const maxWidth = width * 0.80;
    const fitRows = (candidate) => {
        let result = candidate;
        for (const row of rows) {
            const font = fontString(palette, result, weight);
            const rowWidth = row.reduce((sum, glyph) => sum + measure(g, state, font, glyph.ch), 0);
            if (rowWidth > maxWidth) result = Math.min(result, result * maxWidth / rowWidth);
        }
        return result;
    };
    let size;
    if (rows.length > 1) {
        size = fitRows(Math.min(height * 0.195, (bandTop - height * 0.175) / 2.08));
        const gap = size * 1.04;
        const bottomBaseline = bandTop - size * 0.20;
        const topBaseline = bottomBaseline - gap;
        rows.forEach((row, rowIndex) => {
            const font = fontString(palette, size, weight);
            const rowWidth = row.reduce((sum, glyph) => sum + measure(g, state, font, glyph.ch), 0);
            paintPosterRow(g, state, palette, row, size, rowIndex === 0 ? topBaseline : bottomBaseline, (width - rowWidth) * 0.5, time, 'main');
        });
    } else {
        size = fitRows(height * 0.215);
        const font = fontString(palette, size, weight);
        const rowWidth = rows[0].reduce((sum, glyph) => sum + measure(g, state, font, glyph.ch), 0);
        paintPosterRow(g, state, palette, rows[0], size, bandTop - size * 0.18, (width - rowWidth) * 0.5, time, 'main');
    }

    // Inverted ticker strip. It is drawn here too so the lyrics stay present in every poster shot of the film.
    g.fillStyle = rgba(palette.slab, 1);
    g.fillRect(0, bandTop, width, bandBottom - bandTop);
    let tickerSize = Math.min(height * 0.145, width * 0.16) * clamp(palette.fontScale, 0.82, 1.25);
    let tickerFont = fontString(palette, tickerSize, weight);
    let tickerWidths = glyphs.map((glyph) => measure(g, state, tickerFont, glyph.ch));
    let tickerTotal = tickerWidths.reduce((sum, value) => sum + value, 0);
    if (tickerTotal > width * 0.84) {
        tickerSize *= (width * 0.84) / tickerTotal;
        tickerFont = fontString(palette, tickerSize, weight);
        tickerWidths = glyphs.map((glyph) => measure(g, state, tickerFont, glyph.ch));
        tickerTotal = tickerWidths.reduce((sum, value) => sum + value, 0);
    }
    const tickerBaseline = (bandTop + bandBottom) * 0.5 + tickerSize * 0.335;
    paintPosterRow(g, state, palette, glyphs, tickerSize, tickerBaseline, (width - tickerTotal) * 0.5, time, 'ticker');
};

const smartActAt = (absolute) => {
    if (absolute < 0.55) return 'city';
    if (absolute < 7.85) return 'city';
    if (absolute < 9.0) return 'none';
    if (absolute < 31.65) return 'city';
    if (absolute < 33.0) return 'none';
    if (absolute < 51.85) return 'poster';
    if (absolute < 95.0) return 'train';
    if (absolute < 103.6) return 'city';
    if (absolute < 104.0) return 'none';
    if (absolute < 120.95) return 'poster';
    if (absolute < 122.0) return 'none';
    if (absolute < 142.15) return 'hall';
    return 'hall-white';
};

export const createOfficialDynamicRenderer = (folium, kind) => {
    const state = { measures: new Map() };
    return (g, env) => {
        const { width, height, dpr, ctx, time, showText } = env;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        g.clearRect(0, 0, width, height);
        if (!showText) return;
        const palette = getPalette(folium, ctx);
        const index = resolveLineIndex(ctx, time);
        if (index < 0 || !ctx.lines[index]) return;
        const line = ctx.lines[index];
        let style = kind;
        if (kind === 'smart') style = smartActAt(officialShowTime(time, OFFICIAL_FILMS.smart));
        if (style === 'none') return;
        if (style === 'city') {
            drawCityOverlay(g, width, height, palette, line, time, true, state, folium, ctx);
        } else if (style === 'poster') {
            drawPosterOverlay(g, state, folium, ctx, palette, line, index, time, width, height);
        } else if (style === 'train') {
            drawSweepOverlay(g, state, folium, ctx, palette, line, time, width, height, { sizeRatio: 0.118, centerRatio: 0.458 });
        } else if (style === 'hall-white') {
            drawSweepOverlay(g, state, folium, ctx, palette, line, time, width, height, { sizeRatio: 0.155, centerRatio: 0.475, foreground: 'light' });
        } else {
            drawSweepOverlay(g, state, folium, ctx, palette, line, time, width, height, { sizeRatio: 0.155, centerRatio: 0.475 });
        }
    };
};

/** Project the official glyph vertex buffer into distinct on-screen wordmark rectangles. */
const geometryClusters = (data, width, height) => {
    const values = data?.glyphs;
    if (!Array.isArray(values) || values.length === 0) return [];
    const quads = values.length / 44;
    if (quads < 11 || quads % 11 !== 0) return [];
    const clusters = [];
    for (let start = 0; start + 11 <= quads; start += 11) {
        let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
        for (let quad = start; quad < start + 11; quad += 1) {
            for (let vertex = 0; vertex < 4; vertex += 1) {
                const at = quad * 44 + vertex * 11;
                const w = values[at + 2];
                if (!Number.isFinite(w) || Math.abs(w) < 1e-7) continue;
                const x = (values[at] / w + 1) * width * 0.5;
                const y = (1 - values[at + 1] / w) * height * 0.5;
                if (![x, y].every(Number.isFinite)) continue;
                minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                minY = Math.min(minY, y); maxY = Math.max(maxY, y);
            }
        }
        const cw = maxX - minX; const ch = maxY - minY;
        if (!(cw > 8 && ch > 4) || maxX < 0 || minX > width || maxY < 0 || minY > height) continue;
        // Official text is drawn in fill + stroke (and sometimes knock) copies with identical
        // geometry. Keep one rectangle; distinct smaller poster copies remain separate.
        const duplicate = clusters.some((other) => Math.abs(other.cx - (minX + maxX) * 0.5) < Math.max(8, cw * 0.12)
            && Math.abs(other.cy - (minY + maxY) * 0.5) < Math.max(8, ch * 0.16)
            && Math.abs(other.width - cw) < Math.max(10, cw * 0.24)
            && Math.abs(other.height - ch) < Math.max(8, ch * 0.28));
        if (!duplicate) clusters.push({ minX, minY, maxX, maxY, width: cw, height: ch, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 });
    }
    return clusters.sort((a, b) => a.width * a.height - b.width * b.height);
};

/**
 * Put Folia's live lyrics into the rectangles the official renderer just emitted for its wordmark.
 * This is the key to scene-fixed text: position, scale and disappearance are no longer guessed from
 * time ranges; they follow the official glyph vertex buffer frame by frame (including train rides,
 * poster fly-outs and all cuts in the 144 s film).
 */
const drawGeometryLyrics = (g, state, geometry, folium, ctx, palette, env, kind) => {
    const { time, width, height, showText } = env;
    if (!showText || !geometry?.latest) return false;
    const data = geometry.latest;
    const quads = (data.glyphs?.length ?? 0) / 44;
    if (quads > 0 && quads % 11 !== 0) return false; // intro glyph collage: let the rendered typographic fallback handle it
    const clusters = geometryClusters(data, width, height);
    if (quads === 0) return false;
    if (clusters.length === 0) return true; // the title has intentionally flown off-screen
    const index = resolveLineIndex(ctx, time);
    if (index < 0 || !ctx.lines[index]) return true;
    const glyphs = timedLine(folium, ctx, ctx.lines[index]);
    if (glyphs.length === 0) return true;
    const weight = Math.max(600, Number(palette.weight) || 650);
    const absolute = officialShowTime(time, OFFICIAL_FILMS.smart);
    const act = kind === 'smart' ? smartActAt(absolute) : kind;
    const sweep = act === 'hall' || act === 'hall-white';
    // One official wordmark is often split over several glyph passes: a complete outline, left
    // and right filled halves, or identical fill/stroke copies. Drawing every pass would stack our
    // lyric on itself. For a single headline take its outer bounds; for a poster keep the main
    // headline and the large ticker in the inverted band, dropping tiny running-head copies.
    const substantial = clusters.filter((cluster) => cluster.height >= Math.max(16, height * 0.045));
    const paintClusters = [];
    if (substantial.length > 0) {
        if (act === 'poster') {
            const main = substantial[substantial.length - 1];
            paintClusters.push(main);
            const ticker = substantial.slice(0, -1).filter((cluster) => cluster.cy > height * 0.555 && cluster.cy < height * 0.725 && cluster.width > main.width * 0.32).at(-1);
            if (ticker) paintClusters.unshift(ticker);
        } else {
            paintClusters.push({
                minX: Math.min(...substantial.map((cluster) => cluster.minX)),
                minY: Math.min(...substantial.map((cluster) => cluster.minY)),
                maxX: Math.max(...substantial.map((cluster) => cluster.maxX)),
                maxY: Math.max(...substantial.map((cluster) => cluster.maxY)),
                get width() { return this.maxX - this.minX; },
                get height() { return this.maxY - this.minY; },
                get cx() { return (this.minX + this.maxX) * 0.5; },
                get cy() { return (this.minY + this.maxY) * 0.5; },
            });
        }
    }
    for (const cluster of paintClusters) {
        let size = cluster.height * (sweep ? 1.22 : 1.16);
        const layout = (candidate) => {
            const font = fontString(palette, candidate, weight);
            const widths = glyphs.map((glyph) => measure(g, state, font, glyph.ch));
            return { font, widths, total: widths.reduce((sum, value) => sum + value, 0) };
        };
        let metrics = layout(size);
        const maxWidth = cluster.width * (sweep ? 1.12 : 1.09);
        if (metrics.total > maxWidth) {
            size *= maxWidth / metrics.total;
            metrics = layout(size);
        }
        if (size < 11) continue;
        const slab = act === 'poster' && cluster.cy > height * 0.555 && cluster.cy < height * 0.725;
        const dark = sweep && act === 'hall-white' ? true : palette.dark;
        const ink = slab ? palette.onSlab : (act === 'hall-white' ? [246, 246, 246] : palette.ink);
        let x = cluster.cx - metrics.total * 0.5;
        const centerY = cluster.cy;
        const outlineAlpha = dark ? 0.67 : 0.52;
        const dimAlpha = dark ? 0.30 : 0.235;
        g.save();
        g.font = metrics.font;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        for (let i = 0; i < glyphs.length; i += 1) {
            const glyph = glyphs[i];
            const advance = metrics.widths[i];
            if (!isSpaceGlyph(glyph.ch)) {
                let keyword = null;
                if (glyph.color) {
                    keyword = slab ? keywordSlabColor(glyph.color, palette)
                        : keywordInkAndDim(glyph.color, { ...palette, dark, ink, paper: act === 'hall-white' ? [0, 0, 0] : palette.paper }).ink;
                }
                const progress = glyphFillProgress(glyph, time);
                if (sweep) {
                    g.shadowBlur = 0; g.shadowColor = 'transparent';
                    g.fillStyle = keyword ? withAlpha(keyword, dimAlpha) : rgba(ink, dimAlpha);
                    g.fillText(glyph.ch, x, centerY);
                    if (progress > 0) {
                        g.save();
                        if (progress < 0.999) {
                            g.beginPath(); g.rect(x - 1, centerY - size * 0.72, (advance + 2) * progress, size * 1.44); g.clip();
                        }
                        g.fillStyle = keyword ? withAlpha(keyword, dark ? 0.965 : 0.86) : rgba(ink, dark ? 0.965 : 0.86);
                        g.shadowColor = keyword ? withAlpha(keyword, dark ? 0.28 : 0.17) : rgba(ink, dark ? 0.32 : 0.18);
                        g.shadowBlur = size * (dark ? 0.12 : 0.065);
                        g.shadowOffsetY = size * (dark ? 0.012 : 0.025);
                        g.fillText(glyph.ch, x, centerY);
                        g.restore();
                    }
                } else {
                    g.shadowBlur = 0; g.shadowColor = 'transparent';
                    if (!slab) {
                        // Folia/official "knock": clear the wireframe immediately behind the letter.
                        g.fillStyle = rgba(palette.paper, 0.985);
                        g.fillText(glyph.ch, x, centerY);
                    }
                    g.lineWidth = Math.max(1.1, size * 0.026);
                    g.strokeStyle = keyword ? withAlpha(keyword, slab ? 0.70 : outlineAlpha) : rgba(ink, slab ? 0.58 : outlineAlpha);
                    g.strokeText(glyph.ch, x, centerY);
                    if (progress > 0) {
                        g.save();
                        if (progress < 0.999) {
                            g.beginPath(); g.rect(x - 1, centerY - size * 0.72, (advance + 2) * progress, size * 1.44); g.clip();
                        }
                        g.fillStyle = keyword ? withAlpha(keyword, slab ? 0.975 : 0.975) : rgba(ink, slab ? 0.955 : (dark ? 0.96 : 0.975));
                        g.fillText(glyph.ch, x, centerY);
                        g.restore();
                    }
                }
            }
            x += advance;
        }
        g.restore();
    }
    return true;
};

/**
 * Mount an official film as the moving line-art background, with real Folia lyrics in a transparent
 * overlay. `kind` selects the act window and typographic treatment (city / poster / hall / smart).
 */
export const mountOfficialDynamic = (folium, container, ctx, kind) => {
    const film = OFFICIAL_FILMS[kind];
    if (!film) throw new Error(`unknown official lyric style: ${kind}`);
    const geometry = { latest: null };
    const fallback = createOfficialDynamicRenderer(folium, kind);
    const measures = new Map();
    let overlay = null;
    const disposeBackground = mountOfficial(folium, container, ctx, {
        showGlyphs: false, ...film,
        onGeometryDraw(data) {
            geometry.latest = data;
            if (ctx.staticMode) overlay?.paint?.();
        },
    });
    overlay = mountCanvas(container, ctx, (g, env) => {
        g.setTransform(env.dpr, 0, 0, env.dpr, 0, 0);
        g.globalAlpha = 1;
        g.clearRect(0, 0, env.width, env.height);
        const palette = getPalette(folium, env.ctx);
        const handled = drawGeometryLyrics(g, { measures }, geometry, folium, env.ctx, palette, env, kind);
        if (!handled) fallback(g, env);
    }, { transparent: true });
    return () => {
        overlay();
        disposeBackground();
    };
};

/**
 * Real Folia lyrics through the recovered Rust scene builder and original WebGL glyph/SDF shaders.
 * This opt-in prototype is deliberately separate from the installed Canvas overlay until all four
 * scene kinds and large-song atlas paging are verified.
 */
export const mountNativeGenericLyrics = (folium, container, ctx, kind = 'city') => {
    // Native values: 0 is the full smart-cut sequence (including its subway chapters and exit
    // transition), 1 city, 2 poster, 3 hall. Value 5 is only a slower demo loop, not smart.
    const SCENES = { city: 1, poster: 2, hall: 3, smart: 0 };
    // Use the host theme's actual typeface and measured advances. The first native implementation
    // used an approximate table (CJK=1em); ink fills nearly the whole em box, so adjacent Chinese
    // glyphs read as stuck together. Measure the real font and add modest tracking for separation.
    let theme = {};
    try { theme = ctx.getTheme?.() ?? {}; } catch { theme = {}; }
    // Themes store a style family plus option stacks; fontFamily alone is not always a valid CSS
    // font on desktop (it may be a logical family name). Resolve through Folia's own theme helpers
    // or Canvas silently keeps its 10px fallback and every advance becomes far too narrow → glyphs
    // pile up on top of each other.
    const family = String(
        (typeof folium.theme?.resolveFontStack === 'function' ? folium.theme.resolveFontStack(theme) : '')
        || theme.fontFamilyStack || theme.fontFamily || '"Microsoft YaHei", "Segoe UI", sans-serif',
    );
    const weight = String(
        (typeof folium.theme?.resolveFontWeight === 'function' ? folium.theme.resolveFontWeight(theme, 600) : '')
        || theme.fontWeight || 600,
    );
    const meter = document.createElement('canvas').getContext('2d');
    const requestedFont = `${weight} 80px ${family}`;
    meter.font = requestedFont;
    if (!String(meter.font).includes('80px')) meter.font = '600 80px "Microsoft YaHei", "Segoe UI", sans-serif';
    const TRACKING_EM = 0.10;
    const advance = (ch) => {
        const measured = meter.measureText(ch).width;
        const em = Number.isFinite(measured) && measured > 0 ? measured / 80 : (/^\s+$/u.test(ch) ? 0.30 : 1.0);
        return em + (String(ch).trim() ? TRACKING_EM : 0);
    };
    const hostRanges = Array.isArray(theme.wordColors) && theme.wordColors.length && typeof folium.lyrics?.buildWordColorRanges === 'function'
        ? ctx.lines.map((line) => folium.lyrics.buildWordColorRanges(String(line.fullText ?? ''), theme.wordColors))
        : null;
    const hostSegments = typeof folium.lyrics?.segmentWords === 'function'
        ? ctx.lines.map((line) => folium.lyrics.segmentWords(line))
        : null;
    const spec = prepareGenericLyrics(ctx.lines, ctx.song?.title ?? '', advance, theme.wordColors, hostRanges, hostSegments);
    spec.fontFamily = family;
    spec.fontWeight = weight;
    spec.kind = typeof kind === 'number' ? kind : (SCENES[kind] ?? 1);
    return mountOfficial(folium, container, ctx, { dynamic: true, dynamicSpec: spec, rawClock: true, showGlyphs: true });
};

// 智能转场：把平面海报与空间幕布串成一支 PV，段落之间用一块倾斜的白场（浅色主题为黑场）切开。

import { clamp, lerp, smoothstep, easeOutCubic, easeInCubic, easeInOutCubic, easeInOutSine, rgba } from './util.mjs';
import { getPalette } from './palette.mjs';
import { classifySmartLines, resolveLineIndex } from './lyrics.mjs';
import { createPosterRenderer, drawPosterTicker, tickerMetrics } from './poster.mjs';
import { createHallRenderer } from './hall.mjs';
import { mountCanvas } from './lifecycle.mjs';

const LEAD = 0.95;
const REVEAL = 0.44;
const OUTRO = 0.22;

const coverPolygon = (g, env, palette, p) => {
    const { width: w, height: h } = env;
    if (p <= 0) return;
    g.save();
    g.fillStyle = rgba(palette.slab, 1);
    const anchorY = h * 0.512;
    const anchorX = w * 0.325;
    // An underline first draws leftward under the outgoing caption.
    if (p < 0.31) {
        const u = clamp(p / 0.31);
        const height = lerp(Math.max(1, h * 0.0035), h * 0.038, easeInOutSine(u));
        const right = lerp(w * 0.06, w * 0.475, easeOutCubic(u));
        g.fillRect(0, anchorY - height * 0.5, right, height);
    }

    const q = clamp((p - 0.065) / 0.935);
    if (q > 0) {
        const rightEase = easeOutCubic(clamp(q / 0.86));
        const leftEase = easeInOutCubic(clamp((q - 0.035) / 0.965));
        const topEase = easeInCubic(clamp((q - 0.03) / 0.9));
        const bottomEase = easeOutCubic(clamp((q - 0.035) / 0.9));
        const left = lerp(anchorX, -w * 0.035, leftEase);
        const right = lerp(anchorX, w * 1.035, rightEase);
        const top = lerp(anchorY, -h * 0.045, topEase);
        const bottom = lerp(anchorY, h * 1.045, bottomEase);
        const skew = lerp(0, w * 0.050, easeInOutSine(q));
        g.beginPath();
        g.moveTo(left + skew, top);
        g.lineTo(right, top + skew * 0.32);
        g.lineTo(right, bottom);
        g.lineTo(left - skew * 0.24, bottom);
        g.closePath();
        g.fill();
    }
    g.restore();
};

const drawSlab = (g, dpr, color, top, bottom, x, w, alpha = 1) => {
    if (bottom <= top || alpha <= 0) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save();
    g.globalAlpha = clamp(alpha);
    g.fillStyle = color;
    g.fillRect(x, top, w, bottom - top);
    g.restore();
};

export const createSmartRenderer = (folium) => {
    const renderPoster = createPosterRenderer(folium);
    const renderHallFor = (allowed) => createHallRenderer(folium, { allowed });
    let allowed = null;
    let hallRenderer = renderHallFor(null);
    let preparedLines = null;
    let classes = [];
    let transitions = [];

    const prepare = (env) => {
        if (preparedLines === env.ctx.lines) return;
        preparedLines = env.ctx.lines;
        classes = classifySmartLines(preparedLines, env.ctx.song).map((kind) => Boolean(kind.hall));
        allowed = classes.slice();
        hallRenderer = renderHallFor(allowed);
        transitions = [];
        for (let i = 1; i < preparedLines.length; i += 1) {
            if (classes[i] === classes[i - 1]) continue;
            const boundary = Number(preparedLines[i].startTime);
            if (!Number.isFinite(boundary)) continue;
            transitions.push({ index: i, boundary, toHall: classes[i], fromHall: classes[i - 1] });
        }
    };

    return (g, env) => {
        prepare(env);
        const { ctx, width, height, dpr, time, staticMode, showText } = env;
        const palette = getPalette(folium, ctx);
        const index = resolveLineIndex(ctx, time);
        const styleHall = index >= 0 ? Boolean(classes[index]) : false;

        if (styleHall) hallRenderer(g, env);
        else renderPoster(g, env);
        if (!showText) return;
        if (staticMode) {
            if (styleHall) return;
            // A still after a cut should also communicate the signature ticker.
            const cutIntoThisLine = transitions.find((transition) => !transition.toHall && transition.index === index);
            if (cutIntoThisLine && time >= cutIntoThisLine.boundary + REVEAL) drawPosterTicker(g, env, folium, ctx.lines[index], time, 1);
            return;
        }

        // Cover: the outgoing style is still on screen underneath a growing, skewed ink slab.
        for (const transition of transitions) {
            const p = (time - (transition.boundary - LEAD)) / LEAD;
            if (p > 0 && p < 1) {
                coverPolygon(g, env, palette, clamp(p));
                g.setTransform(dpr, 0, 0, dpr, 0, 0);
                return;
            }
        }

        let reveal = null;
        for (const transition of transitions) {
            if (time >= transition.boundary && time < transition.boundary + REVEAL + (transition.toHall ? OUTRO : 0)) {
                reveal = transition;
                break;
            }
        }
        if (reveal) {
            const r = clamp((time - reveal.boundary) / REVEAL);
            const incomingLine = ctx.lines[reveal.index];
            const color = rgba(palette.slab, 1);
            if (!reveal.toHall) {
                const metrics = tickerMetrics(env, incomingLine, palette);
                const targetTop = metrics.centerY - metrics.height * 0.5;
                const targetBottom = metrics.centerY + metrics.height * 0.5;
                if (r < 1) {
                    const e = easeOutCubic(r);
                    const top = lerp(-height * 0.045, targetTop, e);
                    const bottom = lerp(height * 1.045, targetBottom, e);
                    drawSlab(g, dpr, color, top, bottom, -width * 0.035, width * 1.07);
                }
                if (r >= 0.84) drawPosterTicker(g, env, folium, incomingLine, time, smoothstep(0.84, 1, r));
                if (r >= 1) return;
                return;
            }
            const lineTop = height * 0.512;
            if (r < 1) {
                const e = easeOutCubic(r);
                const top = lerp(-height * 0.045, lineTop - 1.3, e);
                const bottom = lerp(height * 1.045, lineTop + 1.3, e);
                drawSlab(g, dpr, color, top, bottom, -width * 0.035, width * 1.07);
                return;
            }
            const out = clamp((time - reveal.boundary - REVEAL) / OUTRO);
            const alpha = 1 - smoothstep(0, 1, out);
            drawSlab(g, dpr, color, lineTop - lerp(1.3, 0.7, out), lineTop + lerp(1.3, 0.7, out), width * lerp(-0.035, 0.12, easeInOutSine(out)), width * lerp(1.07, 0.76, easeInOutSine(out)), alpha);
            return;
        }

        // The ticker belongs to the first poster caption after a hall → poster cut, for that caption's lifetime.
        if (!styleHall && index >= 0) {
            const cutIntoThisLine = transitions.find((transition) => !transition.toHall && transition.index === index);
            if (cutIntoThisLine && time >= cutIntoThisLine.boundary + REVEAL) {
                drawPosterTicker(g, env, folium, ctx.lines[index], time, 1);
            }
        }
    };
};

export const mountSmart = (folium, container, ctx) => mountCanvas(container, ctx, createSmartRenderer(folium));

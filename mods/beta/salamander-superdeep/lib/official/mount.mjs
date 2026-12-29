// Folia mount for the official player.huberhayu.com SuperDeep stage.
// The WebGL/WASM show is untouched; this file only connects its canvas clock, theme and resize to Folia.

import { createOfficialStage } from './runtime.mjs';

const mod = (value, span) => ((value % span) + span) % span;

const isLightTheme = (theme) => {
    if (typeof theme?.isDaylight === 'boolean') return theme.isDaylight;
    const text = String(theme?.backgroundColor ?? '').trim();
    let match = /^#([0-9a-f]{6})$/i.exec(text);
    if (match) {
        const r = parseInt(match[1].slice(0, 2), 16);
        const g = parseInt(match[1].slice(2, 4), 16);
        const b = parseInt(match[1].slice(4, 6), 16);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55;
    }
    match = /^#([0-9a-f]{3})$/i.exec(text);
    if (match) {
        const r = parseInt(match[1][0] + match[1][0], 16);
        const g = parseInt(match[1][1] + match[1][1], 16);
        const b = parseInt(match[1][2] + match[1][2], 16);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55;
    }
    return false;
};

/**
 * options.start / options.end select a window of the 144 s official film. Playback time is taken
 * from Folia's lyric clock and wrapped inside that window, so pause, seek and static previews hold
 * or move the official frame deterministically. The default is the complete official demo.
 */
const timelineOf = (options = {}) => {
    const supplied = Array.isArray(options.segments)
        ? options.segments.filter((part) => Number.isFinite(part?.start) && Number.isFinite(part?.end) && part.end - part.start >= 0.2)
        : [];
    const segments = supplied.length > 0
        ? supplied
        : [{ start: Number.isFinite(options.start) ? options.start : 0.55, end: Number.isFinite(options.end) ? options.end : 144 }];
    return { segments, total: segments.reduce((sum, part) => sum + (part.end - part.start), 0) };
};

/** Official absolute show time for a Folia lyric-clock reading, across one or several clips. */
export const officialShowTime = (clock, options = {}) => {
    const { segments, total } = timelineOf(options);
    let position = mod(Number(clock) || 0, total);
    for (const part of segments) {
        const length = part.end - part.start;
        if (position < length) return part.start + position;
        position -= length;
    }
    return segments[0].start;
};

export const mountOfficial = (folium, container, ctx, options = {}) => {
    const { segments } = timelineOf(options);
    const start = segments[0].start;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = [
        'position:absolute', 'inset:0', 'width:100%', 'height:100%', 'display:block',
        'pointer-events:none', 'user-select:none', 'background:transparent',
    ].join(';');
    container.appendChild(canvas);

    let disposed = false;
    let engine = null;
    let starting = false;
    let size = null;
    let lastTimestamp = null;
    let lastShowTime = start;
    let lastLight = false;
    let hiddenForText = false;

    const lyricClock = () => {
        try { return Number(ctx.lyricTime.get()) || 0; } catch { return 0; }
    };
    const showTimeAt = () => options.rawClock ? lyricClock() : officialShowTime(lyricClock(), options);

    const paint = (timestamp, force = false) => {
        if (disposed || !engine) return;
        let showText = true;
        try { showText = ctx.getDisplay?.().showText !== false; } catch { showText = true; }
        if (!showText) {
            // The official film has its wordmark baked into its WASM geometry, so it cannot hide only
            // its own glyphs. Follow Folia's "hide lyrics text" state by hiding the whole stage film.
            canvas.style.visibility = 'hidden';
            hiddenForText = true;
            lastTimestamp = null;
            return;
        }
        if (hiddenForText) {
            canvas.style.visibility = 'visible';
            hiddenForText = false;
            lastTimestamp = null;
        }
        let paused = Boolean(ctx.staticMode);
        try { paused = paused || Boolean(ctx.isPaused?.()); } catch { /* paused stays as known */ }
        let light = lastLight;
        try { light = isLightTheme(ctx.getTheme()); } catch { light = lastLight; }
        const now = Number.isFinite(timestamp) ? timestamp : (typeof performance !== 'undefined' ? performance.now() : 0);
        let dt = 0;
        if (!paused && !ctx.staticMode) {
            if (lastTimestamp !== null && !force) dt = Math.max(0, Math.min(0.1, (now - lastTimestamp) / 1000));
            lastTimestamp = now;
        } else {
            lastTimestamp = null;
        }
        lastShowTime = showTimeAt();
        lastLight = light;
        try {
            engine.draw(lastShowTime, light, paused ? 0 : dt, paused);
        } catch (error) {
            // draw() reports a missing native frame only at the exact wrap point; keep the canvas.
            console.warn('[SuperDeep official] frame skipped', error);
        }
    };

    const resizeEngine = () => {
        if (!engine || !size || disposed) return;
        const width = Math.max(1, Number(size.width) || 0);
        const height = Math.max(1, Number(size.height) || 0);
        const dpr = window.devicePixelRatio || 1;
        const density = Math.min(dpr, 2, Math.sqrt(2_200_000 / (width * height)), 2400 / Math.max(width, height));
        const pixelWidth = Math.max(2, Math.round(width * dpr));
        const pixelHeight = Math.max(2, Math.round(height * dpr));
        // Match the official desktop's transparent top navigation safe area (68–98 CSS px).
        const safeTop = Math.min(98, Math.max(68, height * 0.10)) * density;
        try {
            engine.resize(
                Math.max(2, Math.round(width * density)),
                Math.max(2, Math.round(height * density)),
                safeTop,
                pixelWidth,
                pixelHeight,
                Math.min(width, height, 228),
            );
            paint(lastTimestamp ?? (typeof performance !== 'undefined' ? performance.now() : 0), true);
        } catch (error) {
            console.warn('[SuperDeep official] resize failed', error);
        }
    };

    const onResize = (next) => {
        size = { width: Number(next?.width) || 0, height: Number(next?.height) || 0 };
        resizeEngine();
    };

    const onLost = (event) => {
        event.preventDefault();
        if (engine) {
            try { engine.release(); } catch { /* context is already gone */ }
            engine = null;
        }
    };
    const onRestored = () => {
        if (!disposed && !engine && !starting) boot();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    ctx.onResize(onResize);
    ctx.onChange(() => paint(lastTimestamp, true));
    if (!ctx.staticMode) ctx.onFrame((timestamp) => paint(timestamp));

    async function boot() {
        if (disposed || engine || starting) return;
        starting = true;
        try {
            const stage = await createOfficialStage(canvas, (error) => {
                console.warn('[SuperDeep official] optional rain effect failed', error);
            }, { showGlyphs: options.showGlyphs !== false, onGeometryDraw: options.onGeometryDraw, genericStage: options.genericStage === true || options.dynamic === true, dynamic: options.dynamic === true, dynamicSpec: options.dynamicSpec });
            if (disposed) {
                stage.release();
                return;
            }
            engine = stage;
            resizeEngine();
            paint(lastTimestamp ?? (typeof performance !== 'undefined' ? performance.now() : 0), true);
            if (!ctx.staticMode) paint(lastTimestamp);
        } catch (error) {
            console.warn('[SuperDeep official] WebGL2/WASM initialization failed', error);
        } finally {
            starting = false;
        }
    }

    boot();
    return () => {
        disposed = true;
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
        if (engine) {
            try { engine.release(); } catch (error) { console.warn('[SuperDeep official] release failed', error); }
            engine = null;
        }
        canvas.remove();
    };
};

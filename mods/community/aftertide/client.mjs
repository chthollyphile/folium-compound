// 潮落 · 多米诺，Folium 歌词动画入口。
import { makeScore, sample, schedule, clamp } from './score.mjs';
import { cameraFor } from './scene.mjs';
import { createStage } from './gl.mjs';
import { createFlatStage } from './flat.mjs';
import { makeTitles, SERIF } from './type.mjs';
import { makeSleeve, readArt } from './cover.mjs';

import { title, settings } from './i18n.mjs';
import { makeColorizer } from './keywords.mjs';

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'aftertide',
        label: title,
        order: 169,
        hostLayers: { background: false, subtitles: false },
        settings,
        mount: (container, ctx) => mount(container, ctx, folium),
    });
}

function mount(container, ctx, folium) {
    const doc = container.ownerDocument;
    const root = doc.createElement('div');
    root.style.cssText = 'position:absolute;inset:0;isolation:isolate;overflow:hidden;background:#071329;pointer-events:none;';
    function addCanvas() {
        const el = doc.createElement('canvas');
        el.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;';
        el.setAttribute('aria-hidden', 'true');
        root.prepend(el);
        return el;
    }
    let canvas = addCanvas();
    container.appendChild(root);
    const score = makeScore(ctx.lines);
    const colorize = makeColorizer(score, folium.lyrics, doc.createElement('canvas').getContext('2d'));
    const still = score.lines.find(row => row.index === ctx.staticLineIndex) || score.lines[0];
    const titles = makeTitles(root);
    const song = ctx.song;
    const options = { width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight), song };
    let timing, stage, art, coverUrl, artKey, cancel, lastTime, done, stopped;
    const report = error => folium.log?.warn?.('[aftertide] WebGL → Canvas 2D', error);

    function fallback() {
        stage?.dispose();
        canvas.removeEventListener('webglcontextlost', lost);
        const old = canvas;
        canvas = addCanvas();
        canvas.width = old.width;
        canvas.height = old.height;
        old.remove();
        stage = createFlatStage(canvas);
        if (art) stage.setArt(art);
    }
    function lost(event) {
        event.preventDefault();
        if (stopped) return;
        fallback();
        paint(true);
    }
    try {
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
        if (gl) {
            stage = createStage(canvas, gl);
            canvas.addEventListener('webglcontextlost', lost);
        } else fallback();
    } catch (error) {
        report(error);
        fallback();
    }

    function resize(size) {
        if (!(size.width > 0 && size.height > 0)) return;
        const { width, height } = size;
        options.width = width;
        options.height = height;
        const ratio = Math.min(clamp(doc.defaultView?.devicePixelRatio || 1, 1, 2) * 1.2, Math.sqrt(3400000 / (width * height)), 4096 / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        paint(true);
    }

    function change() {
        const settings = ctx.getSettings?.() || {};
        const theme = ctx.getTheme?.() || {};
        options.revision = colorize(settings, theme);
        options.font = settings.useFont && folium.theme?.resolveFontStack?.(theme) || SERIF;
        options.display = ctx.getDisplay?.() || {};
        options.show = options.display.showText !== false;
        options.caption = settings.caption !== false;
        timing = schedule(score, ctx.getDuration?.(), settings.pullback);
        const url = ctx.getCoverUrl?.() || song?.coverUrl || '';
        const key = url || 'sleeve/' + theme.accentColor;
        if (key !== artKey) {
            artKey = key;
            cancel?.();
            coverUrl = url;
            art = makeSleeve(doc, song, theme);
            stage.setArt(art);
            if (url) cancel = readArt(doc, url, image => {
                if (stopped || coverUrl !== url) return;
                art = image;
                stage.setArt(art);
                paint(true);
            });
        }
        paint(true);
    }

    function paint(force = false) {
        if (stopped || !timing || !art) return;
        const t = ctx.staticMode && still ? still.start + (still.end - still.start) * .44 : Number(ctx.lyricTime.get()) || 0;
        if (!force && (lastTime === t || (done && t >= timing.start + timing.span))) return;
        lastTime = t;
        const frame = sample(score, timing, t);
        if (ctx.staticMode) frame.u = 0;
        const cam = cameraFor(frame, score.steps.length, options.width / options.height);
        try {
            stage.draw(frame, score, cam, options.font, options.show);
        } catch (error) {
            report(error);
            fallback();
            stage.draw(frame, score, cam, options.font, options.show);
        }
        titles(frame, score, cam, options);
        done = frame.u === 1 && !frame.current;
    }

    resize(options);
    change();
    const off = [ctx.onResize(resize), ctx.onChange(change)];
    if (!ctx.staticMode) {
        off.push(ctx.onFrame(() => paint()));
        if (ctx.onLyricTime) off.push(ctx.onLyricTime(() => { if (ctx.isPaused?.()) paint(); }));
    }
    return () => {
        stopped = true;
        for (const release of off) release?.();
        cancel?.();
        canvas.removeEventListener('webglcontextlost', lost);
        stage.dispose();
        root.remove();
    };
}

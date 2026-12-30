// mods/visualizer-lanterne/client.mjs
// 祈灯（Lanterne）：把当前这一句歌词放成河上的一排河灯，一盏灯只放一个词 / 一个汉字。
// 唱到哪个字，那盏灯就点亮并出一圈涟漪；点亮后先快后慢地顺着水流往左前方退远、缩小淡出，
// 屏幕上可同时显示两行歌词的文字，字比灯先隐。
//
// 一切只跟歌词时钟走（ctx.lyricTime）：暂停就停住、拖动进度不会留下半开的动画、
// 导出窗口自己推时钟也画出同一帧。画面全是 canvas，宿主与主题由 ctx 给：
//   - 舞台几何与排布：lanternLayout.mjs
//   - 一行怎么切成灯、每盏灯什么时候亮：lanternTiming.mjs
//   - 一帧里每盏灯的位置、明暗、文字浓度：lanternScene.mjs
//   - 画法：lanternRender.mjs
//   - 旋钮 schema 与读值：lanternSettings.mjs

import { resolveLanternKnobs, LANTERNE_SETTINGS_SCHEMA } from './lanternSettings.mjs';
import { resolveAmbient, resolveLineLayout, resolveSongSize, resolveStage } from './lanternLayout.mjs';
import { splitLanternTokens } from './lanternTiming.mjs';
import { resolveScene } from './lanternScene.mjs';
import { createLanternRenderer } from './lanternRender.mjs';
import { resolvePalette } from './lanternPalette.mjs';

/** 「静止模式」定格在行内六成处：字都出完了，灯还没漂走。 */
const STILL_LINE_RATIO = 0.6;

/** 静态模式取哪一刻：那一行的行内进度，拿不到行才退回当前时刻。 */
const stillTime = (lines, staticLineIndex, fallback) => {
    const index = Number.isInteger(staticLineIndex) ? staticLineIndex : -1;
    const line = index >= 0 && index < lines.length ? lines[index] : null;
    if (!line) return fallback;
    const span = Number.isFinite(line.endTime) ? line.endTime - line.startTime : 0;
    return line.startTime + (span > 0 ? span * STILL_LINE_RATIO : 0);
};

const mountLanternes = (folium, container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    host.append(canvas);
    container.append(host);

    const renderer = createLanternRenderer();
    const lines = Array.isArray(ctx.lines) ? ctx.lines : [];
    const still = Boolean(ctx.staticMode);
    const tokenCache = new Map();
    /** 一行排成哪样（按字号与舞台尺寸缓存）；这些一变整表作废。 */
    const layoutCache = new Map();
    let size = { width: 0, height: 0 };
    let stage = resolveStage(1, 1);
    let paintedTime = Number.NaN;
    let failedOnce = false;
    const context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    const ratio = () => Math.min(2, typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) ? window.devicePixelRatio : 1);

    const tokensOf = (index) => {
        if (tokenCache.has(index)) return tokenCache.get(index);
        const line = lines[index];
        const tokens = line ? splitLanternTokens(line) : [];
        tokenCache.set(index, tokens);
        return tokens;
    };

    /** 整首歌共用的灯字号：按最长的一行定，短句只是排得窄，不同行的灯初始大小一致。 */
    let songSize = null;
    const songFontPx = (knobs, fontScale) => {
        if (songSize) return songSize;
        const lists = lines.map((_, index) => tokensOf(index));
        songSize = resolveSongSize(lists, stage, { size: knobs.size, fontScale });
        return songSize;
    };

    const layoutOf = (index, knobs, fontScale) => {
        const tokens = tokensOf(index);
        const key = `${index}|${stage.width}|${stage.height}|${knobs.size}|${knobs.offsetX}|${knobs.offsetY}|${fontScale}`;
        if (layoutCache.has(key)) return layoutCache.get(key);
        const layout = resolveLineLayout(tokens, stage, {
            size: knobs.size,
            fontScale,
            fontPx: songFontPx(knobs, fontScale),
            offsetX: knobs.offsetX,
            offsetY: knobs.offsetY,
            seed: index,
        });
        layoutCache.set(key, layout);
        return layout;
    };

    const resizeCanvas = (width, height) => {
        size = { width, height };
        stage = resolveStage(width, height);
        const scale = ratio();
        const pixelWidth = Math.max(1, Math.round(width * scale));
        const pixelHeight = Math.max(1, Math.round(height * scale));
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
        layoutCache.clear();
        songSize = null;
    };

    /** 主题、旋钮、显示设置、表面这些「不随时间变」的输入，只在挂载与 onChange 时读一次。 */
    let style = null;
    const readStyle = () => {
        const theme = ctx.getTheme();
        const knobs = resolveLanternKnobs(ctx.getSettings());
        const display = ctx.getDisplay();
        style = {
            knobs,
            palette: resolvePalette(theme),
            fontScale: Number.isFinite(display?.lyricsFontScale) ? display.lyricsFontScale : 1,
            // 宿主说这会儿不该画歌词（设置窗盖住播放页、首页非歌词背景）时，灯照画，字不画。
            showText: display?.showText !== false,
            font: {
                stack: typeof folium?.theme?.resolveFontStack === 'function' ? folium.theme.resolveFontStack(theme) : 'serif',
                weight: typeof folium?.theme?.resolveFontWeight === 'function' ? folium.theme.resolveFontWeight(theme, 500) : 500,
            },
            surface: ctx.getSurface(),
        };
        layoutCache.clear();
        songSize = null;
    };

    /** 画一帧：同一个时刻不画第二遍（时间步没走时不重画），`force` 给「时间没变但输入变了」用。 */
    const paint = (timeSec, force = false) => {
        if (!Number.isFinite(timeSec) || !style || !context) return;
        if (!force && timeSec === paintedTime) return;
        paintedTime = timeSec;
        const { knobs, palette, fontScale, font, surface, showText } = style;
        try {
            const scale = ratio();
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.setTransform(scale, 0, 0, scale, 0, 0);
            const frame = resolveScene({
                time: timeSec,
                lines,
                stage,
                knobs,
                tokensOf,
                layoutOf: (index) => layoutOf(index, knobs, fontScale),
            });
            const ambient = resolveAmbient(timeSec, stage, ctx.seed ?? 'lantern', knobs.ambientRate, {
                lyricSize: songFontPx(knobs, fontScale),
            });
            renderer.draw(context, {
                width: size.width,
                height: size.height,
                frame,
                ambient,
                palette,
                font,
                time: timeSec,
                knobs,
                surface,
                showText,
            });
        } catch (error) {
            // 一帧画炸不能让整屏冻住，也不要每帧都往日志里刷。
            if (!failedOnce) {
                failedOnce = true;
                if (typeof folium?.log?.warn === 'function') folium.log.warn('lanterne frame failed', error);
            }
        }
    };

    const nowTime = () => (still ? stillTime(lines, ctx.staticLineIndex, ctx.lyricTime.get()) : ctx.lyricTime.get());

    const repaint = () => {
        readStyle();
        paint(nowTime(), true);
    };

    const offResize = ctx.onResize(({ width, height }) => {
        if (!(width > 0) || !(height > 0)) return;
        if (width === size.width && height === size.height) return;
        resizeCanvas(width, height);
        paint(nowTime(), true);
    });

    // onResize 按契约会在登记时先报一次；还没报、容器也量不到尺寸时先按 16:9 摆一版，
    // 等宿主报来准确尺寸再纠正。
    if (!(size.width > 0) || !(size.height > 0)) {
        const startWidth = Number(container.clientWidth) > 0 ? container.clientWidth : 1280;
        const startHeight = Number(container.clientHeight) > 0 ? container.clientHeight : 720;
        resizeCanvas(startWidth, startHeight);
    }
    readStyle();
    paint(nowTime(), true);
    const offChanges = ctx.onChange(repaint);
    // 静止模式只画那一帧：那时时钟照旧在走，订阅了就不叫静止。
    const offTime = still ? null : ctx.onLyricTime((value) => paint(value));

    return () => {
        offTime?.();
        offChanges();
        offResize();
        tokenCache.clear();
        layoutCache.clear();
        songSize = null;
        renderer.clear();
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'lanterne',
        label: { 'zh-CN': '祈灯', en: 'Lanterne' },
        order: 450,
        settings: LANTERNE_SETTINGS_SCHEMA,
        // 河面与夜空就是这一档的舞台：不让宿主在下面再画一层用户背景，否则灯会漂在
        // 背景图上、没有河。透明表面（OBS / 透明导出）仍由 getSurface() 说了算，不画底。
        hostLayers: { background: false },
        mount: (container, ctx) => mountLanternes(folium, container, ctx),
    });
}

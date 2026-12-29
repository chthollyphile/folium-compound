// The only visualizer registered by the unified Salamander SuperDeep mod.
// Style is a mod setting and can be switched without changing the host visualizer selection.

import { mountNativeGenericLyrics } from './lib/official/dynamic.mjs';
import { STYLE_DEFINITIONS } from './lib/metadata.mjs';

const DEFAULT_STYLE = 'smart';
const VALID = new Set(STYLE_DEFINITIONS.map((style) => style.value));
const STYLE_SETTING = {
    key: 'style', type: 'select', defaultValue: DEFAULT_STYLE,
    label: { 'zh-CN': '歌词样式', en: 'Lyric style', in: 'Gaya lirik', vi: 'Kiểu lời bài hát' },
    description: {
        'zh-CN': '在同一个 Salamander SuperDeep 入口里切换原生动态歌词样式。',
        en: 'Switch the native lyric look inside the single Salamander SuperDeep entry.',
        in: 'Beralih tampilan lirik native di dalam satu entri Salamander SuperDeep.',
        vi: 'Chuyển kiểu lời bài hát gốc trong cùng một mục Salamander SuperDeep.',
    },
    group: { 'zh-CN': 'SuperDeep', en: 'SuperDeep' },
    options: STYLE_DEFINITIONS.map((style) => ({ value: style.value, label: { ...style.label } })),
};

const selectedStyle = (ctx) => {
    let value = DEFAULT_STYLE;
    try { value = ctx.getSettings?.()?.style ?? DEFAULT_STYLE; } catch { value = DEFAULT_STYLE; }
    return VALID.has(value) ? value : DEFAULT_STYLE;
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'superdeep',
        label: { 'zh-CN': 'Salamander SuperDeep', en: 'Salamander SuperDeep' },
        order: 460,
        hostLayers: { background: false, subtitles: true },
        settings: [STYLE_SETTING],
        mount(container, ctx) {
            let currentStyle = null;
            let disposeScene = null;
            let disposed = false;
            const start = (style) => {
                if (disposed || style === currentStyle) return;
                if (disposeScene) { try { disposeScene(); } catch { /* already gone */ } disposeScene = null; }
                container.replaceChildren();
                currentStyle = style;
                disposeScene = mountNativeGenericLyrics(folium, container, ctx, style);
            };
            start(selectedStyle(ctx));
            const offChange = ctx.onChange?.(() => start(selectedStyle(ctx)));
            const offDispose = ctx.onDispose?.(() => cleanup());
            const cleanup = () => {
                if (disposed) return;
                disposed = true;
                try { offChange?.(); } catch { /* host subscription */ }
                try { offDispose?.(); } catch { /* host subscription */ }
                if (disposeScene) { try { disposeScene(); } catch { /* already gone */ } disposeScene = null; }
                currentStyle = null;
            };
            return cleanup;
        },
    });
}

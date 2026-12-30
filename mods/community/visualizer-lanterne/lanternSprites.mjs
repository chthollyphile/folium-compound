// mods/visualizer-lanterne/lanternSprites.mjs
// 贴图缓存：径向光晕与整块预渲染图层。按颜色或 key 建一次，一帧里反复 drawImage。
// 两份缓存都有上限，满了整个丢掉重建：同一首歌、同一时刻重建出来还是同一张图。

import { cssRgb } from './lanternColor.mjs';

const GLOW_SIZE = 128;
const MAX_GLOWS = 16;
const MAX_LAYERS = 32;

export const createSprites = () => {
    const glows = new Map();
    const layers = new Map();

    /** 径向光晕：`rgb` 是 `[r, g, b]`。 */
    const glow = (rgb) => {
        const key = rgb.join(',');
        const cached = glows.get(key);
        if (cached) return cached;
        if (glows.size >= MAX_GLOWS) glows.clear();
        const canvas = document.createElement('canvas');
        canvas.width = GLOW_SIZE;
        canvas.height = GLOW_SIZE;
        const context = canvas.getContext('2d');
        if (context) {
            const half = GLOW_SIZE / 2;
            const gradient = context.createRadialGradient(half, half, 0, half, half, half);
            gradient.addColorStop(0, cssRgb(rgb, 1));
            gradient.addColorStop(0.25, cssRgb(rgb, 0.55));
            gradient.addColorStop(0.6, cssRgb(rgb, 0.16));
            gradient.addColorStop(1, cssRgb(rgb, 0));
            context.fillStyle = gradient;
            context.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
        }
        glows.set(key, canvas);
        return canvas;
    };

    /**
     * 整块离屏预渲染：`draw(context, width, height)` 只跑一次，之后每帧 `drawImage` 一张图。
     * 亮色那一屏的积云与太阳都是由上百个形状叠出来的，每帧重画太贵（实测一帧 12 ms），
     * 按 `key` 缓存成图、每帧只贴一次。`key` 里要写全影响画面的东西（尺寸、配色）——
     * 换主题或窗口尺寸时 `clear()` 由 `lanternRender` 的 `clear` 统一丢掉。
     */
    const layer = (key, width, height, draw) => {
        const cached = layers.get(key);
        if (cached) return cached;
        if (layers.size >= MAX_LAYERS) layers.clear();
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(width));
        canvas.height = Math.max(1, Math.ceil(height));
        const context = canvas.getContext('2d');
        if (context) draw(context, canvas.width, canvas.height);
        layers.set(key, canvas);
        return canvas;
    };

    return {
        glow,
        layer,
        clear() {
            glows.clear();
            layers.clear();
        },
    };
};

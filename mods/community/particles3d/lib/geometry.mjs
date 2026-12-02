// public/mods/builtin/particles3d/lib/geometry.mjs
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/particles/geometry.ts（仅去类型标注）。
//
// 粒子网格的几何构建与「景深」计算。

import * as THREE from '../vendor/three.module.min.js';

/**
 * 把一块平面铺成 cols×rows 的粒子网格。
 *
 * 三个 buffer 的语义：
 *   pos   —— 粒子的世界坐标（z 恒为 0，深浅由着色器算）
 *   grid  —— 归一化的网格坐标（0..1），片元着色器拿它去封面取样
 *   rand  —— 每粒子的固定随机数，给着色器的抖动用
 *   depth —— 景深占位。真正填值在封面解码之后（applyCoverDepth）；
 *            没有封面时保持 0，画面就该是平的而不是随机起伏。
 *
 * 为什么景深要走 attribute 而不是在顶点着色器里采样封面：
 * 顶点着色器在 WebGL1 里不能 texture2D（只有片元能），所以「这个点离镜头多远」
 * 必须在 JS 侧算好传进来。Mineradio 那边用的是 WebGL2 + R=depth 纹理，我们没有。
 */
export const buildParticleGrid = (cols, rows, planeWidth, planeHeight) => {
    const total = cols * rows;
    const pos = new Float32Array(total * 3);
    const grid = new Float32Array(total * 2);
    const rand = new Float32Array(total);
    const depth = new Float32Array(total);

    for (let i = 0; i < total; i += 1) {
        const gx = i % cols;
        const gy = Math.floor(i / cols);
        const u = cols > 1 ? gx / (cols - 1) : 0;
        const v = rows > 1 ? gy / (rows - 1) : 0;
        pos[i * 3] = (u - 0.5) * planeWidth;
        pos[i * 3 + 1] = (v - 0.5) * planeHeight;
        pos[i * 3 + 2] = 0;
        grid[i * 2] = u;
        grid[i * 2 + 1] = v;
        rand[i] = Math.random();
    }

    return { total, pos, grid, rand, depth };
};

/** 景深图的分辨率。低频就够了，关键是快。 */
const DEPTH_SAMPLE = 64;

/**
 * 从封面算一张低频「景深」写进 aDepth（越亮越靠镜头）。
 *
 * Mineradio 那边用的是 AI 深度估计出来的 256×256 R=depth 纹理，缓存在 coverDepthCache。
 * 我们没有那个估计器，就用亮度当深度。
 *
 * 失败时静默保留 0（平面）：一个算不出来的景深不该让整个背景不显示。
 * 返回 true 表示成功写入了景深（调用方据此决定要不要打开 uHasDepth）。
 */
export const applyCoverDepthToGeometry = (source, geometry) => {
    if (!source) return false;
    try {
        const size = DEPTH_SAMPLE;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return false;
        ctx.drawImage(source, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const depthAttr = geometry.getAttribute('aDepth');
        const gridAttr = geometry.getAttribute('aGrid');
        if (!depthAttr || !gridAttr) return false;
        const count = depthAttr.count;
        const out = depthAttr.array;
        for (let i = 0; i < count; i += 1) {
            const u = gridAttr.getX(i);
            const v = gridAttr.getY(i);
            /* 同一套 0..1 → 像素的换算法；v 不翻转，和采样封面的约定保持一致。 */
            const px = Math.min(size - 1, Math.max(0, Math.round(u * (size - 1))));
            const py = Math.min(size - 1, Math.max(0, Math.round(v * (size - 1))));
            const at = (py * size + px) * 4;
            const r = data[at] / 255;
            const g = data[at + 1] / 255;
            const b = data[at + 2] / 255;
            /* Rec.709 亮度 */
            out[i] = Math.min(1, Math.max(0, r * 0.2126 + g * 0.7152 + b * 0.0722));
        }
        depthAttr.needsUpdate = true;
        return true;
    } catch {
        /*
         * 跨域封面没有 CORS 头时 getImageData 会抛 SecurityError。
         * 那种情况下封面本身也贴不上（uCover 采样同样受限），
         * 这里保持平面即可，不额外报错打扰用户。
         */
        return false;
    }
};

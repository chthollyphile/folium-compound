// public/mods/builtin/sonic-bg/lib/sonicTheme.mjs
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/sonic/sonicTheme.ts（仅去类型标注）。
//
// 音域回响的配色与布局推导。所有旋钮都是 0..100 的整数（Mineradio 的 sonicGround*），
// 保持同样的取值域，默认值直接照抄，不用换算。

import * as THREE from '../vendor/three.module.min.js';

/** 地形默认值。数字来自 Mineradio 的 DEFAULT_GROUND_* 常量。 */
export const SONIC_DEFAULT_RANGE = 82;
export const SONIC_DEFAULT_LOWER = 68;
export const SONIC_DEFAULT_DEPTH = 62;
export const SONIC_DEFAULT_DENSITY = 46;
export const SONIC_DEFAULT_AMPLITUDE = 50;
export const SONIC_DEFAULT_GLOW = 68;
export const SONIC_DEFAULT_SMOOTHNESS = 50;
export const SONIC_DEFAULT_SHARPNESS = 50;

export const SONIC_DEFAULT_BASE_COLOR = '#05070c';
export const SONIC_DEFAULT_COOL_COLOR = '#0066ff';
export const SONIC_DEFAULT_WARM_COLOR = '#ff3c19';
export const SONIC_DEFAULT_ACCENT_COLOR = '#33e6ff';

/** 地形网格：基础边长与格数上下限。 */
const TERRAIN_BASE_SIZE = 168;
const TERRAIN_MIN_GRID_SIZE = 96;
const TERRAIN_MAX_GRID_SIZE = 224;

/**
 * 格数上限按「性能挡位」压。
 *
 * 格数是平方增长：224×224 = 50176 根柱子，每根都是一个实例。
 * 手机上按 balanced 的 160 走（25600 根）已经够密，再往上只是掉帧。
 */
const QUALITY_GRID_CAP = {
    eco: 112,
    balanced: 160,
    high: 192,
    ultra: 224,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** 每边格数 → 实际网格参数。 */
export const deriveTerrainSettings = (density, quality) => {
    const raw = TERRAIN_MIN_GRID_SIZE + ((TERRAIN_MAX_GRID_SIZE - TERRAIN_MIN_GRID_SIZE) * density) / 100;
    const cap = QUALITY_GRID_CAP[quality ?? 'balanced'] ?? QUALITY_GRID_CAP.balanced;
    /* 取 4 的倍数，避免 spacing 出现除不尽的小数让柱子之间出现缝。 */
    const gridSize = clamp(Math.round(raw / 4) * 4, TERRAIN_MIN_GRID_SIZE, cap);
    const spacing = TERRAIN_BASE_SIZE / gridSize;
    return {
        gridSize,
        spacing,
        /* 0.9/1.05 ≈ 0.857：柱子留一点缝，读得出是一根根独立的柱。 */
        boxWidth: spacing * (0.9 / 1.05),
        instanceCount: gridSize * gridSize,
    };
};

/** 范围 / 高低 / 远近三个滑条 → 整个地形组的摆放。 */
export const deriveLayout = (range, lower, depth) => ({
    scale: 0.096 + range * 0.00072,
    y: -4.05 - lower * 0.034,
    z: -4.2 - depth * 0.055,
});

/**
 * 主题色 → 地形配色。
 *
 * 冷色取主题的 primary，暖色取 secondary（不够饱和时退回 accent）。
 * 基础色压得很暗 —— 地形的立体感全靠「柱子侧面是近黑的、顶面才发光」，
 * 基础色一亮，整块地形就糊成一片。
 */
export const deriveTheme = (primaryColor, secondaryColor, accentColor) => {
    const base1 = new THREE.Color(SONIC_DEFAULT_BASE_COLOR);
    const base2 = new THREE.Color(SONIC_DEFAULT_BASE_COLOR).multiplyScalar(1.9);

    const coolCore = new THREE.Color(primaryColor || SONIC_DEFAULT_COOL_COLOR);
    /* 冷色边缘往基色压一点，纯高饱和会让边缘比顶面还亮。 */
    const coolEdge = coolCore.clone().lerp(base1, 0.34);

    const warmSource = secondaryColor || accentColor || SONIC_DEFAULT_WARM_COLOR;
    const warmCore = new THREE.Color(warmSource);
    const warmEdge = new THREE.Color(warmSource).lerp(new THREE.Color('#ffb300'), 0.45);

    return {
        base1,
        base2,
        fog: base1.clone(),
        coolCore,
        coolEdge,
        warmCore,
        warmEdge,
        /* 涟漪色用 accent：和封面粒子的强调色语言一致。 */
        ripple: new THREE.Color(accentColor || SONIC_DEFAULT_ACCENT_COLOR),
    };
};

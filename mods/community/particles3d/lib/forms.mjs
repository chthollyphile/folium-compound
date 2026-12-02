// public/mods/builtin/particles3d/lib/forms.mjs
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/particles/forms.ts（仅去类型标注）。
//
// 粒子的五种形态：同一个粒子着色器的五个分支（uPreset 0..4），不是五套独立背景。
// 编号与 Mineradio 的 uPreset 一致（4 就是 4，中间空着的 3 是被删掉的虚空）。

import { hashVisualizerSeed } from './seedHash.mjs';

/**
 * 形态 → 着色器里的编号。
 *
 * silk   0 · 丝绸：封面平铺在 xy 平面，z 方向做律动位移（即「专辑封面」）
 * tunnel 1 · 滚筒：极坐标环组成隧道，沿轴向流动
 * planet 2 · 星球：球面排布并绕 Y 轴自转
 * vinyl  4 · 唱片：中心一块圆形封面 + 外围黑胶纹 + 白色边圈
 */
export const FORM_INDEX = {
    silk: 0,
    tunnel: 1,
    planet: 2,
    vinyl: 4,
};

/** 形态选择器里的排列顺序（「自动」在最前，和町景的场景一致）。 */
export const PARTICLES_FORMS = ['auto', 'silk', 'tunnel', 'planet', 'vinyl'];

/** 会画出来的几种形态（「自动」在它们里面挑）。 */
export const PARTICLES_CONCRETE_FORMS = ['silk', 'tunnel', 'planet', 'vinyl'];

/**
 * 每种形态的相机距离倍数（乘在基准距离上）。
 *
 * 基准 2.2 是按「点铺满 z≈0 一整屏」算的，直接用在别的形态上不是穿模就是贴脸。
 *
 *   · silk   平面阵列：轻微留边（1.55），封面主体仍占画面大半
 *   · tunnel 隧道 z 跨 ±4.5、半径 2.0 —— 退到能看进洞口（2.6）
 *   · planet 球半径 2.2 —— 球占画面中间偏大（2.15）
 *   · vinyl  唱片半径约 2.56 的圆盘（1.9），唱片边缘贴近画面边
 */
export const FORM_CAMERA_SCALE = {
    silk: 1.55,
    tunnel: 2.6,
    planet: 2.15,
    vinyl: 1.9,
};

/** 存储值校验：读不出来就退回「自动」，不要让一个坏字段毁掉整个背景。 */
export const isParticlesForm = (value) => (
    typeof value === 'string' && PARTICLES_FORMS.includes(value)
);

/**
 * 这一首歌画哪种形态：选了就用选的，「自动」按 seed 挑一个。
 *
 * 同一首歌每次进来都是同一个形态，换歌才换 —— 随机的意思是「不知道会挑到哪个」，
 * 不是「每次刷新都换一个」。folium 背景拿不到歌的 seed，用封面地址代替：
 * 同一首歌封面地址不变，解析结果同样稳定。
 */
export const resolveParticlesForm = (form, seed) => {
    if (form !== 'auto') return form;
    const hash = hashVisualizerSeed(`particles-form:${seed}`);
    return PARTICLES_CONCRETE_FORMS[hash % PARTICLES_CONCRETE_FORMS.length];
};

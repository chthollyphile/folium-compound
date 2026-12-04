// public/mods/builtin/particles3d/client.mjs
// 封面粒子背景（自 Folia 社区版 particles 像素级移植，上游 Mineradio）：
// 封面铺成粒子网格，按歌挑形态（丝绸/滚筒/星球/唱片），涟漪随低频扩散，
// 轨道相机拖动转视角、双击回正，陀螺仪倾斜视差（默认关）。
// three 与 OrbitControls 随包 vendor（模组客户端无法解析裸包名）。

/** @typedef {import('../../../mods/folium').FoliumClientApi} Folium */

import { mountParticles } from './stage.mjs';

const settings = [
    {
        key: 'form',
        type: 'select',
        label: { 'zh-CN': '形态', en: 'Form' },
        description: {
            'zh-CN': '粒子的排布方式；「自动」按歌挑一种，同一首歌总是同一种',
            en: 'How the particles arrange; Auto picks one per song and keeps it for that song',
        },
        options: [
            { value: 'auto', label: { 'zh-CN': '自动', en: 'Auto' } },
            { value: 'silk', label: { 'zh-CN': '丝绸', en: 'Silk' } },
            { value: 'tunnel', label: { 'zh-CN': '滚筒', en: 'Tunnel' } },
            { value: 'planet', label: { 'zh-CN': '星球', en: 'Planet' } },
            { value: 'vinyl', label: { 'zh-CN': '唱片', en: 'Vinyl' } },
        ],
        defaultValue: 'auto',
    },
    {
        key: 'grid',
        type: 'number',
        label: { 'zh-CN': '网格密度', en: 'Grid density' },
        description: {
            'zh-CN': '每边的格数。越大越细腻，也越吃性能；96 是调好的默认值',
            en: 'Cells per side. Finer and heavier as it grows; 96 is the tuned default',
        },
        min: 32,
        max: 192,
        step: 1,
        defaultValue: 96,
    },
    {
        key: 'intensity',
        type: 'number',
        label: { 'zh-CN': '整体强度', en: 'Intensity' },
        description: {
            'zh-CN': '乘在频段与尺寸上的整体强度；1 为标定值',
            en: 'Overall strength over the bands and sizes; 1 is the calibrated value',
        },
        min: 0,
        max: 2,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'glow',
        type: 'number',
        label: { 'zh-CN': '发光强度', en: 'Glow' },
        description: {
            'zh-CN': '粒子亮度倍数；默认 0.7，比原来的标定值暗一点，太亮会抢歌词',
            en: 'Particle brightness multiplier; 0.7 is dimmer than the old calibrated value so it does not fight the lyrics',
        },
        min: 0.2,
        max: 1.5,
        step: 0.05,
        defaultValue: 0.7,
    },
    {
        key: 'pointScale',
        type: 'number',
        label: { 'zh-CN': '粒子大小', en: 'Point size' },
        description: { 'zh-CN': '单个粒子的大小倍数', en: 'Size multiplier of each particle' },
        min: 0.4,
        max: 2.5,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'tintStrength',
        type: 'number',
        label: { 'zh-CN': '染色强度', en: 'Tint strength' },
        description: {
            'zh-CN': '主题色染色的强度，0 是完全用封面本身的颜色',
            en: 'How strongly the theme colour tints; 0 keeps the cover\'s own colours',
        },
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'autoRipple',
        type: 'boolean',
        label: { 'zh-CN': '自动涟漪', en: 'Auto ripples' },
        description: {
            'zh-CN': '随低频自动打涟漪（关掉后只有鼓点爆裂会推一下）',
            en: 'Ripples fire with the bass (off: only beat bursts push the field)',
        },
        defaultValue: true,
    },
    {
        key: 'gyro',
        type: 'boolean',
        label: { 'zh-CN': '陀螺仪视差', en: 'Gyroscope parallax' },
        description: {
            'zh-CN': '倾斜手机时镜头轻轻跟随。默认关：需要传感器，且常开更费电；设备不支持时静默不生效',
            en: 'The camera gently follows when you tilt the phone. Off by default: it needs the motion sensor and costs battery; silently inert where unavailable',
        },
        defaultValue: false,
    },
];

/** @param {Folium} folium */
export default function activate(folium) {
    folium.registries.backgrounds.register({
        id: 'particles',
        label: { 'zh-CN': '粒子', en: 'Particles' },
        // 与 Folia 社区版的排序一致（sora 50 · particles 55 · sonic 58）。
        order: 55,
        mount: (container, ctx) => mountParticles(container, ctx),
        settings,
    });
}

// public/mods/builtin/sonic-bg/client.mjs
// 音域回响背景（自 Folia 社区版 sonic 像素级移植，上游 Mineradio sonic-topography）：
// 数万根发光柱子组成的地形，8 个频段驱动不同起伏形态，低频上升沿打涟漪，
// 漂浮方块随低频脉冲呼吸；轨道相机拖动转视角、双击回正，陀螺仪视差（默认关）。
// three 与 OrbitControls 随包 vendor（模组客户端无法解析裸包名）。

/** @typedef {import('../../../../mods/folium').FoliumClientApi} Folium */

import { mountSonic } from './stage.mjs';

/** 0..100 的整数旋钮（Mineradio 的 sonicGround* 取值域，默认值照抄）。 */
const knob = (key, label, description, defaultValue, min = 0, max = 100) => ({
    key,
    type: 'number',
    label,
    description,
    min,
    max,
    step: 1,
    defaultValue,
});

const settings = [
    knob('density',
        { 'zh-CN': '地形密度', en: 'Density' },
        { 'zh-CN': '决定每边多少根柱子（平方增长，所以上限卡在 100）', en: 'Columns per side (grows quadratically, so it caps at 100)' },
        46, 20),
    knob('amplitude',
        { 'zh-CN': '起伏幅度', en: 'Amplitude' },
        { 'zh-CN': '50 是标定值，往上按平方放大', en: '50 is the calibrated value; above it the gain squares' },
        50),
    knob('range',
        { 'zh-CN': '地面范围', en: 'Range' },
        { 'zh-CN': '越大铺得越开', en: 'How far the terrain spreads' },
        82),
    knob('lower',
        { 'zh-CN': '垂直位置', en: 'Lower' },
        { 'zh-CN': '越大压得越低', en: 'Higher pushes the terrain further down' },
        68),
    knob('depth',
        { 'zh-CN': '景深', en: 'Depth' },
        { 'zh-CN': '地形往后推多远', en: 'How far the terrain recedes' },
        62),
    knob('glow',
        { 'zh-CN': '发光强度', en: 'Glow' },
        { 'zh-CN': '柱子顶面与漂浮方块的发光强度', en: 'Brightness of the column caps and floating cubes' },
        68),
    knob('smoothness',
        { 'zh-CN': '平滑度', en: 'Smoothness' },
        { 'zh-CN': '静息起伏更偏噪声（低）还是更偏波纹（高）', en: 'Idle motion leans noisier (low) or wavier (high)' },
        50),
    knob('sharpness',
        { 'zh-CN': '锐利度', en: 'Sharpness' },
        { 'zh-CN': '柱子侧面阴影的陡峭程度', en: 'Steepness of the column side shading' },
        50),
    {
        key: 'cameraPitch',
        type: 'number',
        label: { 'zh-CN': '默认俯角', en: 'Default pitch' },
        description: {
            'zh-CN': '0° 是平视，35° 是从上方斜俯视；拖动后双击会回到这个角度。',
            en: '0° is eye level, 35° looks down from above; double-click returns to this angle.',
        },
        min: -35,
        max: 52,
        step: 1,
        defaultValue: 35,
        group: { 'zh-CN': '镜头', en: 'Camera' },
    },
    {
        key: 'cameraAzimuth',
        type: 'number',
        label: { 'zh-CN': '默认水平角', en: 'Default yaw' },
        description: {
            'zh-CN': '0° 正对地形；负值向左转，正值向右转，双击归位也会回到这里。',
            en: '0° faces the terrain; negative turns left, positive turns right, and double-click returns here.',
        },
        min: -60,
        max: 60,
        step: 1,
        defaultValue: 0,
        group: { 'zh-CN': '镜头', en: 'Camera' },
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
        id: 'sonic',
        label: { 'zh-CN': '音域回响', en: 'Sonic Resonance' },
        // 与 Folia 社区版的排序一致（sora 50 · particles 55 · sonic 58）。
        order: 58,
        mount: (container, ctx) => mountSonic(container, ctx),
        settings,
    });
}

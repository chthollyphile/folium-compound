// mods/visualizer-lanterne/lanternSettings.mjs
// 祈灯的旋钮。宿主按这份 schema 渲染表单、校验、持久化，并随视觉配置一起导入导出；
// 模组只走 ctx.getSettings() 读值（默认值宿主已并入）。resolveLanternKnobs 是读值的唯一入口：
// schema 与画面用的值都从这一份出来，不会漂移。

import { AMBIENT_RATE } from './lanternLayout.mjs';

const GROUPS = { look: { 'zh-CN': '画面', en: 'Look' } };

export const LANTERNE_SETTINGS_SCHEMA = [
    {
        key: 'size',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '灯笼大小', en: 'Lantern size' },
        description: { 'zh-CN': '整行灯与字的大小倍率；字多或词长时先自动缩小，这一档再乘上去。', en: 'Multiplies the fitted size of the lanterns and their type; long lines shrink to fit first.' },
        min: 0.6,
        max: 1.8,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'offsetX',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '左右偏移', en: 'Horizontal offset' },
        description: { 'zh-CN': '整行灯初始位置的水平偏移，按屏宽的比例算（正数往右，负数往左）。', en: 'Shifts the starting row sideways as a fraction of the screen width (positive right, negative left).' },
        min: -0.4,
        max: 0.4,
        step: 0.01,
        defaultValue: 0,
    },
    {
        key: 'offsetY',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '上下偏移', en: 'Vertical offset' },
        description: { 'zh-CN': '整行灯初始位置的垂直偏移，按屏高的比例算（正数往下，负数往上）。', en: 'Shifts the starting row up or down as a fraction of the screen height (positive down, negative up).' },
        min: -0.3,
        max: 0.3,
        step: 0.01,
        defaultValue: 0,
    },
    {
        key: 'delay',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '起步延时', en: 'Start delay' },
        description: { 'zh-CN': '点亮后先停多久再顺水漂走（秒）；调大能让字在原地读得久一些。', en: 'Seconds a lantern rests lit before it starts drifting; longer keeps the word in place to read.' },
        min: 0,
        max: 2.5,
        step: 0.05,
        defaultValue: 0.55,
    },
    {
        key: 'drift',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '漂流速度', en: 'Drift speed' },
        description: { 'zh-CN': '点亮后顺水漂远、缩小淡出的快慢；调慢整句在河上留得久。', en: 'How fast an ignited lantern drifts away, shrinks and fades; slower keeps the line on the river longer.' },
        min: 0.4,
        max: 2,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'wordLink',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '词速-漂流关联度', en: 'Word-rate link' },
        description: {
            'zh-CN': '河灯的漂移快慢有多大比例跟着这一句的词速走：0 是只看这一行的时长（原来的样子），调大之后快歌的字漂得快、慢歌的字漂得慢。',
            en: 'How much the drift follows the line\'s word rate: 0 drifts on the line length alone (the original behaviour), higher makes fast lines drift faster and slow lines drift slower.',
        },
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0,
    },
    {
        key: 'glow',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '灯火亮度', en: 'Lantern light' },
        description: { 'zh-CN': '灯火与光晕的明暗：调低灯火发暗、光晕与水面倒影收起来，调高反之；夜空、河面和莲瓣的底色不跟着变。', en: 'How bright the flame and its halo burn: low dims the flame and pulls back the halo and water reflection, high lifts both; the sky, river and petals keep their own colours.' },
        min: 0.3,
        max: 1.5,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'reflection',
        type: 'boolean',
        group: GROUPS.look,
        label: { 'zh-CN': '水面倒影', en: 'Reflections' },
        description: { 'zh-CN': '灯笼在水面的倒影、波光与点亮时的涟漪。', en: 'The lanterns\' reflections, wavering light streaks and ignition ripples on the water.' },
        defaultValue: true,
    },
    {
        key: 'showBackdrop',
        type: 'boolean',
        group: GROUPS.look,
        label: { 'zh-CN': '显示背景', en: 'Show backdrop' },
        description: { 'zh-CN': '关掉后不画内置天空、河面与升空纸灯，只留河灯、文字、倒影与涟漪，露出用户在模组之外设置的背景。', en: 'Turn off to skip the built-in sky, river and rising paper lanterns, leaving the river lanterns, text, reflections and ripples over the background you set outside this mod.' },
        defaultValue: true,
    },
    {
        key: 'ambientRate',
        type: 'number',
        group: GROUPS.look,
        label: { 'zh-CN': '闲灯概率', en: 'Drifting lantern chance' },
        description: { 'zh-CN': '远处水面上与歌词无关的无字河灯、往夜空升的纸灯，每格有多大概率出现（0 是一盏也不画）。', en: 'Chance that each far-off wordless river lantern and rising paper lantern appears (0 draws none).' },
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: AMBIENT_RATE,
    },
];

/**
 * 把 ctx.getSettings() 读到的值夹进 schema 的范围；缺的、类型不对的回到默认值。
 * @param {import('../folium').FoliumSettingValues} raw
 * @returns {Record<string, number | boolean>}
 */
export const resolveLanternKnobs = (raw) => {
    const settings = raw && typeof raw === 'object' ? raw : {};
    const knobs = {};
    LANTERNE_SETTINGS_SCHEMA.forEach((field) => {
        const value = settings[field.key];
        if (field.type === 'number') {
            knobs[field.key] = typeof value === 'number' && Number.isFinite(value)
                ? Math.min(field.max, Math.max(field.min, value))
                : field.defaultValue;
        } else if (field.type === 'boolean') {
            knobs[field.key] = typeof value === 'boolean' ? value : field.defaultValue;
        }
    });
    return knobs;
};

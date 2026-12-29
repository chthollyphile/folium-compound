// One independently installable Folia mod. All visual styles live in its settings.

export const STYLE_DEFINITIONS = [
    { value: 'smart', native: 0, label: { 'zh-CN': '智能转场', en: 'Smart cuts', in: 'Potongan pintar', vi: 'Chuyển cảnh thông minh' } },
    { value: 'city', native: 1, label: { 'zh-CN': '城区', en: 'City', in: 'Kota', vi: 'Thành phố' } },
    { value: 'poster', native: 2, label: { 'zh-CN': '平面', en: 'Poster', in: 'Poster', vi: 'Áp phích' } },
    { value: 'hall', native: 3, label: { 'zh-CN': '空间幕布', en: 'Hall', in: 'Aula', vi: 'Hội trường' } },
];

export const MODS = [
    {
        id: 'salamander-superdeep', entry: 'superdeep', visualizerId: 'superdeep', order: 460, version: '1.3.0',
        name: 'Salamander SuperDeep',
        title: { 'zh-CN': 'Salamander SuperDeep', en: 'Salamander SuperDeep' },
        description: 'SuperDeep mod 是来自 Huber_HaYu 开发的 SalamPlayer 中内置的沉浸渲染引擎，全框架利用Rust作为渲染核心，做到低功耗、高性能的沉浸歌词渲染。GitHub:https://github.com/HuberHaYu/Salamander-Music-官方网站: player.huberhayu.com',
        settings: ['style'],
        short: '一个入口 · 四种原生样式：智能转场 / 城区 / 平面 / 空间幕布',
        usage: '视觉样式列表中只显示「Salamander SuperDeep」。进入该模组的设置，在「样式」里选择智能转场、城区、平面或空间幕布；切换立即重建原生场景，保留 Folia 当前歌词、逐字时间、字体和关键词颜色。',
    },
];

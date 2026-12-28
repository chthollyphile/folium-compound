// mods/Just-Enough-Setting-Steam/lib/config.mjs
// 配置模型：片段列表 + Steam 选项。
//
// 「正在玩」只有一行，所以这个模组只编排一个目标 steamText；片段类型、进度条模板与拼接规则
// 和 JES 主模组是同一套（这里自带一份：Folium 没有模组间共享代码的接口，两个模组各自维护）。
//
// 值的真源是宿主 settingsSections 分区的设置（注册回来的 handle.settings，见 SETTINGS_SCHEMA）：
// 校验、持久化和随「视觉配置」导入导出都交给宿主。片段列表体量小但结构复杂，因此压缩成一个
// JSON 文本设置 layoutJson 存档，本文件负责它的容错解析与规范化。

export const CONFIG_VERSION = 1;

/**
 * 模组自身版本，必须与 mod.json 的 version 一致（检查脚本会盯着这一点）。
 * 它唯一的用途是**自报**：面板显示运行的是哪一版。
 */
export const MOD_VERSION = '1.0.1';

/** 每个目标最多几个片段：防止一段误粘贴的 JSON 把栏位撑爆。 */
export const MAX_FRAGMENTS_PER_TARGET = 12;
/** 自定义文本（网站名称 / 连接符）长度上限。 */
export const MAX_CUSTOM_TEXT_LENGTH = 64;

/**
 * Steam 账号名长度上限。
 *
 * 这里存的是**账号名，不是密码** —— 它会随宿主的「视觉配置」一起被导出，所以只能放
 * 非敏感的东西。密码和刷新令牌留在 main 入口那边，不进参数、不进导出。
 */
export const MAX_STEAM_ACCOUNT_LENGTH = 64;

/**
 * 片段类型。site 与 connector 只是默认文本不同的两种自定义文本片段，排序语义完全一样；
 * word 与 progress 是两种「跟着时间动的」片段（见 lib/compose.mjs 与 lib/clock.mjs）。
 */
export const FRAGMENT_KINDS = Object.freeze(['song', 'artist', 'album', 'lyric', 'translation', 'word', 'progress', 'site', 'connector']);
/**
 * 带自定义文本的片段类型。site / connector 的文本就是它输出的文本；
 * progress 的文本是**模板**（留空表示用 PROGRESS_DEFAULT_TEMPLATE）。
 */
export const CUSTOM_TEXT_KINDS = Object.freeze(['site', 'connector', 'progress']);
/** 文本留空时回落到默认模板的片段类型（而不是「输出空字符串」）。 */
export const TEMPLATE_KINDS = Object.freeze(['progress']);

/**
 * 编排目标：Steam 好友列表里那句「正在玩」只有一行，所以只有一个目标。
 * 检查脚本拿这份列表和 compose.mjs 的 composeAll 键、DEFAULT_LAYOUT 的键互相比对。
 */
export const LAYOUT_TARGETS = Object.freeze(['steamText']);

// ---------------------------------------------------------------- 播放时长片段
//
// 默认渲染成 `1:23 ##-------- 4:56`（已播放 + 进度条 + 总时长）。模板里可用的占位符：
//
//   {elapsed} 已播放   {total} 总时长   {remaining} 剩余   {percent} 整数百分比
//   {bar} 进度条 —— 可以带参数：{bar:20} 20 格、{bar:#-} 换字符、{bar:20:▓░} 20 格换字符
//
// 认不出来的占位符原样留着，方便用户对照自己的模板排查拼写。

export const PROGRESS_DEFAULT_TEMPLATE = '{elapsed} {bar} {total}';
export const PROGRESS_BAR_LENGTH = 10;
export const PROGRESS_BAR_FILLED = '#';
export const PROGRESS_BAR_EMPTY = '-';
/** 进度条格子数上限：防一段手写模板把「正在玩」撑爆。 */
export const PROGRESS_BAR_MAX_LENGTH = 60;

/** 默认编排：Steam 的「正在玩」是「歌名 - 歌手」。 */
export const DEFAULT_LAYOUT = Object.freeze({
  steamText: Object.freeze([{ kind: 'song' }, { kind: 'connector', text: ' - ' }, { kind: 'artist' }]),
});

export const OPTION_DEFAULTS = Object.freeze({
  /**
   * 是否把编排结果发到 Steam。
   *
   * 默认关闭，而且必须由用户自己打开：这一项要登录用户本人的 Steam 账号，装了模组就
   * 悄悄替人登录是说不过去的。
   */
  steamEnabled: false,
  /** Steam 账号名（只用于显示与预填，密码不落在这里）。 */
  steamAccountName: '',
});

export const OPTION_KEYS = Object.freeze(Object.keys(OPTION_DEFAULTS));
export const LAYOUT_PARAM_KEY = 'layoutJson';

/**
 * 宿主参数 schema。面板用 settingsPanel 自绘，所以这些字段平时不会以表单出现；
 * 它们的价值在于：宿主负责校验、持久化，以及随「视觉配置」导入导出一起走。
 */
export const SETTINGS_SCHEMA = Object.freeze([
  {
    key: 'steamEnabled',
    type: 'boolean',
    group: { 'zh-CN': 'Steam', en: 'Steam' },
    label: { 'zh-CN': '把播放状态发到 Steam', en: 'Report playback to Steam' },
    description: {
      'zh-CN': '登录你自己的 Steam 账号，把下面的编排发成「正在玩」。默认关闭：这一项要连的是你的账号，得你自己开。',
      en: 'Logs into your own Steam account and reports the layout below as “playing”. Off by default — it uses your account, so it is your call.',
    },
    defaultValue: OPTION_DEFAULTS.steamEnabled,
  },
  {
    key: 'steamAccountName',
    type: 'text',
    group: { 'zh-CN': 'Steam', en: 'Steam' },
    label: { 'zh-CN': 'Steam 账号名', en: 'Steam account name' },
    description: {
      'zh-CN': '只用来预填登录框。密码和登录令牌存在模组数据里，不会写进这个参数，也不会随配置导出。',
      en: 'Only pre-fills the sign-in box. The password and refresh token live in the mod’s data, not in this parameter, so they are never exported with your config.',
    },
    defaultValue: OPTION_DEFAULTS.steamAccountName,
  },
  {
    key: LAYOUT_PARAM_KEY,
    type: 'text',
    group: { 'zh-CN': '片段编排', en: 'Fragment layout' },
    label: { 'zh-CN': '片段编排（JSON）', en: 'Fragment layout (JSON)' },
    description: {
      'zh-CN': '面板的拖拽编辑器会写这里；一般不用手改。',
      en: 'Written by the panel’s drag-and-drop editor; no need to edit by hand.',
    },
    defaultValue: '',
  },
]);

// ---------------------------------------------------------------- 规范化

const normalizeFragment = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const kind = FRAGMENT_KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return null;
  if (!CUSTOM_TEXT_KINDS.includes(kind)) return { kind };
  const custom = typeof raw.text === 'string' ? raw.text.slice(0, MAX_CUSTOM_TEXT_LENGTH) : '';
  return { kind, text: custom };
};

/**
 * 容错版编排解析：缺的目标补默认，未知片段类型丢弃，自定义文本截断，单个目标超量裁掉。
 * 空数组是合法值（表示这一栏留空），只有整个目标字段缺失才回落到默认编排。
 */
export const normalizeLayout = (raw) => {
  const source = raw && typeof raw === 'object' ? raw : {};
  const layout = {};
  LAYOUT_TARGETS.forEach((target) => {
    const list = Array.isArray(source[target]) ? source[target] : DEFAULT_LAYOUT[target];
    layout[target] = list
      .map(normalizeFragment)
      .filter(Boolean)
      .slice(0, MAX_FRAGMENTS_PER_TARGET);
  });
  return layout;
};

/**
 * 容错版选项解析：`fallback` 是缺字段时的取用值（恢复默认 / 外部传入时用）。
 */
export const normalizeOptions = (raw, fallback = OPTION_DEFAULTS) => {
  const source = raw && typeof raw === 'object' ? raw : {};
  const steamAccount = typeof source.steamAccountName === 'string'
    ? source.steamAccountName.slice(0, MAX_STEAM_ACCOUNT_LENGTH)
    : (fallback.steamAccountName ?? OPTION_DEFAULTS.steamAccountName);
  return {
    steamEnabled: source.steamEnabled === undefined
      ? (fallback.steamEnabled ?? OPTION_DEFAULTS.steamEnabled)
      : source.steamEnabled === true,
    steamAccountName: steamAccount,
  };
};

/** 从宿主参数值读出完整配置。 */
export const readConfig = (values) => {
  const source = values && typeof values === 'object' ? values : {};
  return {
    layout: parseLayoutParam(source[LAYOUT_PARAM_KEY]),
    options: normalizeOptions(source, OPTION_DEFAULTS),
  };
};

/** 参数里的编排字符串 → 编排对象；坏了就当默认，不让一次手改的 JSON 毁掉模组。 */
export const parseLayoutParam = (text) => {
  if (typeof text !== 'string' || text.trim() === '') return normalizeLayout(null);
  try {
    return normalizeLayout(JSON.parse(text));
  } catch {
    return normalizeLayout(null);
  }
};

/** 编排对象 → 参数值。存紧凑 JSON：它会随宿主「视觉配置」一起被打包导出。 */
export const stringifyLayoutParam = (layout) => JSON.stringify(normalizeLayout(layout));

/** 编排 + 选项 → 一个可直接写回参数的 patch。 */
export const toParamPatch = (config) => {
  const patch = { [LAYOUT_PARAM_KEY]: stringifyLayoutParam(config.layout) };
  OPTION_KEYS.forEach((key) => { patch[key] = config.options[key]; });
  return patch;
};

// ---------------------------------------------------------------- 快速预设
//
// 每个预设是「正在玩」一行的几种常见排法，一键套用（不动其余选项）。

export const PRESETS = Object.freeze([
  {
    id: 'native',
    label: { 'zh-CN': '默认', en: 'Default' },
    description: { 'zh-CN': 'Steam 上显示「歌名 - 歌手」。', en: 'Shows “song - artist” on Steam.' },
    layout: DEFAULT_LAYOUT,
    options: {},
  },
  {
    id: 'lyric',
    label: { 'zh-CN': '歌词上镜', en: 'Lyrics on screen' },
    description: { 'zh-CN': '显示当前歌词与歌手。', en: 'Shows the current lyric and the artist.' },
    layout: { steamText: [{ kind: 'lyric' }, { kind: 'connector', text: ' · ' }, { kind: 'artist' }] },
    options: {},
  },
  {
    id: 'minimal',
    label: { 'zh-CN': '极简', en: 'Minimal' },
    description: { 'zh-CN': '只显示歌名。', en: 'Only the song title.' },
    layout: { steamText: [{ kind: 'song' }] },
    options: {},
  },
]);

export const findPreset = (id) => PRESETS.find((preset) => preset.id === id) ?? null;

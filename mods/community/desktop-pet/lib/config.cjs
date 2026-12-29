'use strict';

// 桌面宠物：配置读取 / 校验 / 原子写入。
// v2（M1）：默认尺寸缩小为 140px，新增 lyricBubble 等外观设置，并自动迁移 M0 的旧配置。
// M2：skin 字段除内置形象外，也接受调用方传入的有效自定义形象 ID 列表。
// M3：陪伴天数使用独立的 growth.json；喝水 / 久坐提醒已在 v0.9.5 移除，成长等级已在 0.9.10 精简批移除。
// 后续已移除番茄钟；旧存档里的番茄钟字段读入时会自动丢弃，配置版本仍为 2。
// 0.9.1：移除「拖拽物理」开关，旧配置中的 dragPhysics 字段自动丢弃；桌宠始终自由摆放。
// M4：新增节拍律动开关与强度（仅分析 Folia 播放音频，缺省开启，不改变配置版本）。
// M6：新增噜噜自主行为 / 偶尔冒泡 / 桌面短距离散步开关（缺省开启，不改变配置版本，旧配置自动补默认值）。
// 歌词字号：lyricFontSize 8～24 像素，缺省 14，旧配置自动补默认值，不改变配置版本。
// v0.9：新增悬浮播放控制条开关、显示时机与位置（缺省开启 / auto / auto，不改变配置版本）。
// v0.9.3：新增歌曲氛围联动开关与强度（缺省开启 / 65，不改变配置版本，旧配置自动补默认值）。
// v0.9.4：新增迷你播放器外观样式 playbackControlsStyle（glass / light / transparent，缺省 glass）。
// 0.9.10：新增迷你播放器自定义尺寸 playbackControlsSize（缺省 null，表示沿用自动尺寸）。
// 0.9.10：移除天气联动换装与听歌里程碑（旧配置中的 weatherLink / listeningMilestones 自动丢弃）。
// 0.9.10：移除小核形象、噜噜 2D 回退与 lulu3d / xiaohe3d 开关；旧配置的 xiaohe 自动迁移为 lulu，旧开关字段自动丢弃。

const outfitsLib = require('../pet3d/outfits.js');
const playbackControlsLib = require('./playback-controls.cjs');
const moodLib = require('./mood.cjs');
const { readJsonFile, writeJsonFile } = require('./json-store.cjs');

const CONFIG_FILE = 'config.json';
const CONFIG_VERSION = 2;
const SKIN_IDS = Object.freeze(['lulu']);
const SIZE_MIN = 100;
const SIZE_MAX = 360;
const SIZE_DEFAULT = 140;
const SIZE_PRESETS = Object.freeze([100, 120, 140, 160, 200, 260, 320]);

const BEAT_INTENSITY_MIN = 20;
const BEAT_INTENSITY_MAX = 100;
const BEAT_INTENSITY_DEFAULT = 60;
const LYRIC_FONT_SIZE_MIN = 8;
const LYRIC_FONT_SIZE_MAX = 24;
const LYRIC_FONT_SIZE_DEFAULT = 14;
const LYRIC_DISPLAY_DEFAULT = 'transparent';
const LYRIC_COLOR_DEFAULT = '#ffffff';
const MOOD_INTENSITY_MIN = moodLib.INTENSITY_MIN;
const MOOD_INTENSITY_MAX = moodLib.INTENSITY_MAX;
const MOOD_INTENSITY_DEFAULT = moodLib.INTENSITY_DEFAULT;

const DEFAULT_CONFIG = Object.freeze({
  version: CONFIG_VERSION,
  visible: true,
  locked: false,
  alwaysOnTop: true,
  size: SIZE_DEFAULT,
  skin: 'lulu',
  position: null,
  lyricBubble: true,
  lyricFontSize: LYRIC_FONT_SIZE_DEFAULT,
  lyricDisplay: LYRIC_DISPLAY_DEFAULT,
  lyricColor: LYRIC_COLOR_DEFAULT,
  autonomousBehavior: true,
  autonomousBubble: true,
  desktopRoam: true,
  beatReactive: true,
  beatIntensity: BEAT_INTENSITY_DEFAULT,
  luluOutfit: outfitsLib.DEFAULT_OUTFIT,
  luluAutoOutfit: outfitsLib.DEFAULT_AUTO,
  luluOutfitIntervalMin: outfitsLib.DEFAULT_INTERVAL_MIN,
  petNickname: '',
  doubleClickAction: 'openFolia',
  playbackControls: true,
  playbackControlsMode: playbackControlsLib.MODE_DEFAULT,
  playbackControlsPosition: playbackControlsLib.POSITION_DEFAULT,
  playbackControlsStyle: playbackControlsLib.STYLE_DEFAULT,
  playbackControlsSpectrum: playbackControlsLib.SPECTRUM_DEFAULT,
  playbackControlsPalette: playbackControlsLib.PALETTE_DEFAULT,
  playbackControlsSize: null,
  moodLink: true,
  moodIntensity: MOOD_INTENSITY_DEFAULT,
});

function clampSize(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return SIZE_DEFAULT;
  return Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(number)));
}

function clampSetting(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeLyricDisplay(value) {
  return value === 'bubble' ? 'bubble' : LYRIC_DISPLAY_DEFAULT;
}

// 歌词颜色只接受 #RGB / #RRGGBB，统一展开为小写 #rrggbb，避免把任意字符串注入 CSS。
function normalizeLyricColor(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
  if (!match) return LYRIC_COLOR_DEFAULT;
  const hex = match[1];
  const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex;
  return `#${full}`;
}

function normalizePetNickname(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 12);
}

function normalizeDoubleClickAction(value) {
  return value === 'emote' ? 'emote' : 'openFolia';
}

function normalizePlaybackControlsMode(value) {
  return playbackControlsLib.normalizeMode(value);
}

function normalizePlaybackControlsPosition(value) {
  return playbackControlsLib.normalizePosition(value);
}

function normalizePlaybackControlsStyle(value) {
  return playbackControlsLib.normalizeStyle(value);
}

function normalizePlaybackControlsSpectrum(value) {
  return playbackControlsLib.normalizeSpectrum(value);
}

function normalizePlaybackControlsPalette(value) {
  return playbackControlsLib.normalizePalette(value);
}

function normalizePosition(position) {
  if (!position || typeof position !== 'object') return null;
  const x = Number(position.x);
  const y = Number(position.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

function allowedSkinIds(validSkinIds) {
  const allowed = new Set(SKIN_IDS);
  if (Array.isArray(validSkinIds)) {
    for (const id of validSkinIds) {
      if (typeof id === 'string' && id) allowed.add(id);
    }
  }
  return allowed;
}

const BOOLEAN_PATCH_FIELDS = Object.freeze([
  'visible',
  'locked',
  'alwaysOnTop',
  'lyricBubble',
  'autonomousBehavior',
  'autonomousBubble',
  'desktopRoam',
  'beatReactive',
  'luluAutoOutfit',
  'playbackControls',
  'moodLink',
]);

// 统一校验来自桌宠设置中心 / Folia 的配置补丁：只放行可编辑字段，并复用配置归一化规则。
function sanitizeConfigPatch(input, validSkinIds = SKIN_IDS) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const safePatch = {};
  for (const key of BOOLEAN_PATCH_FIELDS) {
    if (typeof source[key] === 'boolean') safePatch[key] = source[key];
  }
  const allowedSkins = allowedSkinIds(validSkinIds);
  if (typeof source.skin === 'string' && allowedSkins.has(source.skin)) safePatch.skin = source.skin;
  if (source.lyricFontSize !== undefined) {
    safePatch.lyricFontSize = clampSetting(
      source.lyricFontSize,
      LYRIC_FONT_SIZE_MIN,
      LYRIC_FONT_SIZE_MAX,
      LYRIC_FONT_SIZE_DEFAULT,
    );
  }
  if (source.lyricDisplay !== undefined) {
    safePatch.lyricDisplay = normalizeLyricDisplay(source.lyricDisplay);
  }
  if (source.lyricColor !== undefined) {
    safePatch.lyricColor = normalizeLyricColor(source.lyricColor);
  }
  if (source.beatIntensity !== undefined) {
    safePatch.beatIntensity = clampSetting(
      source.beatIntensity,
      BEAT_INTENSITY_MIN,
      BEAT_INTENSITY_MAX,
      BEAT_INTENSITY_DEFAULT,
    );
  }
  if (typeof source.luluOutfit === 'string') {
    safePatch.luluOutfit = outfitsLib.normalizeOutfit(source.luluOutfit);
  }
  if (source.luluOutfitIntervalMin !== undefined) {
    safePatch.luluOutfitIntervalMin = outfitsLib.normalizeAutoInterval(source.luluOutfitIntervalMin);
  }
  if (source.petNickname !== undefined) {
    safePatch.petNickname = normalizePetNickname(source.petNickname);
  }
  if (source.doubleClickAction !== undefined) {
    safePatch.doubleClickAction = normalizeDoubleClickAction(source.doubleClickAction);
  }
  if (source.playbackControlsMode !== undefined) {
    safePatch.playbackControlsMode = normalizePlaybackControlsMode(source.playbackControlsMode);
  }
  if (source.playbackControlsPosition !== undefined) {
    safePatch.playbackControlsPosition = normalizePlaybackControlsPosition(source.playbackControlsPosition);
  }
  if (source.playbackControlsStyle !== undefined) {
    safePatch.playbackControlsStyle = normalizePlaybackControlsStyle(source.playbackControlsStyle);
  }
  if (source.playbackControlsSpectrum !== undefined) {
    safePatch.playbackControlsSpectrum = normalizePlaybackControlsSpectrum(source.playbackControlsSpectrum);
  }
  if (source.playbackControlsPalette !== undefined) {
    safePatch.playbackControlsPalette = normalizePlaybackControlsPalette(source.playbackControlsPalette);
  }
  if (source.moodIntensity !== undefined) {
    safePatch.moodIntensity = clampSetting(
      source.moodIntensity,
      MOOD_INTENSITY_MIN,
      MOOD_INTENSITY_MAX,
      MOOD_INTENSITY_DEFAULT,
    );
  }
  if (source.size !== undefined) {
    safePatch.size = clampSize(source.size);
  }
  return safePatch;
}

function sanitizeConfig(input, validSkinIds = SKIN_IDS) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const allowedSkins = allowedSkinIds(validSkinIds);
  // M0（version 1）默认尺寸是 220px、默认位置停在旧尺寸对应的右下角：
  // 只迁移“当时就是默认尺寸”的配置，用户手动改过的大小和位置保持原样。
  const legacyDefaultSize = Number(source.version) === 1 && Number(source.size) === 220;
  const nextSize = legacyDefaultSize ? SIZE_DEFAULT : source.size;
  const nextPosition = legacyDefaultSize ? null : normalizePosition(source.position);
  return {
    version: CONFIG_VERSION,
    visible: source.visible !== false && source.visible !== 0,
    locked: source.locked === true,
    alwaysOnTop: source.alwaysOnTop !== false,
    size: clampSize(nextSize),
    skin: allowedSkins.has(source.skin) ? source.skin : DEFAULT_CONFIG.skin,
    position: nextPosition,
    lyricBubble: source.lyricBubble !== false && source.lyricBubble !== 0,
    lyricFontSize: clampSetting(
      source.lyricFontSize,
      LYRIC_FONT_SIZE_MIN,
      LYRIC_FONT_SIZE_MAX,
      LYRIC_FONT_SIZE_DEFAULT,
    ),
    lyricDisplay: normalizeLyricDisplay(source.lyricDisplay),
    lyricColor: normalizeLyricColor(source.lyricColor),
    autonomousBehavior: source.autonomousBehavior !== false && source.autonomousBehavior !== 0,
    autonomousBubble: source.autonomousBubble !== false && source.autonomousBubble !== 0,
    desktopRoam: source.desktopRoam !== false && source.desktopRoam !== 0,
    beatReactive: source.beatReactive !== false && source.beatReactive !== 0,
    beatIntensity: clampSetting(
      source.beatIntensity,
      BEAT_INTENSITY_MIN,
      BEAT_INTENSITY_MAX,
      BEAT_INTENSITY_DEFAULT,
    ),
    luluOutfit: outfitsLib.normalizeOutfit(source.luluOutfit),
    luluAutoOutfit: source.luluAutoOutfit !== false && source.luluAutoOutfit !== 0,
    luluOutfitIntervalMin: outfitsLib.normalizeAutoInterval(source.luluOutfitIntervalMin),
    petNickname: normalizePetNickname(source.petNickname),
    doubleClickAction: normalizeDoubleClickAction(source.doubleClickAction),
    playbackControls: source.playbackControls !== false && source.playbackControls !== 0,
    playbackControlsMode: normalizePlaybackControlsMode(source.playbackControlsMode),
    playbackControlsPosition: normalizePlaybackControlsPosition(source.playbackControlsPosition),
    playbackControlsStyle: normalizePlaybackControlsStyle(source.playbackControlsStyle),
    playbackControlsSpectrum: normalizePlaybackControlsSpectrum(source.playbackControlsSpectrum),
    playbackControlsPalette: normalizePlaybackControlsPalette(source.playbackControlsPalette),
    playbackControlsSize: playbackControlsLib.normalizeCustomSize(source.playbackControlsSize),
    moodLink: source.moodLink !== false && source.moodLink !== 0,
    moodIntensity: clampSetting(
      source.moodIntensity,
      MOOD_INTENSITY_MIN,
      MOOD_INTENSITY_MAX,
      MOOD_INTENSITY_DEFAULT,
    ),
  };
}

function loadConfig(dataDir, validSkinIds = SKIN_IDS) {
  const stored = readJsonFile(dataDir, CONFIG_FILE);
  return sanitizeConfig(stored === undefined ? DEFAULT_CONFIG : stored, validSkinIds);
}

function saveConfig(dataDir, config, validSkinIds = SKIN_IDS) {
  const safe = sanitizeConfig(config, validSkinIds);
  writeJsonFile(dataDir, CONFIG_FILE, safe);
  return safe;
}

module.exports = {
  CONFIG_VERSION,
  SKIN_IDS,
  SIZE_MIN,
  SIZE_MAX,
  SIZE_DEFAULT,
  SIZE_PRESETS,
  BEAT_INTENSITY_MIN,
  BEAT_INTENSITY_MAX,
  BEAT_INTENSITY_DEFAULT,
  LYRIC_FONT_SIZE_MIN,
  LYRIC_FONT_SIZE_MAX,
  LYRIC_FONT_SIZE_DEFAULT,
  DEFAULT_CONFIG,
  clampSize,
  clampSetting,
  normalizeLyricDisplay,
  normalizeLyricColor,
  normalizePetNickname,
  normalizeDoubleClickAction,
  normalizePlaybackControlsMode,
  normalizePlaybackControlsStyle,
  normalizePlaybackControlsSpectrum,
  normalizePlaybackControlsPalette,
  normalizePosition,
  sanitizeConfigPatch,
  sanitizeConfig,
  loadConfig,
  saveConfig,
};
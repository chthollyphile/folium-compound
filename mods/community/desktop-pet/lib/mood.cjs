'use strict';

// 桌面宠物 0.9.3 · 歌曲氛围联动：纯逻辑，不依赖 Electron / 浏览器。
// 依据当前歌曲的歌名、歌手、歌词片段，以及 Folia 播放音频采样推算出的能量 / BPM，推断 5 种氛围：
// 元气动感 / 甜暖心动 / 治愈松弛 / 深夜怀旧 / 专注律动。
// 不联网、不访问麦克风；只分析 Folia 自身播放音频与本地播放快照。

const MOOD_IDS = Object.freeze(['energetic', 'sweet', 'calm', 'nostalgic', 'focus']);
const DEFAULT_MOOD = 'calm';
const INTENSITY_MIN = 30;
const INTENSITY_MAX = 100;
const INTENSITY_DEFAULT = 65;
const HOLD_MS_DEFAULT = 4500;

const PROFILES = Object.freeze({
  energetic: Object.freeze({
    id: 'energetic',
    label: '元气动感',
    shortLabel: '元气',
    tagline: '鼓点一响，元气满格',
    color: '#ffb347',
    accent: '#ff6b6b',
    glow: '#ff9c4a',
    particle: 'spark',
    beatGain: 1.12,
  }),
  sweet: Object.freeze({
    id: 'sweet',
    label: '甜暖心动',
    shortLabel: '甜暖',
    tagline: '空气里都是粉色的泡泡',
    color: '#ff9ec4',
    accent: '#ffd0e0',
    glow: '#ff8bb8',
    particle: 'heart',
    beatGain: 1.02,
  }),
  calm: Object.freeze({
    id: 'calm',
    label: '治愈松弛',
    shortLabel: '治愈',
    tagline: '慢下来，轻轻晃一晃',
    color: '#8fe3d1',
    accent: '#bfe9ff',
    glow: '#7fd8c8',
    particle: 'bubble',
    beatGain: 0.78,
  }),
  nostalgic: Object.freeze({
    id: 'nostalgic',
    label: '深夜怀旧',
    shortLabel: '怀旧',
    tagline: '把回忆调成柔焦',
    color: '#b8a6ff',
    accent: '#8bb8ff',
    glow: '#9f91ff',
    particle: 'star',
    beatGain: 0.86,
  }),
  focus: Object.freeze({
    id: 'focus',
    label: '专注律动',
    shortLabel: '专注',
    tagline: '稳稳的节拍，刚刚好',
    color: '#7dd3fc',
    accent: '#a5f3fc',
    glow: '#67c7f5',
    particle: 'dot',
    beatGain: 0.94,
  }),
});

const NONE_PROFILE = Object.freeze({
  id: 'none',
  label: '',
  shortLabel: '',
  tagline: '',
  color: '#ffffff',
  accent: '#ffffff',
  glow: '#ffffff',
  particle: 'none',
  beatGain: 1,
});

// 关键词词库：尽量使用较完整的词，避免单个常见字造成误判。
// 同一个词在歌名里权重更高（×2.4）、歌手里次之（×1.1）、歌词片段里再次之（×1.4）。
const KEYWORDS = Object.freeze({
  energetic: Object.freeze([
    '摇滚', '电子', '舞曲', '电音', '嗨歌', '燃', '热血', '奔跑', '加油', '派对', '狂欢',
    '炸场', '闪耀', '活力', '元气', '运动', '快歌', '快乐崇拜', '阳光宅男', '冲鸭',
    'rock', 'dance', 'edm', 'party', 'happy', 'power', 'energy', 'run', 'jump', 'fire',
    'festival', 'summer', 'remix', 'upbeat', 'energetic',
  ]),
  sweet: Object.freeze([
    '恋爱', '情歌', '心动', '告白', '喜欢', '爱你', '亲爱的', '宝贝', '甜蜜', '蜜糖',
    '草莓', '樱花', '粉色', '浪漫', '初恋', '约会', '抱抱', '想你', '心跳', '小幸运',
    '甜蜜蜜', '可爱', '宠溺', '温柔地', '宠爱', '吻', '糖',
    'love', 'sweet', 'heart', 'kiss', 'honey', 'baby', 'darling', 'crush', 'romance',
    'valentine', 'sugar', 'candy',
  ]),
  calm: Object.freeze([
    '晚安', '微风', '海风', '海边', '天空', '云朵', '下雨', '安静', '轻音乐', '钢琴曲',
    '纯音乐', '治愈', '慢慢', '温柔', '梦境', '呼吸', '森林', '月光', '清晨', '午后',
    '下午茶', '摇篮曲', '放松', '松弛', '白噪音', '助眠', '轻缓', '漫游', '清风', '治愈系',
    'piano', 'ambient', 'sleep', 'dream', 'soft', 'gentle', 'lullaby', 'relax', 'breeze',
    'ocean', 'rain', 'forest', 'acoustic', 'instrumental', 'calm', 'peaceful',
  ]),
  nostalgic: Object.freeze([
    '以前', '曾经', '回忆', '青春', '那年', '老歌', '旧时光', '时光', '岁月', '孤单',
    '孤独', '遗憾', '错过', '从前', '后来', '故事', '纪念', '怀旧', '同桌', '毕业',
    '车站', '老街', '故乡', '小时候', '泛黄', '灯火', '深夜', '凌晨', '寂寞', '思念',
    '往事', '旧梦', 'remember',
    'memory', 'memories', 'old', 'alone', 'lonely', 'miss', 'yesterday', 'past',
    'farewell', 'goodbye', 'childhood', 'hometown', 'dusk', 'midnight', 'nostalgic',
  ]),
  focus: Object.freeze([
    '纯音乐', '伴奏', '器乐', '学习', '专注', '工作', '写作业', '代码', '阅读', '咖啡',
    '轻快', '律动', '节奏', '电子纯', '刷题', '自习', '效率',
    'lofi', 'study', 'focus', 'coding', 'work', 'read', 'beat', 'groove', 'bgm',
    'chill', 'chillhop', 'house', 'techno', 'mixtape', 'instrumental',
  ]),
});

const TIE_PRIORITY = Object.freeze(['calm', 'sweet', 'focus', 'energetic', 'nostalgic']);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return clamp(number, 0, 1);
}

function clampIntensity(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return INTENSITY_DEFAULT;
  return clamp(Math.round(number), INTENSITY_MIN, INTENSITY_MAX);
}

function normalizeMoodId(value) {
  return MOOD_IDS.includes(value) ? value : DEFAULT_MOOD;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countKeyword(text, keyword) {
  if (!text || !keyword) return 0;
  const lower = text.toLowerCase();
  const term = keyword.toLowerCase();
  // 英文 / 数字词按边界匹配，避免 up 命中 super；中文词直接按子串匹配。
  if (/^[a-z0-9 ]+$/.test(term)) {
    const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:[^a-z0-9]|$)`, 'g');
    const matches = lower.match(pattern);
    return matches ? matches.length : 0;
  }
  let count = 0;
  let from = 0;
  while (from <= lower.length) {
    const index = lower.indexOf(term, from);
    if (index < 0) break;
    count += 1;
    from = index + term.length;
  }
  return count;
}

function scoreTextMood(text, moodId, baseWeight) {
  if (!text) return 0;
  let score = 0;
  for (const keyword of KEYWORDS[moodId] || []) {
    const hits = countKeyword(text, keyword);
    if (hits > 0) score += Math.min(2, hits) * baseWeight;
  }
  return score;
}

function audioAdjustments(audio) {
  const scores = { energetic: 0, sweet: 0, calm: 0, nostalgic: 0, focus: 0 };
  const info = audio && typeof audio === 'object' ? audio : {};
  if (info.active !== true) return scores;
  const bpm = Number(info.bpm);
  const level = clamp01(info.level);
  const bass = clamp01(info.bass);

  if (Number.isFinite(bpm) && bpm > 0) {
    if (bpm >= 125) {
      scores.energetic += 2.2;
      scores.focus += 0.9;
      scores.sweet += 0.4;
    } else if (bpm >= 100) {
      scores.focus += 1.4;
      scores.energetic += 1.0;
      scores.sweet += 0.4;
    } else if (bpm >= 70) {
      scores.focus += 0.9;
      scores.calm += 0.8;
      scores.nostalgic += 0.6;
    } else {
      scores.calm += 1.6;
      scores.nostalgic += 1.0;
    }
  }
  if (level >= 0.2) {
    scores.energetic += 1.2;
    scores.focus += 0.5;
  } else if (level > 0 && level <= 0.08) {
    scores.calm += 1.0;
    scores.nostalgic += 0.7;
  }
  if (bass >= 0.18) scores.energetic += 0.7;
  return scores;
}

function timeAdjustments(hour) {
  const scores = { energetic: 0, sweet: 0, calm: 0, nostalgic: 0, focus: 0 };
  if (!Number.isFinite(hour)) return scores;
  if (hour >= 5 && hour < 11) {
    scores.energetic += 0.6;
  } else if (hour >= 11 && hour < 18) {
    scores.sweet += 0.5;
    scores.calm += 0.3;
  } else if (hour >= 18 && hour < 23) {
    scores.nostalgic += 0.7;
  } else {
    scores.nostalgic += 1.0;
    scores.calm += 0.5;
  }
  return scores;
}

// 纯函数：根据歌曲信息与音频概况计算各氛围得分，返回最匹配的氛围与置信度。
function inferMood(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const snapshot = opts.snapshot && typeof opts.snapshot === 'object' ? opts.snapshot : {};
  const title = String(snapshot.song || '').trim();
  const artist = String(snapshot.artist || '').trim();
  const lyric = String(snapshot.lyricContext || snapshot.lyric || '').trim();
  const hour = Number.isFinite(Number(opts.hour)) ? Number(opts.hour) : null;
  const audioScores = audioAdjustments(opts.audio);
  const hourScores = timeAdjustments(hour);

  const scores = {};
  let textBest = 0;
  for (const id of MOOD_IDS) {
    const textScore =
      scoreTextMood(title, id, 2.4) +
      scoreTextMood(artist, id, 1.1) +
      scoreTextMood(lyric, id, 1.4);
    textBest = Math.max(textBest, textScore);
    scores[id] = Number((textScore + audioScores[id] + hourScores[id]).toFixed(2));
  }

  const ranked = [...MOOD_IDS].sort((a, b) => {
    if (scores[b] !== scores[a]) return scores[b] - scores[a];
    return TIE_PRIORITY.indexOf(a) - TIE_PRIORITY.indexOf(b);
  });
  const best = ranked[0] || DEFAULT_MOOD;
  const bestScore = scores[best] || 0;
  const secondScore = scores[ranked[1]] || 0;
  const audioBest = Math.max(...MOOD_IDS.map((id) => audioScores[id]));
  const source =
    textBest > 0 && bestScore >= audioBest ? 'metadata' : audioBest > 0 ? 'audio' : 'fallback';
  const confidence =
    bestScore <= 0
      ? 0.45
      : clamp(0.5 + Math.max(0, bestScore - secondScore) / 9 + Math.min(bestScore, 8) / 18, 0.45, 0.98);

  return {
    id: best,
    scores,
    textBest,
    audioBest: Number(audioBest.toFixed(2)),
    source,
    confidence: Number(confidence.toFixed(3)),
  };
}

// 按配置 / 播放状态 / 采样节拍输出给桌宠与控制条的氛围状态。
class MoodEngine {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.holdMs = Math.max(1500, Math.min(15000, Number(opts.holdMs) || HOLD_MS_DEFAULT));
    this.reset();
  }

  reset() {
    this.songKey = '';
    this.currentId = '';
    this.committedAt = 0;
    this.candidateId = '';
    this.candidateSince = 0;
    this.confidence = 0;
    this.source = 'none';
    this.bpm = 0;
    this.lastScores = null;
    this.lastOutput = this._output({ active: false, now: 0, enabled: true, intensity: INTENSITY_DEFAULT });
    return this;
  }

  _songKey(snapshot) {
    const song = String(snapshot && snapshot.song ? snapshot.song : '').trim();
    if (!song) return '';
    const artist = String(snapshot && snapshot.artist ? snapshot.artist : '').trim();
    return `${song}\u0000${artist}`;
  }

  _output(options) {
    const enabled = options.enabled !== false;
    const active = Boolean(options.active) && enabled;
    const profile = active && PROFILES[this.currentId] ? PROFILES[this.currentId] : NONE_PROFILE;
    const intensityPercent = clampIntensity(options.intensity);
    return {
      active,
      enabled,
      id: profile.id,
      label: profile.label,
      shortLabel: profile.shortLabel,
      tagline: profile.tagline,
      color: profile.color,
      accent: profile.accent,
      glow: profile.glow,
      particle: profile.particle,
      beatGain: profile.beatGain,
      intensity: active
        ? Number(((intensityPercent / 100) * (0.62 + 0.38 * this.confidence)).toFixed(3))
        : 0,
      confidence: active ? Number(this.confidence.toFixed(2)) : 0,
      bpm: active ? Math.max(0, Math.round(Number(this.bpm) || 0)) : 0,
      source: active ? this.source : 'none',
      updatedAt: Number(options.now) || 0,
    };
  }

  // 每次轮询调用；同一首歌内需要候选氛围稳定 holdMs 才切换，切歌时立即采用新氛围。
  evaluate(snapshotInput, audioInput, options = {}) {
    const snapshot = snapshotInput && typeof snapshotInput === 'object' ? snapshotInput : {};
    const opts = options && typeof options === 'object' ? options : {};
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const enabled = opts.enabled !== false;
    const intensity = clampIntensity(opts.intensity);
    const playing = snapshot.state === 'playing';
    const songKey = this._songKey(snapshot);
    const audio = audioInput && typeof audioInput === 'object' ? audioInput : {};
    if (Number.isFinite(Number(audio.bpm))) this.bpm = Math.max(0, Number(audio.bpm));

    if (!playing || !songKey) {
      this.lastOutput = this._output({ active: false, now, enabled, intensity });
      return this.lastOutput;
    }

    const hour = Number.isFinite(Number(opts.hour)) ? Number(opts.hour) : new Date(now).getHours();
    const inferred = inferMood({ snapshot, audio, hour });
    this.lastScores = inferred.scores;

    if (songKey !== this.songKey) {
      this.songKey = songKey;
      this.currentId = inferred.id;
      this.committedAt = now;
      this.candidateId = inferred.id;
      this.candidateSince = now;
      this.confidence = inferred.confidence;
      this.source = inferred.source;
    } else if (!this.currentId) {
      this.currentId = inferred.id;
      this.committedAt = now;
      this.candidateId = inferred.id;
      this.candidateSince = now;
      this.confidence = inferred.confidence;
      this.source = inferred.source;
    } else if (inferred.id !== this.currentId) {
      const currentScore = Number(this.lastScores[this.currentId]) || 0;
      const candidateScore = Number(this.lastScores[inferred.id]) || 0;
      if (candidateScore >= currentScore + 0.5) {
        if (this.candidateId !== inferred.id || !this.candidateSince) {
          this.candidateId = inferred.id;
          this.candidateSince = now;
        } else if (now - this.candidateSince >= this.holdMs) {
          this.currentId = inferred.id;
          this.committedAt = now;
          this.confidence = inferred.confidence;
          this.source = inferred.source;
        }
      } else {
        this.candidateId = this.currentId;
        this.candidateSince = now;
      }
    } else {
      this.candidateId = inferred.id;
      this.candidateSince = now;
    }

    this.lastOutput = this._output({ active: true, now, enabled, intensity });
    return this.lastOutput;
  }

  getState() {
    return this.lastOutput ? { ...this.lastOutput } : null;
  }
}

module.exports = {
  MOOD_IDS,
  DEFAULT_MOOD,
  INTENSITY_MIN,
  INTENSITY_MAX,
  INTENSITY_DEFAULT,
  PROFILES,
  clampIntensity,
  normalizeMoodId,
  inferMood,
  MoodEngine,
};
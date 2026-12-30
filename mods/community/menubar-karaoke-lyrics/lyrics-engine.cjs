'use strict';

const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  displayMode: 'single', // 'single' | 'dual'
  subLineSource: 'translation-or-next', // 'translation-or-next' | 'translation' | 'romanization' | 'next-line'
  appearance: 'auto', // 'auto' | 'light' | 'dark'
  accentMode: 'custom', // 'custom' | 'theme'
  accentColor: '#10c96f',
  unplayedLightColor: '#1d1d1f',
  unplayedDarkColor: '#f2f2f7',
  textOutline: true,
  fontSize: 13.5,
  fontWeight: 'medium', // 'regular' | 'medium' | 'semibold'
  maxWidth: 240,
  fixedWidth: false,
  iconMode: 'auto', // 'auto' | 'right-note' | 'left-note' | 'none'
  karaokeMode: 'word', // 'word' | 'smooth-line' | 'solid'
  showSongWhenIdle: true,
  whenPaused: 'dim', // 'keep' | 'dim' | 'icon'
  leftClickAction: 'menu', // 'menu' | 'toggle' | 'focus'
  offsetMs: 0,
  fps: 20,
});

const COLOR_PRESETS = Object.freeze([
  { id: 'emerald', label: '翡翠绿（经典）', color: '#10c96f' },
  { id: 'netease', label: '绯红', color: '#f04848' },
  { id: 'sky', label: '天青蓝', color: '#2ea8ff' },
  { id: 'amber', label: '琥珀金', color: '#f59e0b' },
  { id: 'violet', label: '星尘紫', color: '#a855f7' },
  { id: 'rose', label: '珊瑚粉', color: '#f45d8b' },
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(val, min, max) {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function normalizeHexColor(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const s = val.trim();
  if (HEX_COLOR_RE.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const r = s[1];
    const g = s[2];
    const b = s[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function pickEnum(val, allowed, fallback) {
  return typeof val === 'string' && allowed.includes(val) ? val : fallback;
}

function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_CONFIG.enabled,
    displayMode: pickEnum(src.displayMode, ['single', 'dual'], DEFAULT_CONFIG.displayMode),
    subLineSource: pickEnum(
      src.subLineSource,
      ['translation-or-next', 'translation', 'romanization', 'next-line'],
      DEFAULT_CONFIG.subLineSource
    ),
    appearance: pickEnum(src.appearance, ['auto', 'light', 'dark'], DEFAULT_CONFIG.appearance),
    accentMode: pickEnum(src.accentMode, ['custom', 'theme'], DEFAULT_CONFIG.accentMode),
    accentColor: normalizeHexColor(src.accentColor, DEFAULT_CONFIG.accentColor),
    unplayedLightColor: normalizeHexColor(src.unplayedLightColor, DEFAULT_CONFIG.unplayedLightColor),
    unplayedDarkColor: normalizeHexColor(src.unplayedDarkColor, DEFAULT_CONFIG.unplayedDarkColor),
    textOutline: src.textOutline !== undefined ? Boolean(src.textOutline) : DEFAULT_CONFIG.textOutline,
    fontSize: Math.round(clamp(Number(src.fontSize ?? DEFAULT_CONFIG.fontSize), 10, 16) * 2) / 2,
    fontWeight: pickEnum(src.fontWeight, ['regular', 'medium', 'semibold'], DEFAULT_CONFIG.fontWeight),
    maxWidth: Math.round(clamp(Number(src.maxWidth ?? DEFAULT_CONFIG.maxWidth), 100, 480)),
    fixedWidth: src.fixedWidth !== undefined ? Boolean(src.fixedWidth) : DEFAULT_CONFIG.fixedWidth,
    iconMode: pickEnum(
      src.iconMode,
      ['auto', 'right-note', 'left-note', 'none'],
      DEFAULT_CONFIG.iconMode
    ),
    karaokeMode: pickEnum(
      src.karaokeMode,
      ['word', 'smooth-line', 'solid'],
      DEFAULT_CONFIG.karaokeMode
    ),
    showSongWhenIdle:
      src.showSongWhenIdle !== undefined
        ? Boolean(src.showSongWhenIdle)
        : DEFAULT_CONFIG.showSongWhenIdle,
    whenPaused: pickEnum(src.whenPaused, ['keep', 'dim', 'icon'], DEFAULT_CONFIG.whenPaused),
    leftClickAction: pickEnum(
      src.leftClickAction,
      ['menu', 'toggle', 'focus'],
      DEFAULT_CONFIG.leftClickAction
    ),
    offsetMs: Math.round(clamp(Number(src.offsetMs ?? DEFAULT_CONFIG.offsetMs), -5000, 5000)),
    fps: Math.round(clamp(Number(src.fps ?? DEFAULT_CONFIG.fps), 10, 30)),
  };
}

function cleanLineText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function extractAlternate(line, role) {
  if (!line || typeof line !== 'object') return '';
  if (role === 'translation' && typeof line.translation === 'string' && line.translation.trim()) {
    return cleanLineText(line.translation);
  }
  if (role === 'romanization' && typeof line.romanization === 'string' && line.romanization.trim()) {
    return cleanLineText(line.romanization);
  }
  if (Array.isArray(line.alternateTexts)) {
    const found = line.alternateTexts.find(
      (item) => item && item.role === role && typeof item.text === 'string' && item.text.trim()
    );
    if (found) return cleanLineText(found.text);
  }
  return '';
}

function buildLineSegments(line, startTime, endTime, fullText) {
  const words = Array.isArray(line && line.words) ? line.words : [];
  const rawSegments = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (!w || typeof w !== 'object') continue;
    const syllables = Array.isArray(w.syllables) && w.syllables.length > 0 ? w.syllables : null;
    if (syllables) {
      for (let j = 0; j < syllables.length; j += 1) {
        const s = syllables[j];
        if (!s || typeof s !== 'object') continue;
        const t = typeof s.text === 'string' ? s.text : '';
        const text = s.endsWithSpace && !t.endsWith(' ') ? t + ' ' : t;
        if (!text) continue;
        const st = Number.isFinite(s.startTime) ? s.startTime : startTime;
        const et = Number.isFinite(s.endTime) ? Math.max(st, s.endTime) : Math.max(st, endTime);
        rawSegments.push({ text, startTime: st, endTime: et });
      }
    } else {
      const text = typeof w.text === 'string' ? w.text : '';
      if (!text) continue;
      const st = Number.isFinite(w.startTime) ? w.startTime : startTime;
      const et = Number.isFinite(w.endTime) ? Math.max(st, w.endTime) : Math.max(st, endTime);
      rawSegments.push({ text, startTime: st, endTime: et });
    }
  }

  if (rawSegments.length === 0) {
    return {
      text: fullText,
      segments: fullText ? [{ text: fullText, startTime, endTime }] : [],
      hasWordTiming: false,
    };
  }

  const joined = rawSegments.map((s) => s.text).join('');
  const trimmedJoined = joined.replace(/[\r\n]+/g, ' ').trim();
  const displayText = trimmedJoined || fullText;

  const segments = rawSegments.map((s) => ({
    text: s.text.replace(/[\r\n]+/g, ' '),
    startTime: s.startTime,
    endTime: s.endTime,
  }));

  while (segments.length > 0) {
    const stripped = segments[0].text.replace(/^\s+/, '');
    if (stripped.length === 0) {
      segments.shift();
    } else {
      segments[0].text = stripped;
      break;
    }
  }
  while (segments.length > 0) {
    const last = segments[segments.length - 1];
    const stripped = last.text.replace(/\s+$/, '');
    if (stripped.length === 0) {
      segments.pop();
    } else {
      last.text = stripped;
      break;
    }
  }

  if (segments.length === 0) {
    return {
      text: fullText,
      segments: fullText ? [{ text: fullText, startTime, endTime }] : [],
      hasWordTiming: false,
    };
  }

  let hasDistinctTimes = false;
  if (segments.length > 1) {
    const firstStart = segments[0].startTime;
    const firstEnd = segments[0].endTime;
    for (let i = 1; i < segments.length; i += 1) {
      if (
        Math.abs(segments[i].startTime - firstStart) > 0.005 ||
        Math.abs(segments[i].endTime - firstEnd) > 0.005
      ) {
        hasDistinctTimes = true;
        break;
      }
    }
  }

  for (let i = 0; i < segments.length; i += 1) {
    if (segments[i].endTime <= segments[i].startTime) {
      const nextStart =
        i + 1 < segments.length && segments[i + 1].startTime > segments[i].startTime
          ? segments[i + 1].startTime
          : endTime;
      segments[i].endTime = Math.max(segments[i].startTime, nextStart);
    }
  }

  const finalText = segments.map((s) => s.text).join('');
  return {
    text: finalText || displayText,
    segments,
    hasWordTiming: hasDistinctTimes,
  };
}

function compactLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return [];
  const out = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    if (!line || typeof line !== 'object') continue;
    const fullText = cleanLineText(line.fullText);
    const startTime = Number.isFinite(line.startTime) ? line.startTime : 0;
    const endTime = Number.isFinite(line.endTime) ? Math.max(startTime, line.endTime) : startTime;
    const renderEndRaw = line.renderHints && line.renderHints.renderEndTime;
    const renderEndTime = Number.isFinite(renderEndRaw)
      ? Math.max(endTime, renderEndRaw)
      : endTime;

    const built = buildLineSegments(line, startTime, endTime, fullText);
    if (!built.text) continue;

    out.push({
      startTime,
      endTime,
      renderEndTime,
      fullText: built.text,
      translation: extractAlternate(line, 'translation'),
      romanization: extractAlternate(line, 'romanization'),
      segments: built.segments,
      hasWordTiming: built.hasWordTiming,
    });
  }

  out.sort((a, b) => a.startTime - b.startTime);

  for (let i = 0; i < out.length; i += 1) {
    const cur = out[i];
    if (cur.endTime <= cur.startTime) {
      const next = out[i + 1];
      const inferred = next && next.startTime > cur.startTime ? next.startTime : cur.startTime + 4;
      cur.endTime = inferred;
      if (cur.renderEndTime < inferred) cur.renderEndTime = inferred;
      if (cur.segments.length === 1 && cur.segments[0].endTime <= cur.segments[0].startTime) {
        cur.segments[0].endTime = inferred;
      }
    }
  }

  return out;
}

function compactSong(song) {
  if (!song || typeof song !== 'object') return null;
  const title = typeof song.title === 'string' ? song.title.trim() : '';
  const artist = typeof song.artist === 'string' ? song.artist.trim() : '';
  const album = typeof song.album === 'string' ? song.album.trim() : '';
  if (!title && !artist) return null;
  return {
    id: song.id != null ? String(song.id) : null,
    source: typeof song.source === 'string' ? song.source : null,
    title,
    artist,
    album,
  };
}

function songIdentity(song) {
  if (!song) return '';
  if (song.id) return `${song.source || ''}:${song.id}`;
  return `${song.title || ''}::${song.artist || ''}`;
}

function formatSongLabel(song) {
  if (!song) return '';
  if (song.title && song.artist) return `${song.title} - ${song.artist}`;
  return song.title || song.artist || '';
}

function getEffectivePosition(playback, nowMs) {
  if (!playback) return 0;
  const basePos = Number.isFinite(playback.position) ? playback.position : 0;
  if (playback.state === 'playing' && Number.isFinite(playback.capturedAt)) {
    const elapsedSec = Math.max(0, (nowMs - playback.capturedAt) / 1000);
    const advanced = basePos + elapsedSec;
    if (Number.isFinite(playback.duration) && playback.duration > 0) {
      return Math.min(playback.duration, advanced);
    }
    return advanced;
  }
  return Math.max(0, basePos);
}

function computeLineProgress(line, lyricTime, karaokeMode) {
  if (!line || !line.fullText) {
    return { mode: 'solid', activeSegIndex: 0, activeSegFrac: 0, lineRatio: 0 };
  }
  if (karaokeMode === 'solid') {
    const started = lyricTime >= line.startTime;
    return {
      mode: 'solid',
      activeSegIndex: started ? line.segments.length : 0,
      activeSegFrac: 0,
      lineRatio: started ? 1 : 0,
    };
  }

  const lineDur = Math.max(0.05, line.endTime - line.startTime);
  const lineRatio = clamp((lyricTime - line.startTime) / lineDur, 0, 1);

  if (karaokeMode === 'smooth-line' || !line.hasWordTiming || line.segments.length <= 1) {
    return {
      mode: 'ratio',
      activeSegIndex: 0,
      activeSegFrac: 0,
      lineRatio,
    };
  }

  const segs = line.segments;
  if (lyricTime <= segs[0].startTime) {
    return { mode: 'segments', activeSegIndex: 0, activeSegFrac: 0, lineRatio: 0 };
  }

  let completedCount = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const seg = segs[i];
    if (lyricTime >= seg.endTime) {
      completedCount = i + 1;
    } else if (lyricTime >= seg.startTime) {
      const segDur = Math.max(0.001, seg.endTime - seg.startTime);
      const frac = clamp((lyricTime - seg.startTime) / segDur, 0, 1);
      return {
        mode: 'segments',
        activeSegIndex: i,
        activeSegFrac: frac,
        lineRatio,
      };
    } else {
      return {
        mode: 'segments',
        activeSegIndex: completedCount,
        activeSegFrac: 0,
        lineRatio,
      };
    }
  }

  return {
    mode: 'segments',
    activeSegIndex: segs.length,
    activeSegFrac: 0,
    lineRatio: 1,
  };
}

function resolveSubLine(lines, lineIndex, config) {
  if (config.displayMode !== 'dual') return '';
  const cur = lineIndex >= 0 ? lines[lineIndex] : null;
  const next = lineIndex >= 0 && lineIndex + 1 < lines.length ? lines[lineIndex + 1] : null;

  if (config.subLineSource === 'translation') {
    return cur ? cur.translation || '' : '';
  }
  if (config.subLineSource === 'romanization') {
    return cur ? cur.romanization || '' : '';
  }
  if (config.subLineSource === 'next-line') {
    return next ? next.fullText : '';
  }
  if (cur && cur.translation) return cur.translation;
  if (cur && cur.romanization) return cur.romanization;
  return next ? next.fullText : '';
}

function resolveActiveLine(lines, lyricTime) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { status: 'empty', index: -1, line: null };
  }

  let strictIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (l.startTime <= lyricTime && lyricTime <= l.endTime) {
      strictIdx = i;
    } else if (l.startTime > lyricTime) {
      break;
    }
  }
  if (strictIdx >= 0) {
    return { status: 'active', index: strictIdx, line: lines[strictIdx] };
  }

  let holdIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (l.startTime <= lyricTime && lyricTime <= l.renderEndTime) {
      holdIdx = i;
    } else if (l.startTime > lyricTime) {
      break;
    }
  }
  if (holdIdx >= 0) {
    const next = lines[holdIdx + 1];
    if (next && next.startTime - lyricTime <= 0.6) {
      return { status: 'preview-next', index: holdIdx + 1, line: next };
    }
    return { status: 'hold', index: holdIdx, line: lines[holdIdx] };
  }

  if (lyricTime < lines[0].startTime) {
    if (lines[0].startTime - lyricTime <= 1.2) {
      return { status: 'preview-next', index: 0, line: lines[0] };
    }
    return { status: 'intro', index: -1, line: null, nextIndex: 0 };
  }

  let prevIdx = -1;
  let nextIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].startTime <= lyricTime) {
      prevIdx = i;
    } else {
      nextIdx = i;
      break;
    }
  }

  if (nextIdx >= 0) {
    const nextLine = lines[nextIdx];
    const prevLine = prevIdx >= 0 ? lines[prevIdx] : null;
    if (nextLine.startTime - lyricTime <= 1.2) {
      return { status: 'preview-next', index: nextIdx, line: nextLine };
    }
    const gap = prevLine ? nextLine.startTime - prevLine.endTime : nextLine.startTime;
    if (prevLine && gap <= 6.0) {
      return { status: 'gap-hold', index: prevIdx, line: prevLine };
    }
    return { status: 'interlude', index: prevIdx, line: prevLine, nextIndex: nextIdx };
  }

  const lastLine = lines[lines.length - 1];
  if (lyricTime - lastLine.renderEndTime <= 4.0) {
    return { status: 'gap-hold', index: lines.length - 1, line: lastLine };
  }
  return { status: 'outro', index: lines.length - 1, line: lastLine };
}

function resolveColors(config, systemDark, themeAccentColor) {
  const isDark =
    config.appearance === 'dark' || (config.appearance === 'auto' && Boolean(systemDark));
  const unplayedColor = isDark ? config.unplayedDarkColor : config.unplayedLightColor;

  let accentColor = config.accentColor;
  if (config.accentMode === 'theme' && typeof themeAccentColor === 'string') {
    accentColor = normalizeHexColor(themeAccentColor, config.accentColor);
  }

  return {
    isDark,
    accentColor,
    unplayedColor,
    subColor: isDark ? 'rgba(242, 242, 247, 0.72)' : 'rgba(29, 29, 31, 0.68)',
  };
}

function resolveLyricFrame(playback, nowMs, config, env = {}) {
  const cfg = normalizeConfig(config);
  const colors = resolveColors(cfg, env.systemDark, playback && playback.themeAccentColor);

  if (!cfg.enabled) {
    return {
      kind: 'icon-only',
      reason: 'disabled',
      isDark: colors.isDark,
      paused: true,
      accentColor: colors.accentColor,
      unplayedColor: colors.unplayedColor,
      subColor: colors.subColor,
      config: cfg,
    };
  }

  const state = (playback && playback.state) || 'stopped';
  const song = playback && playback.song ? playback.song : null;
  const lines = Array.isArray(playback && playback.lines) ? playback.lines : [];

  if (!song || state === 'stopped') {
    return {
      kind: 'icon-only',
      reason: 'stopped',
      isDark: colors.isDark,
      paused: true,
      accentColor: colors.accentColor,
      unplayedColor: colors.unplayedColor,
      subColor: colors.subColor,
      config: cfg,
    };
  }

  const paused = state !== 'playing';
  if (paused && cfg.whenPaused === 'icon') {
    return {
      kind: 'icon-only',
      reason: 'paused-icon',
      isDark: colors.isDark,
      paused: true,
      accentColor: colors.accentColor,
      unplayedColor: colors.unplayedColor,
      subColor: colors.subColor,
      config: cfg,
    };
  }

  const posSec = getEffectivePosition(playback, nowMs);
  const lyricTime = posSec + cfg.offsetMs / 1000;
  const match = resolveActiveLine(lines, lyricTime);
  const songLabel = formatSongLabel(song);

  if (
    match.status === 'empty' ||
    match.status === 'intro' ||
    match.status === 'interlude' ||
    match.status === 'outro'
  ) {
    if (cfg.showSongWhenIdle && songLabel) {
      const nextSub =
        cfg.displayMode === 'dual' &&
        Number.isInteger(match.nextIndex) &&
        lines[match.nextIndex]
          ? lines[match.nextIndex].fullText
          : '';
      return {
        kind: 'song-info',
        reason: match.status,
        text: songLabel,
        subText: nextSub,
        paused,
        dimmed: paused && cfg.whenPaused === 'dim',
        isDark: colors.isDark,
        accentColor: colors.accentColor,
        unplayedColor: colors.unplayedColor,
        subColor: colors.subColor,
        config: cfg,
      };
    }

    if (match.line) {
      const progress = computeLineProgress(match.line, lyricTime, cfg.karaokeMode);
      return {
        kind: 'lyric',
        reason: match.status,
        lineIndex: match.index,
        text: match.line.fullText,
        segments: match.line.segments,
        progress,
        subText: resolveSubLine(lines, match.index, cfg),
        paused,
        dimmed: paused && cfg.whenPaused === 'dim',
        isDark: colors.isDark,
        accentColor: colors.accentColor,
        unplayedColor: colors.unplayedColor,
        subColor: colors.subColor,
        config: cfg,
      };
    }

    return {
      kind: 'icon-only',
      reason: 'no-lyrics',
      isDark: colors.isDark,
      paused,
      accentColor: colors.accentColor,
      unplayedColor: colors.unplayedColor,
      subColor: colors.subColor,
      config: cfg,
    };
  }

  const line = match.line;
  const progress =
    match.status === 'preview-next'
      ? { mode: 'solid', activeSegIndex: 0, activeSegFrac: 0, lineRatio: 0 }
      : computeLineProgress(line, lyricTime, cfg.karaokeMode);

  return {
    kind: 'lyric',
    reason: match.status,
    lineIndex: match.index,
    text: line.fullText,
    segments: line.segments,
    progress,
    subText: resolveSubLine(lines, match.index, cfg),
    paused,
    dimmed: paused && cfg.whenPaused === 'dim',
    isDark: colors.isDark,
    accentColor: colors.accentColor,
    unplayedColor: colors.unplayedColor,
    subColor: colors.subColor,
    config: cfg,
  };
}

module.exports = {
  DEFAULT_CONFIG,
  COLOR_PRESETS,
  normalizeConfig,
  normalizeHexColor,
  compactLines,
  compactSong,
  songIdentity,
  formatSongLabel,
  getEffectivePosition,
  computeLineProgress,
  resolveActiveLine,
  resolveSubLine,
  resolveColors,
  resolveLyricFrame,
};

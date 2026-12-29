'use strict';

// 桌面宠物 · 听歌陪伴统计与周报。
// 本地保存每日聚合数据（保留 90 天）与累计数值；只统计 Folia 实际处于 playing 的时间。

const { readJsonFile, writeJsonFile } = require('./json-store.cjs');

const LISTENING_FILE = 'listening.json';
const LISTENING_VERSION = 1;
const RETENTION_DAYS = 90;
const MAX_WEEKS_BACK = 12;
const MAX_SONGS_PER_DAY = 80;
const MAX_ARTISTS_PER_DAY = 40;
const SESSION_GAP_MS = 30000;
const MAX_TICK_MS = 1500;
const DAY_MS = 24 * 60 * 60 * 1000;

function toMs(value, fallback = Date.now()) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function dateKey(now = Date.now()) {
  const date = new Date(toMs(now));
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isValidDateKey(value) {
  const text = String(value || '');
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function dateFromKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

function daysBetweenKeys(fromKey, toKey) {
  const from = dateFromKey(fromKey);
  const to = dateFromKey(toKey);
  if (!from || !to) return NaN;
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

function startOfWeekDate(now = Date.now(), weekOffset = 0) {
  const date = new Date(toMs(now));
  date.setHours(0, 0, 0, 0);
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset + weekOffset * 7);
  return date;
}

function clampNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback;
}

function clampText(value, maxLength) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return text.slice(0, maxLength);
}

function trackKey(title, artist) {
  return `${title}\u0000${artist}`;
}

function emptyDay(date) {
  return {
    date,
    ms: 0,
    plays: 0,
    pauses: 0,
    skips: 0,
    longestSessionMs: 0,
    hours: new Array(24).fill(0),
    songs: [],
    artists: [],
  };
}

function sanitizeTrack(input) {
  if (!input || typeof input !== 'object') return null;
  const title = clampText(input.title, 120);
  if (!title) return null;
  const artist = clampText(input.artist, 100);
  const ms = Math.max(0, Math.round(Number(input.ms) || 0));
  const plays = Math.max(0, Math.floor(Number(input.plays) || 0));
  if (ms <= 0 && plays <= 0) return null;
  return { title, artist, ms, plays };
}

function mergeTracks(list) {
  const map = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const track = sanitizeTrack(item);
    if (!track) continue;
    const key = trackKey(track.title, track.artist);
    const existing = map.get(key);
    if (existing) {
      existing.ms += track.ms;
      existing.plays += track.plays;
    } else {
      map.set(key, track);
    }
  }
  return [...map.values()]
    .sort((a, b) => b.ms - a.ms || b.plays - a.plays || a.title.localeCompare(b.title))
    .slice(0, MAX_SONGS_PER_DAY);
}

function sanitizeArtist(input) {
  if (!input || typeof input !== 'object') return null;
  const name = clampText(input.name, 100);
  if (!name) return null;
  const ms = Math.max(0, Math.round(Number(input.ms) || 0));
  const plays = Math.max(0, Math.floor(Number(input.plays) || 0));
  if (ms <= 0 && plays <= 0) return null;
  return { name, ms, plays };
}

function mergeArtists(list) {
  const map = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const artist = sanitizeArtist(item);
    if (!artist) continue;
    const key = artist.name;
    const existing = map.get(key);
    if (existing) {
      existing.ms += artist.ms;
      existing.plays += artist.plays;
    } else {
      map.set(key, artist);
    }
  }
  return [...map.values()]
    .sort((a, b) => b.ms - a.ms || b.plays - a.plays || a.name.localeCompare(b.name))
    .slice(0, MAX_ARTISTS_PER_DAY);
}

function sanitizeDay(input, date) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const hours = new Array(24).fill(0);
  if (Array.isArray(source.hours)) {
    for (let index = 0; index < 24; index += 1) {
      hours[index] = Math.max(0, Math.round(Number(source.hours[index]) || 0));
    }
  }
  return {
    date,
    ms: Math.max(0, Math.round(Number(source.ms) || 0)),
    plays: Math.max(0, Math.floor(Number(source.plays) || 0)),
    pauses: Math.max(0, Math.floor(Number(source.pauses) || 0)),
    skips: Math.max(0, Math.floor(Number(source.skips) || 0)),
    longestSessionMs: Math.max(0, Math.round(Number(source.longestSessionMs) || 0)),
    hours,
    songs: mergeTracks(source.songs),
    artists: mergeArtists(source.artists),
  };
}

function defaultListeningStats(now = Date.now()) {
  const time = toMs(now);
  return {
    version: LISTENING_VERSION,
    createdAt: time,
    updatedAt: time,
    lifetimeMs: 0,
    lifetimePlays: 0,
    lifetimePauses: 0,
    lifetimeSkips: 0,
    lifetimeDays: 0,
    days: {},
  };
}

function sanitizeListeningStats(input, now = Date.now()) {
  const time = toMs(now);
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const rawDays = source.days && typeof source.days === 'object' && !Array.isArray(source.days)
    ? source.days
    : {};
  const todayKey = dateKey(time);
  const days = {};
  const keys = Object.keys(rawDays)
    .filter(isValidDateKey)
    .sort();
  for (const key of keys) {
    const diff = daysBetweenKeys(key, todayKey);
    if (!Number.isFinite(diff) || diff < 0 || diff >= RETENTION_DAYS) continue;
    days[key] = sanitizeDay(rawDays[key], key);
  }

  let daysMs = 0;
  let daysPlays = 0;
  let daysPauses = 0;
  let daysSkips = 0;
  let listeningDays = 0;
  for (const day of Object.values(days)) {
    daysMs += day.ms;
    daysPlays += day.plays;
    daysPauses += day.pauses;
    daysSkips += day.skips;
    if (day.ms > 0) listeningDays += 1;
  }

  const fallbackMs = clampNumber(source.lifetimeMs, daysMs);
  const fallbackPlays = clampNumber(source.lifetimePlays, daysPlays);
  const fallbackPauses = clampNumber(source.lifetimePauses, daysPauses);
  const fallbackSkips = clampNumber(source.lifetimeSkips, daysSkips);
  const fallbackDays = clampNumber(source.lifetimeDays, listeningDays);

  return {
    version: LISTENING_VERSION,
    createdAt: toMs(source.createdAt, time),
    updatedAt: toMs(source.updatedAt, time),
    lifetimeMs: Math.max(fallbackMs, daysMs),
    lifetimePlays: Math.max(fallbackPlays, daysPlays),
    lifetimePauses: Math.max(fallbackPauses, daysPauses),
    lifetimeSkips: Math.max(fallbackSkips, daysSkips),
    lifetimeDays: Math.max(fallbackDays, listeningDays),
    days,
  };
}

function loadListeningStats(dataDir, now = Date.now()) {
  const fallback = defaultListeningStats(now);
  if (!dataDir) return fallback;
  const stored = readJsonFile(dataDir, LISTENING_FILE);
  return stored === undefined ? fallback : sanitizeListeningStats(stored, now);
}

function saveListeningStats(dataDir, stats, now = Date.now()) {
  const safe = sanitizeListeningStats(stats, now);
  if (!dataDir) return safe;
  const ordered = {
    ...safe,
    days: Object.fromEntries(
      Object.keys(safe.days)
        .sort()
        .map((key) => [key, safe.days[key]]),
    ),
  };
  writeJsonFile(dataDir, LISTENING_FILE, ordered);
  return ordered;
}

function ensureDay(stats, date) {
  if (!stats.days[date]) stats.days[date] = emptyDay(date);
  return stats.days[date];
}

function bumpTrack(day, title, artist, addMs, addPlays) {
  const safeTitle = clampText(title, 120);
  if (!safeTitle) return;
  const safeArtist = clampText(artist, 100);
  const key = trackKey(safeTitle, safeArtist);
  let track = day.songs.find((item) => trackKey(item.title, item.artist) === key);
  if (!track) {
    track = { title: safeTitle, artist: safeArtist, ms: 0, plays: 0 };
    day.songs.push(track);
  }
  track.ms += Math.max(0, Math.round(addMs || 0));
  track.plays += Math.max(0, Math.floor(addPlays || 0));
  if (day.songs.length > MAX_SONGS_PER_DAY * 2) day.songs = mergeTracks(day.songs);
}

function bumpArtist(day, artist, addMs, addPlays) {
  const safeName = clampText(artist, 100);
  if (!safeName) return;
  let item = day.artists.find((entry) => entry.name === safeName);
  if (!item) {
    item = { name: safeName, ms: 0, plays: 0 };
    day.artists.push(item);
  }
  item.ms += Math.max(0, Math.round(addMs || 0));
  item.plays += Math.max(0, Math.floor(addPlays || 0));
  if (day.artists.length > MAX_ARTISTS_PER_DAY * 2) day.artists = mergeArtists(day.artists);
}

function normalizeSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return { available: false, state: 'stopped', title: '', artist: '', position: 0, duration: 0 };
  }
  const state = ['playing', 'paused', 'stopped'].includes(snapshot.state) ? snapshot.state : 'stopped';
  const available = snapshot.available !== false;
  const title = clampText(snapshot.song, 120);
  const artist = clampText(snapshot.artist, 100);
  // Folia 播放快照中的 position / duration 单位是秒，统一换算成毫秒再参与重播与切歌判断。
  const position = Math.max(0, Math.round((Number(snapshot.position) || 0) * 1000));
  const duration = Math.max(0, Math.round((Number(snapshot.duration) || 0) * 1000));
  return { available, state, title, artist, position, duration };
}

class ListeningTracker {
  constructor(options = {}) {
    this.stats = sanitizeListeningStats(options.stats, options.now);
    this.lastTickAt = null;
    this.lastState = 'stopped';
    this.lastSongKey = '';
    this.lastPosition = 0;
    this.lastDuration = 0;
    this.sessionMs = 0;
    this.sessionLastAt = 0;
  }

  observe(snapshot, now = Date.now()) {
    const time = toMs(now);
    const info = normalizeSnapshot(snapshot);
    const playing = info.available && info.state === 'playing' && Boolean(info.title);
    const key = info.title ? trackKey(info.title, info.artist) : '';
    const previousState = this.lastState;
    const previousKey = this.lastSongKey;
    let delta = 0;
    if (this.lastTickAt != null) {
      delta = Math.max(0, Math.min(time - this.lastTickAt, MAX_TICK_MS));
    }
    this.lastTickAt = time;
    let changed = false;

    if (playing) {
      const day = ensureDay(this.stats, dateKey(time));
      const isNewSong = key !== previousKey;
      const isReplay =
        !isNewSong &&
        Boolean(previousKey) &&
        this.lastPosition > 5000 &&
        info.position >= 0 &&
        info.position < 1500 &&
        info.duration > 0;

      if (isNewSong || isReplay) {
        day.plays += 1;
        this.stats.lifetimePlays += 1;
        bumpTrack(day, info.title, info.artist, 0, 1);
        bumpArtist(day, info.artist, 0, 1);
        if (
          isNewSong &&
          previousKey &&
          (previousState === 'playing' || previousState === 'paused')
        ) {
          const reachedEnd =
            this.lastDuration > 0 && this.lastPosition >= this.lastDuration * 0.85;
          if (!reachedEnd) {
            day.skips += 1;
            this.stats.lifetimeSkips += 1;
          }
        }
        changed = true;
      }

      if (delta > 0) {
        const beforeDayMs = day.ms;
        day.ms += delta;
        this.stats.lifetimeMs += delta;
        const hour = new Date(time).getHours();
        day.hours[hour] += delta;
        bumpTrack(day, info.title, info.artist, delta, 0);
        bumpArtist(day, info.artist, delta, 0);
        if (beforeDayMs <= 0) this.stats.lifetimeDays += 1;
        changed = true;
      }

      if (this.sessionLastAt > 0 && time - this.sessionLastAt <= SESSION_GAP_MS) {
        this.sessionMs += delta;
      } else {
        this.sessionMs = delta;
      }
      this.sessionLastAt = time;
      if (this.sessionMs > day.longestSessionMs) {
        day.longestSessionMs = Math.round(this.sessionMs);
        changed = true;
      }

      this.lastSongKey = key;
      this.lastPosition = info.position;
      this.lastDuration = info.duration;
    } else {
      if (previousState === 'playing' && info.state === 'paused') {
        const day = ensureDay(this.stats, dateKey(time));
        day.pauses += 1;
        this.stats.lifetimePauses += 1;
        changed = true;
      }
      if (this.sessionLastAt > 0 && time - this.sessionLastAt > SESSION_GAP_MS) {
        this.sessionMs = 0;
        this.sessionLastAt = 0;
      }
    }

    this.lastState = info.state;
    if (changed) this.stats.updatedAt = time;
    return { changed, playing };
  }
}

function sortTracks(list) {
  return [...list].sort((a, b) => b.ms - a.ms || b.plays - a.plays || a.title.localeCompare(b.title));
}

function sortArtists(list) {
  return [...list].sort((a, b) => b.ms - a.ms || b.plays - a.plays || a.name.localeCompare(b.name));
}

function mergeWeekSongs(days) {
  const map = new Map();
  for (const day of days) {
    if (!day) continue;
    for (const track of day.songs) {
      const key = trackKey(track.title, track.artist);
      const existing = map.get(key);
      if (existing) {
        existing.ms += track.ms;
        existing.plays += track.plays;
      } else {
        map.set(key, { ...track });
      }
    }
  }
  return [...map.values()];
}

function mergeWeekArtists(days) {
  const map = new Map();
  for (const day of days) {
    if (!day) continue;
    for (const artist of day.artists) {
      const existing = map.get(artist.name);
      if (existing) {
        existing.ms += artist.ms;
        existing.plays += artist.plays;
      } else {
        map.set(artist.name, { ...artist });
      }
    }
  }
  return [...map.values()];
}

function todaySummary(day, date) {
  if (!day) {
    return {
      date,
      ms: 0,
      plays: 0,
      uniqueSongs: 0,
      longestSessionMs: 0,
      topSong: null,
    };
  }
  const tracks = sortTracks(day.songs);
  return {
    date,
    ms: day.ms,
    plays: day.plays,
    uniqueSongs: day.songs.filter((item) => item.ms > 0 || item.plays > 0).length,
    longestSessionMs: day.longestSessionMs,
    topSong: tracks[0] || null,
  };
}

function formatRangeLabel(start, end) {
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();
  const startMonth = start.getMonth() + 1;
  const startDay = start.getDate();
  const endMonth = end.getMonth() + 1;
  const endDay = end.getDate();
  if (startYear === endYear) {
    return `${startYear}年${startMonth}月${startDay}日 - ${endMonth}月${endDay}日`;
  }
  return `${startYear}年${startMonth}月${startDay}日 - ${endYear}年${endMonth}月${endDay}日`;
}

function buildListeningReport(stats, options = {}) {
  const now = toMs(options.now);
  const safe = sanitizeListeningStats(stats, now);
  let offset = Math.round(Number(options.weekOffset) || 0);
  if (offset > 0) offset = 0;
  if (offset < -MAX_WEEKS_BACK) offset = -MAX_WEEKS_BACK;

  const todayKey = dateKey(now);
  const weekStartDate = startOfWeekDate(now, offset);
  const weekDates = [];
  for (let index = 0; index < 7; index += 1) {
    weekDates.push(dateKey(addDays(weekStartDate, index).getTime()));
  }
  const weekEndDate = addDays(weekStartDate, 6);
  const dayBuckets = weekDates.map((date) => safe.days[date] || null);
  const hours = new Array(24).fill(0);
  let totalMs = 0;
  let plays = 0;
  let pauses = 0;
  let skips = 0;
  let activeDays = 0;
  let longestSessionMs = 0;
  for (const day of dayBuckets) {
    if (!day) continue;
    totalMs += day.ms;
    plays += day.plays;
    pauses += day.pauses;
    skips += day.skips;
    if (day.ms > 0) activeDays += 1;
    if (day.longestSessionMs > longestSessionMs) longestSessionMs = day.longestSessionMs;
    for (let hour = 0; hour < 24; hour += 1) hours[hour] += day.hours[hour] || 0;
  }

  const weekSongs = sortTracks(mergeWeekSongs(dayBuckets));
  const weekArtists = sortArtists(mergeWeekArtists(dayBuckets));
  let peakHour = null;
  let peakHourMs = 0;
  for (let hour = 0; hour < 24; hour += 1) {
    if (hours[hour] > peakHourMs) {
      peakHourMs = hours[hour];
      peakHour = hour;
    }
  }

  const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const weekDays = weekDates.map((date, index) => {
    const day = dayBuckets[index];
    return {
      date,
      weekday: weekdays[index],
      ms: day ? day.ms : 0,
      plays: day ? day.plays : 0,
      isToday: date === todayKey,
      isFuture: date > todayKey,
    };
  });

  const earliestKey = Object.keys(safe.days).sort()[0] || '';
  const weekStartKey = weekDates[0];
  const canPrev =
    offset > -MAX_WEEKS_BACK && Boolean(earliestKey) && earliestKey < weekStartKey;
  const relativeLabel =
    offset === 0 ? '本周' : offset === -1 ? '上周' : `${Math.abs(offset)} 周前`;

  return {
    generatedAt: now,
    weekOffset: offset,
    relativeLabel,
    weekStart: weekStartKey,
    weekEnd: weekDates[6],
    rangeLabel: formatRangeLabel(weekStartDate, weekEndDate),
    canPrev,
    canNext: offset < 0,
    today: todaySummary(safe.days[todayKey], todayKey),
    week: {
      totalMs,
      plays,
      pauses,
      skips,
      activeDays,
      averageActiveDayMs: activeDays > 0 ? Math.round(totalMs / activeDays) : 0,
      uniqueSongs: weekSongs.length,
      uniqueArtists: weekArtists.length,
      longestSessionMs,
      peakHour,
      peakHourMs,
      topSongs: weekSongs.slice(0, 5),
      topArtists: weekArtists.slice(0, 5),
      days: weekDays,
    },
    allTime: {
      ms: safe.lifetimeMs,
      plays: safe.lifetimePlays,
      pauses: safe.lifetimePauses,
      skips: safe.lifetimeSkips,
      listeningDays: safe.lifetimeDays,
      firstDate: earliestKey || todayKey,
    },
  };
}

module.exports = {
  dateKey,
  defaultListeningStats,
  sanitizeListeningStats,
  loadListeningStats,
  saveListeningStats,
  ListeningTracker,
  buildListeningReport,
};
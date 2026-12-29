'use strict';

// 桌面宠物：本地陪伴档案。
// 只记录最近见面日期与按本地自然日累计的陪伴天数；旧的等级、经验、互动次数会在读取时自动丢弃。
// v0.9.5 起喝水 / 久坐提醒事件已移除；0.9.10 精简批进一步移除成长等级与点击统计。

const { readJsonFile, writeJsonFile } = require('./json-store.cjs');

const GROWTH_FILE = 'growth.json';
const GROWTH_VERSION = 2;

function toMs(value, fallback = Date.now()) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback;
}

function dateKey(now = Date.now()) {
  const date = new Date(toMs(now));
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function defaultGrowth(now = Date.now()) {
  const time = toMs(now);
  return {
    version: GROWTH_VERSION,
    lastSeenDate: dateKey(time),
    companionDays: 1,
  };
}

function sanitizeGrowth(input, now = Date.now()) {
  const time = toMs(now);
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const lastSeenDate = /^\d{4}-\d{2}-\d{2}$/.test(String(source.lastSeenDate || ''))
    ? String(source.lastSeenDate)
    : dateKey(time);
  return {
    version: GROWTH_VERSION,
    lastSeenDate,
    companionDays: Math.max(1, Math.floor(Number(source.companionDays) || 1)),
  };
}

// 同一个本地自然日只累计一次；Folia 跨午夜运行也由主进程定时调用。
function touchDay(state, now = Date.now()) {
  const today = dateKey(now);
  // 已经是今天时直接返回原对象，主进程的 60 秒定时检查才能用引用判断是否变化。
  if (state && typeof state === 'object' && state.lastSeenDate === today) return state;
  const base = sanitizeGrowth(state, now);
  if (base.lastSeenDate === today) return base;
  return {
    ...base,
    lastSeenDate: today,
    companionDays: base.companionDays + 1,
  };
}

function companionSummary(state, now = Date.now()) {
  const safe = sanitizeGrowth(state, now);
  return {
    companionDays: safe.companionDays,
    label: `陪伴第 ${safe.companionDays} 天`,
  };
}

function loadGrowth(dataDir, now = Date.now()) {
  const fallback = defaultGrowth(now);
  if (!dataDir) return fallback;
  const stored = readJsonFile(dataDir, GROWTH_FILE);
  return stored === undefined ? fallback : sanitizeGrowth(stored, now);
}

function saveGrowth(dataDir, state, now = Date.now()) {
  const safe = sanitizeGrowth(state, now);
  if (!dataDir) return safe;
  writeJsonFile(dataDir, GROWTH_FILE, safe);
  return safe;
}

module.exports = {
  GROWTH_FILE,
  GROWTH_VERSION,
  dateKey,
  defaultGrowth,
  sanitizeGrowth,
  touchDay,
  companionSummary,
  loadGrowth,
  saveGrowth,
};
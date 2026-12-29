'use strict';

// 桌面宠物 · 封面与网易云详情地址白名单。
// README / MARKET 声明的联网范围只有 https://music.163.com/ 与 https://*.126.net/：
// - 歌曲详情接口仅允许 music.163.com；
// - 封面图片仅允许 *.126.net（含 126.net 本身），不允许任意 HTTP(S) 地址、凭据、非标准端口与 URL 片段。
// 封面接口历史上会返回 http://*.126.net 链接，因此在确认主机合规后升级为 https 再请求。

const NETEASE_DETAIL_HOST = 'music.163.com';
const NETEASE_COVER_APEX = '126.net';
const NETEASE_COVER_SUFFIX = '.126.net';
const MAX_URL_LENGTH = 2048;

function isAllowedHost(hostname, kind) {
  if (!hostname || hostname.endsWith('.')) return false;
  if (kind === 'detail') return hostname === NETEASE_DETAIL_HOST;
  return hostname === NETEASE_COVER_APEX || hostname.endsWith(NETEASE_COVER_SUFFIX);
}

function normalizeAllowedUrl(value, kind) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > MAX_URL_LENGTH) return '';
  if (/[\s\u0000-\u001f\u007f]/.test(raw)) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (parsed.username || parsed.password) return '';
  if (parsed.port) return '';
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
  if (!isAllowedHost(parsed.hostname, kind)) return '';
  if (parsed.protocol === 'http:') {
    if (kind === 'detail') return '';
    parsed.protocol = 'https:';
  }
  parsed.hash = '';
  return parsed.toString();
}

function normalizeCoverImageUrl(value) {
  return normalizeAllowedUrl(value, 'cover');
}

function normalizeNeteaseDetailUrl(value) {
  return normalizeAllowedUrl(value, 'detail');
}

module.exports = {
  NETEASE_DETAIL_HOST,
  NETEASE_COVER_SUFFIX,
  normalizeCoverImageUrl,
  normalizeNeteaseDetailUrl,
};
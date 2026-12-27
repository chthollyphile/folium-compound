'use strict';
// Escolhe o video certo entre os resultados da busca do YouTube.
// Funcoes puras: nada de rede aqui.

const MODES = {
  mv: {
    suffix: 'official MV',
    want: /\bm\s?\/?\s?v\b|music video|official video|video ?clipe?|clipe oficial|v[ií]deo oficial|뮤직\s?비디오|ミュージックビデオ/i,
    bonus: 24,
    avoid: /performance|dance practice|choreograph|\bstage\b|\blive\b|dance clip|visuali[sz]er|lyric video|music ?bank|inkigayo|music ?core|countdown/i,
    penalty: 22,
    duration: 'song'
  },
  perf: {
    suffix: 'performance video',
    want: /performance (video|movie|film|ver)|dance performance|special (dance )?clip|퍼포먼스/i,
    bonus: 28,
    also: /music ?bank|inkigayo|music ?core|m ?countdown|\bstage\b/i,
    avoid: /\bm\/?v\b|music video|official video|dance practice/i,
    penalty: 12,
    duration: 'loose'
  },
  studio: {
    suffix: 'studio choom dance practice',
    want: /studio choom|스튜디오 춤|dance practice|choreograph|안무|be original/i,
    bonus: 28,
    also: /performance video|dance performance|special dance/i,
    avoid: /\bm\/?v\b|music video|official video/i,
    penalty: 12,
    duration: 'loose'
  },
  live: {
    suffix: 'live stage',
    want: /\blive\b|\bstage\b|ao vivo|music ?bank|inkigayo|music ?core|m ?countdown|concert|tiny desk|무대/i,
    bonus: 28,
    avoid: /\bm\/?v\b|music video|official video|performance video|fancam|직캠|one[- ]take|full ?cam/i,
    penalty: 16,
    duration: 'loose'
  },
  vis: {
    suffix: 'official visualizer',
    want: /visuali[sz]er/i,
    bonus: 30,
    also: /lyric video|official audio|track video/i,
    avoid: /performance|dance practice|\bstage\b|\blive\b/i,
    penalty: 16,
    duration: 'song'
  }
};

// Conteudo que so serve se a propria musica se chamar assim.
const JUNK = [
  [/teaser|trailer|\bpreview\b|highlight medley|티저/i, 60],
  [/behind|making[- ]?(of|film)|bastidores|interview|entrevista|비하인드|메이킹/i, 60],
  [/reaction|reacting|reagindo|react\b|review|explained|analysis|an[aá]lise/i, 60],
  [/tutorial|step by step|how to|mirrored|slow(ed)? (dance )?tutorial/i, 45],
  [/karaok[eê]|instrumental|\bmr removed\b|\binst\b|backing track|acapella/i, 45],
  [/\bcovers?\b|커버|\bparody\b|par[oó]dia|\bai cover\b/i, 45],
  [/slowed|reverb|sped ?up|speed ?up|nightcore|\b8d\b|bass boosted|1 hour|one hour|\b1h\b|\bloop\b/i, 55],
  [/line distribution|color coded|\blyrics?\b(?! video)|letra|가사|歌詞/i, 22],
  [/tradu|legendad|sub\.? ?espa|subtitulad|vostfr|日本語訳|\beng(lish)? sub/i, 18],
  [/fancam|직캠|full ?cam|one[- ]take cam|stage mix|mashup|compilation|play ?list|full album/i, 40],
  [/\bremix\b|acoustic|ac[uú]stic|orchestra|piano ver/i, 35],
  [/extended|director.?s cut|full version/i, 14],
  [/60 ?fps|upscal|\b8k\b|remaster(ed)? 4k/i, 14]
];

function normalize(text) {
  return String(text || '')
    .normalize('NFKD').replace(/\p{M}+/gu, '').normalize('NFC')
    .toLowerCase()
    .replace(/[&+]/g, ' and ')
    .replace(/['’`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// "Song (feat. X) - 2011 Remaster" -> "Song"; mantem Remix/Live/Japanese Ver.
function cleanTitle(title) {
  const extra = 'feat\\.?|ft\\.?|featuring|with |prod\\.?|from |remaster|\\d{4} remaster|mono|stereo|deluxe|bonus|explicit|clean|single version|album version|original mix|ost';
  const out = String(title || '')
    .replace(new RegExp('\\s*[(\\[][^)\\]]*\\b(?:' + extra + ')[^)\\]]*[)\\]]', 'gi'), '')
    .replace(new RegExp('\\s+-\\s+(?:' + extra + ').*$', 'i'), '')
    .replace(/\s+(?:feat\.|ft\.|featuring)\s.*$/i, '')
    .trim();
  return out || String(title || '').trim();
}

function splitArtists(artist) {
  const list = String(artist || '').split(/\s*(?:\/|,|;|、|\bfeat\.?|\bft\.?)\s*/i).map((s) => s.trim()).filter(Boolean);
  return list.length ? list : [String(artist || '').trim()];
}

function buildQuery(title, artist, mode) {
  const suffix = (MODES[mode] || MODES.mv).suffix;
  return (splitArtists(artist).slice(0, 2).join(' ') + ' ' + cleanTitle(title) + ' ' + suffix).trim();
}

function hasWords(haystack, needle) {
  return Boolean(needle) && (' ' + haystack + ' ').includes(' ' + needle + ' ');
}

function wordRatio(haystack, needle) {
  const words = needle.split(' ').filter(Boolean);
  if (!words.length) return 0;
  if (hasWords(haystack, needle)) return 1;
  // Escritas sem espacos (coreano, japones, chines) podem vir coladas no video.
  if (/[^\u0000-\u024f]/.test(needle) && haystack.replace(/ /g, '').includes(needle.replace(/ /g, ''))) return 1;
  const set = new Set(haystack.split(' '));
  return (words.filter((w) => set.has(w)).length / words.length) * 0.85;
}

function durationScore(kind, video, song) {
  if (!video) return -10;
  if (!song) return 0;
  const diff = video - song;
  if (kind === 'loose') {
    if (video < song * 0.55) return -30;
    if (Math.abs(diff) <= 12) return 14;
    if (diff <= 60) return 6;
    return diff > 150 ? -35 : -6;
  }
  if (video < song * 0.8) return -40;
  if (Math.abs(diff) <= 4) return 18;
  if (diff <= 60) return 12;
  return diff > 180 ? -30 : -4;
}

function scoreCandidate(entry, song, mode, rank, total) {
  const m = MODES[mode] || MODES.mv;
  const rawTitle = String(entry.title || '');
  const songText = song.title + ' ' + song.artist;
  const title = normalize(rawTitle);
  const channel = normalize(entry.channel || entry.uploader || '');
  const channelTight = channel.replace(/ /g, '');
  const artists = splitArtists(song.artist).map(normalize).filter(Boolean);

  let score = 40 * wordRatio(title, normalize(cleanTitle(song.title)));

  const inTitle = artists.some((a) => wordRatio(title, a) >= 0.85);
  const inChannel = artists.some((a) => a.length > 1 && channelTight.includes(a.replace(/ /g, '')));
  if (inTitle) score += 20;
  if (inChannel) score += inTitle ? 12 : 22;
  if (!inTitle && !inChannel) score -= 25;
  if (entry.channel_is_verified) score += 5;

  score += Math.min(12, Math.log10((Number(entry.view_count) || 0) + 1) * 1.5);
  score += durationScore(m.duration, Number(entry.duration) || 0, Number(song.duration) || 0);
  score += 6 * (1 - rank / Math.max(1, total));

  if (m.want.test(rawTitle)) score += m.bonus;
  else if (m.also && m.also.test(rawTitle)) score += m.bonus / 2;
  if (m.avoid.test(rawTitle) && !m.avoid.test(songText)) score -= m.penalty;

  for (const [re, cost] of JUNK) {
    const inVideo = re.test(rawTitle);
    const inSong = re.test(song.title);
    if (inVideo && !inSong) score -= cost;
    else if (!inVideo && inSong && /remix|acoustic|slowed|sped|instrumental/i.test(song.title)) score -= 15;
  }
  return Math.round(score * 10) / 10;
}

function rankCandidates(entries, song, mode) {
  const seen = new Set();
  const list = (entries || []).filter((e) => e && /^[\w-]{11}$/.test(e.id || '') && !seen.has(e.id) && seen.add(e.id));
  return list
    .filter((e) => e.live_status !== 'is_live' && e.live_status !== 'is_upcoming')
    .map((e, i) => ({
      id: e.id,
      title: String(e.title || ''),
      channel: String(e.channel || e.uploader || ''),
      duration: Number(e.duration) || 0,
      score: scoreCandidate(e, song, mode, i, list.length)
    }))
    .sort((a, b) => b.score - a.score);
}

// Versoes de estudio que servem de regua para medir o deslocamento do clipe.
function pickReferences(entries, song) {
  const wanted = normalize(cleanTitle(song.title));
  const artists = splitArtists(song.artist).map(normalize).filter(Boolean);
  const bad = /slowed|reverb|sped ?up|nightcore|\b8d\b|instrumental|karaok|\binst\b|cover|\blive\b|\bstage\b|teaser|reaction|remix|acoustic/i;
  const seen = new Set();
  const out = [];
  for (const e of entries || []) {
    if (!e || !/^[\w-]{11}$/.test(e.id || '') || seen.has(e.id)) continue;
    seen.add(e.id);
    const gap = Math.abs((Number(e.duration) || 0) - song.duration);
    if (!e.duration || gap > 2.5) continue;
    if (bad.test(e.title) && !bad.test(song.title)) continue;
    const title = normalize(e.title);
    if (wordRatio(title, wanted) < 0.5) continue;
    const channel = normalize(e.channel || e.uploader || '');
    let score = 10 - gap * 3;
    if (/ topic$/.test(channel)) score += 8;
    if (/audio|音源/i.test(e.title)) score += 5;
    if (title === wanted) score += 6; // faixa enviada pela gravadora: so o nome da musica
    if (/performance|choreograph|practice|dance/i.test(e.title)) score -= 6;
    if (/\bm\/?v\b|music video|official video/i.test(e.title)) score -= 6;
    if (artists.some((a) => hasWords(title, a) || channel.includes(a))) score += 5;
    out.push({ id: e.id, title: e.title, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

module.exports = { MODES, normalize, cleanTitle, splitArtists, buildQuery, scoreCandidate, rankCandidates, pickReferences };

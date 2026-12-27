// Contas da sincronia, sem DOM.

// Deslocamento valido em cada momento da musica (clipes editados tem mais de um).
export function offsetAt(segments, position) {
  let offset = 0;
  for (const s of segments) {
    if (position < s.from && s !== segments[0]) break;
    offset = s.offset;
  }
  return offset;
}

const normalize = (str) => String(str || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Reserva para quando o audio nao resolve: compara a letra com a legenda do video.
// So aceita se pelo menos tres linhas concordarem entre si.
export function alignBySubtitles(lines, cues) {
  const diffs = [];
  for (const line of lines.slice(0, 40)) {
    const a = normalize(line.text);
    const b = normalize(line.trans);
    for (const cue of cues) {
      const c = normalize(cue.text);
      if (c.length < 4) continue;
      const hit = [a, b].some((t) => t.length >= 4 && (c.includes(t) || t.includes(c)));
      const d = cue.sec - line.sec;
      if (hit && d >= -20 && d <= 120) diffs.push(d);
    }
  }
  let best = [];
  for (const d of diffs) {
    const group = diffs.filter((x) => Math.abs(x - d) <= 0.5);
    if (group.length > best.length) best = group;
  }
  if (best.length < 3) return null;
  best.sort((x, y) => x - y);
  return Math.round(best[Math.floor(best.length / 2)] * 10) / 10;
}

// Degraus discretos de velocidade: evita alterar playbackRate a cada tick (causa engasgos no decodificador).
function quantizedDelta(size) {
  if (size >= 0.6) return 0.2;
  if (size >= 0.35) return 0.12;
  if (size >= 0.2) return 0.08;
  return 0.04;
}

// O que fazer com o video agora: pular, acelerar/frear de leve ou nada.
// Logo depois de um pulo (canSeek = false) o resto do erro sai so na velocidade.
export function correction(diff, correcting, canSeek) {
  const size = Math.abs(diff);
  if (size > 1.35 && canSeek) return { seek: true, rate: 1 };
  // Zona morta com histerese: entra acima de 0,16 s e volta para 1x abaixo de 0,05 s.
  if (size > (correcting ? 0.05 : 0.16)) {
    return { seek: false, rate: 1 + Math.sign(diff) * quantizedDelta(size) };
  }
  return { seek: false, rate: 1 };
}

// Normaliza e valida o endereco da API de IA: fora de回环 (localhost/127.0.0.1/::1), exige HTTPS.
export function normalizeAiEndpoint(rawBaseUrl, fallbackUrl) {
  const text = String(rawBaseUrl || fallbackUrl || '').trim();
  if (!text) return { ok: false, reason: 'empty' };
  let u;
  try {
    u = new URL(text);
  } catch (_) {
    return { ok: false, reason: 'invalid' };
  }
  if (u.username || u.password || u.search || u.hash) {
    return { ok: false, reason: 'invalid' };
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return { ok: false, reason: 'invalid' };
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback)) {
    return { ok: false, reason: 'https-required' };
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  const baseUrl = u.origin.toLowerCase() + cleanPath;
  const requestUrl = /\/chat\/completions$/i.test(cleanPath) ? baseUrl : baseUrl + '/chat/completions';
  return { ok: true, baseUrl, origin: u.origin.toLowerCase(), requestUrl, isLoopback };
}

// Avalia se o fallback por IA pode enviar a chave para o endpoint atual sem risco de vazar credencial antiga.
export function canUseAiFallback({ approved, endpoint, binding, keyHash }) {
  if (!approved || !endpoint || !endpoint.ok || !keyHash) return false;
  if (!binding || typeof binding !== 'object') return false;
  if (binding.endpoint !== endpoint.baseUrl) return false;
  if (binding.keyHash && binding.keyHash !== keyHash) return false;
  return true;
}

'use strict';
// Compara o audio de estudio com o audio do clipe e devolve um mapa
// "posicao da musica -> deslocamento no video". Roda num worker thread para nao
// travar o Folia.

const { parentPort, workerData, isMainThread } = require('worker_threads');

const RATE = 8000;
const HOP = 80; // 10 ms
const FRAME = 512;
const FPS = RATE / HOP;
const BANDS = 16;
const BLOCK = 25; // 0,25 s
const REACH = 15; // 0,15 s para cada lado
const MIN_MATCH = 0.15; // musica errada fica perto de 0,02; a certa passa de 0,5

const EDGES = new Int32Array(BANDS + 1);
const INV_WIDTH = new Float64Array(BANDS);
for (let i = 0; i <= BANDS; i++) EDGES[i] = Math.floor(4 * Math.pow(64, i / BANDS));
for (let b = 0; b < BANDS; b++) INV_WIDTH[b] = 20 / (EDGES[b + 1] - EDGES[b]);

const WIN_F32 = new Float64Array(FRAME);
const WIN_I16 = new Float64Array(FRAME);
for (let i = 0; i < FRAME; i++) {
  const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  WIN_F32[i] = w;
  WIN_I16[i] = w / 32768;
}

function makeFFT(n) {
  const halfN = n >> 1;
  const cos = new Float64Array(halfN);
  const sin = new Float64Array(halfN);
  const ang = (2 * Math.PI) / n;
  for (let i = 0; i < halfN; i++) {
    cos[i] = Math.cos(ang * i);
    sin[i] = Math.sin(ang * i);
  }
  const bits = Math.log2(n) | 0;
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));

  return function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const a = s + k;
          const b = a + half;
          const c = cos[t];
          const si = sin[t];
          const rb = re[b];
          const ib = im[b];
          const xr = rb * c + ib * si;
          const xi = ib * c - rb * si;
          const ra = re[a];
          const ia = im[a];
          re[b] = ra - xr;
          im[b] = ia - xi;
          re[a] = ra + xr;
          im[a] = ia + xi;
        }
      }
    }
  };
}

const ffts = new Map();
function getFFT(n) {
  let fn = ffts.get(n);
  if (!fn) {
    fn = makeFFT(n);
    if (ffts.size > 12) ffts.delete(ffts.keys().next().value);
    ffts.set(n, fn);
  }
  return fn;
}

const ABORTED = new Error('aborted');
function checkAbort(cancel) {
  if (cancel && cancel.isAborted()) throw ABORTED;
}

// Reusa os buffers da FFT de 512 pontos entre chamadas no mesmo worker.
const frameRe = new Float64Array(FRAME);
const frameIm = new Float64Array(FRAME);
const framePrev = new Float64Array(BANDS);

// Ataques por faixa de frequencia: resiste a volume, EQ e ruido por cima.
// Dois quadros reais viajam juntos na mesma FFT complexa, cortando o trabalho pela metade.
// Devolve `rows` (por faixa, para FFT de correlacao) e `interleaved` (por quadro, para cache L1).
function features(pcm, cancel) {
  const frames = Math.max(0, Math.floor((pcm.length - FRAME) / HOP) + 1);
  const len = Math.max(0, frames - 1);
  const rows = Array.from({ length: BANDS }, () => new Float32Array(len));
  if (!len) return { rows, interleaved: new Float32Array(0), len: 0 };

  const win = pcm instanceof Int16Array ? WIN_I16 : WIN_F32;
  const fft = getFFT(FRAME);
  framePrev.fill(0);

  for (let f = 0; f < frames; f += 2) {
    if ((f & 511) === 0) checkAbort(cancel);
    const hasSecond = f + 1 < frames;
    const at0 = f * HOP;
    if (hasSecond) {
      const at1 = at0 + HOP;
      for (let i = 0; i < FRAME; i++) {
        const w = win[i];
        frameRe[i] = pcm[at0 + i] * w;
        frameIm[i] = pcm[at1 + i] * w;
      }
    } else {
      for (let i = 0; i < FRAME; i++) {
        frameRe[i] = pcm[at0 + i] * win[i];
        frameIm[i] = 0;
      }
    }
    fft(frameRe, frameIm);

    if (hasSecond) {
      for (let b = 0; b < BANDS; b++) {
        const start = EDGES[b];
        const end = EDGES[b + 1];
        let sum0 = 0;
        let sum1 = 0;
        for (let k = start; k < end; k++) {
          const nk = FRAME - k;
          const rk = frameRe[k];
          const ik = frameIm[k];
          const rnk = frameRe[nk];
          const ink = frameIm[nk];
          const r0 = 0.5 * (rk + rnk);
          const i0 = 0.5 * (ik - ink);
          const r1 = 0.5 * (ik + ink);
          const i1 = 0.5 * (rnk - rk);
          sum0 += Math.sqrt(r0 * r0 + i0 * i0);
          sum1 += Math.sqrt(r1 * r1 + i1 * i1);
        }
        const inv = INV_WIDTH[b];
        const v0 = Math.log1p(sum0 * inv);
        if (f > 0) {
          const d0 = v0 - framePrev[b];
          rows[b][f - 1] = d0 > 0 ? d0 : 0;
        }
        const v1 = Math.log1p(sum1 * inv);
        const d1 = v1 - v0;
        rows[b][f] = d1 > 0 ? d1 : 0;
        framePrev[b] = v1;
      }
    } else {
      for (let b = 0; b < BANDS; b++) {
        const start = EDGES[b];
        const end = EDGES[b + 1];
        let sum0 = 0;
        for (let k = start; k < end; k++) {
          const rk = frameRe[k];
          const ik = frameIm[k];
          sum0 += Math.sqrt(rk * rk + ik * ik);
        }
        const v0 = Math.log1p(sum0 * INV_WIDTH[b]);
        if (f > 0) {
          const d0 = v0 - framePrev[b];
          rows[b][f - 1] = d0 > 0 ? d0 : 0;
        }
        framePrev[b] = v0;
      }
    }
  }

  const interleaved = new Float32Array(len * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const row = rows[b];
    let mean = 0;
    for (let i = 0; i < len; i++) mean += row[i];
    mean /= len;
    let varSum = 0;
    for (let i = 0; i < len; i++) {
      const d = row[i] - mean;
      varSum += d * d;
    }
    const invStd = 1 / (Math.sqrt(varSum / len) + 1e-6);
    for (let i = 0; i < len; i++) {
      const z = (row[i] - mean) * invStd;
      row[i] = z;
      interleaved[i * BANDS + b] = z;
    }
  }
  return { rows, interleaved, len };
}

// Reduz os ataques em 2x (50 Hz) para busca rapida de picos nas janelas de 15 s.
function downsample2(rows, len) {
  const half = len >> 1;
  const out = Array.from({ length: BANDS }, () => new Float32Array(half));
  for (let b = 0; b < BANDS; b++) {
    const src = rows[b];
    const dst = out[b];
    for (let i = 0; i < half; i++) dst[i] = 0.5 * (src[i * 2] + src[i * 2 + 1]);
  }
  return { rows: out, len: half };
}

function allocSpectra(n) {
  const out = new Array(BANDS >> 1);
  for (let p = 0; p < out.length; p++) out[p] = [new Float64Array(n), new Float64Array(n)];
  return out;
}

// Duas faixas reais viajam num FFT complexo; a parte real da correlacao e a soma das duas.
function spectraInto(rows, from, to, n, out) {
  const fft = getFFT(n);
  for (let b = 0, p = 0; b < BANDS; b += 2, p++) {
    const pair = out[p];
    const re = pair[0];
    const im = pair[1];
    re.fill(0);
    im.fill(0);
    re.set(rows[b].subarray(from, to));
    im.set(rows[b + 1].subarray(from, to));
    fft(re, im);
  }
  return out;
}

function correlateInto(sa, sv, n, length, re, im) {
  re.fill(0);
  im.fill(0);
  for (let p = 0; p < sa.length; p++) {
    const ar = sa[p][0];
    const ai = sa[p][1];
    const vr = sv[p][0];
    const vi = sv[p][1];
    for (let k = 0; k < n; k++) {
      const ark = ar[k];
      const aik = ai[k];
      const vrk = vr[k];
      const vik = vi[k];
      re[k] += ark * vrk + aik * vik;
      im[k] -= ark * vik - aik * vrk; // conjugado: usa FFT direta como inversa
    }
  }
  getFFT(n)(re, im);
  const scale = 1 / (n * BANDS * length);
  for (let k = 0; k < n; k++) re[k] *= scale;
  return re;
}

function topPeaks(corr, count, minSep) {
  const n = corr.length;
  const peaks = [];
  for (let c = 0; c < count; c++) {
    let best = -1;
    let value = -Infinity;
    for (let k = 0; k < n; k++) {
      if (corr[k] <= value) continue;
      let near = false;
      for (let i = 0; i < peaks.length; i++) {
        if (Math.abs(peaks[i].k - k) < minSep) { near = true; break; }
      }
      if (!near) { value = corr[k]; best = k; }
    }
    if (best < 0) break;
    peaks.push({ k: best, lag: best < n / 2 ? best : best - n, value });
  }
  return peaks;
}

// Pontua um unico lag em todos os blocos usando vetores intercalados (16 bandas contiguas).
function scoreLag(Ai, Vi, Ta, Tv, blocks, lag) {
  const row = new Float64Array(blocks);
  const inv = 1 / (BANDS * BLOCK);
  for (let t = 0; t < blocks; t++) {
    const bStart = t * BLOCK;
    const bEnd = bStart + BLOCK;
    const fStart = lag < 0 ? (bStart > -lag ? bStart : -lag) : bStart;
    const maxF = Tv - lag;
    const fEnd = bEnd < maxF ? bEnd : maxF;
    if (fStart >= fEnd) continue;
    let sum = 0;
    let a = fStart * 16;
    let v = (fStart + lag) * 16;
    for (let f = fStart; f < fEnd; f++, a += 16, v += 16) {
      sum +=
        Ai[a] * Vi[v] + Ai[a + 1] * Vi[v + 1] + Ai[a + 2] * Vi[v + 2] + Ai[a + 3] * Vi[v + 3] +
        Ai[a + 4] * Vi[v + 4] + Ai[a + 5] * Vi[v + 5] + Ai[a + 6] * Vi[v + 6] + Ai[a + 7] * Vi[v + 7] +
        Ai[a + 8] * Vi[v + 8] + Ai[a + 9] * Vi[v + 9] + Ai[a + 10] * Vi[v + 10] + Ai[a + 11] * Vi[v + 11] +
        Ai[a + 12] * Vi[v + 12] + Ai[a + 13] * Vi[v + 13] + Ai[a + 14] * Vi[v + 14] + Ai[a + 15] * Vi[v + 15];
    }
    row[t] = sum * inv;
  }
  return row;
}

// Um corte no meio do clipe paga duas trocas; o do comeco e o do fim pagam so uma, e
// ai um refrao parecido passava por corte. Exige deles a mesma prova dos outros.
// "other" pode deslizar um pouco, como o proprio caminho.
function dropWeakEdges(path, lags, score, need) {
  const end = path.length;
  const cut = (t) => Math.abs(lags[path[t]] - lags[path[t - 1]]) > 1;
  const gain = (from, to, other) => {
    let sum = 0;
    for (let t = from; t < to; t++) {
      let best = -Infinity;
      for (let i = Math.max(0, other - 3); i <= other + 3 && i < lags.length; i++) {
        if (Math.abs(lags[i] - lags[other]) <= 3 && score[i][t] > best) best = score[i][t];
      }
      sum += score[path[t]][t] - best;
    }
    return sum;
  };
  for (;;) {
    let a = 1;
    while (a < end && !cut(a)) a++;
    if (a >= end || gain(0, a, path[a]) >= need) break;
    path.fill(path[a], 0, a);
  }
  for (;;) {
    let b = end - 1;
    while (b > 0 && !cut(b)) b--;
    if (b === 0 || gain(b, end, path[b - 1]) >= need) break;
    path.fill(path[b - 1], b, end);
  }
}

function alignPcm(songPcm, videoPcm, cancel) {
  const featA = features(songPcm, cancel);
  const featV = features(videoPcm, cancel);
  const A = featA.rows;
  const V = featV.rows;
  const Ta = featA.len;
  const Tv = featV.len;
  if (Ta < 1000 || Tv < 1000) return { match: 0, segments: [] };

  const blocks = Math.floor(Ta / BLOCK);
  const pool = [];
  const add = (lag, weight) => {
    const same = pool.find((p) => Math.abs(p.lag - lag) <= 6);
    if (!same) pool.push({ lag, weight, top: weight });
    else {
      same.weight += weight;
      if (weight > same.top) { same.top = weight; same.lag = lag; }
    }
  };

  // 1. Musica inteira contra o video inteiro (50 Hz ja acha o lag com precisao de +/-10 ms).
  const A2 = downsample2(A, Ta);
  const V2 = downsample2(V, Tv);
  const nFull = 1 << Math.ceil(Math.log2(A2.len + V2.len));
  const fullRe = new Float64Array(nFull);
  const fullIm = new Float64Array(nFull);
  const saFull = spectraInto(A2.rows, 0, A2.len, nFull, allocSpectra(nFull));
  const svFull = spectraInto(V2.rows, 0, V2.len, nFull, allocSpectra(nFull));
  checkAbort(cancel);
  const fullCorr = correlateInto(saFull, svFull, nFull, A2.len, fullRe, fullIm);
  const fullPeaks = topPeaks(fullCorr, 3, 25);
  for (const p of fullPeaks) add(p.lag * 2, p.value * 6);

  // Verifica se o melhor lag global ja cobre a musica inteira sem cortes no meio.
  // Se cobrir continuamente (mesmo com leve deriva ao vivo), pula a varredura de 15 s.
  const cachedScores = new Map();
  const getScore = (lag) => {
    let row = cachedScores.get(lag);
    if (!row) {
      row = scoreLag(featA.interleaved, featV.interleaved, Ta, Tv, blocks, lag);
      cachedScores.set(lag, row);
    }
    return row;
  };

  let coveredBlocks = null;
  let needWindowScan = true;
  if (fullPeaks.length && fullPeaks[0].value >= 0.14) {
    const mainLag = fullPeaks[0].lag * 2;
    const probeOffsets = [-10, -5, 0, 5, 10];
    const probeRows = probeOffsets.map((d) => getScore(mainLag + d));
    coveredBlocks = new Float64Array(blocks);
    let totalBest = 0;
    for (let t = 0; t < blocks; t++) {
      let best = -Infinity;
      for (let i = 0; i < probeRows.length; i++) {
        if (probeRows[i][t] > best) best = probeRows[i][t];
      }
      coveredBlocks[t] = best;
      totalBest += best;
    }
    const meanBest = totalBest / blocks;
    // Checa janelas deslizantes de 10 s (40 blocos); se alguma cair abaixo do limite, ha possivel corte.
    const span = 40;
    let worstSpan = Infinity;
    if (blocks >= span) {
      let winSum = 0;
      for (let t = 0; t < span; t++) winSum += coveredBlocks[t];
      worstSpan = winSum / span;
      for (let t = span; t < blocks; t++) {
        winSum += coveredBlocks[t] - coveredBlocks[t - span];
        const avg = winSum / span;
        if (avg < worstSpan) worstSpan = avg;
      }
    } else {
      worstSpan = meanBest;
    }
    if (meanBest >= 0.30 && worstSpan >= 0.22) {
      needWindowScan = false;
    }
  }

  // 2. Trechos de 15 s (a 50 Hz, reusando buffers), para achar cortes e cenas extras.
  if (needWindowScan) {
    const W2 = 750; // 15 s a 50 Hz
    const step2 = W2 >> 1; // 7,5 s
    const n2 = 1 << Math.ceil(Math.log2(V2.len + W2));
    const sv2 = n2 === nFull ? svFull : spectraInto(V2.rows, 0, V2.len, n2, allocSpectra(n2));
    const saWin = allocSpectra(n2);
    const corrRe = new Float64Array(n2);
    const corrIm = new Float64Array(n2);
    const blocksPerWin = Math.floor((W2 * 2) / BLOCK);

    for (let s = 0; s + W2 <= A2.len; s += step2) {
      checkAbort(cancel);
      // Janela ja explicada com folga pelo lag principal: economiza FFT.
      if (coveredBlocks) {
        const b0 = Math.floor((s * 2) / BLOCK);
        const b1 = Math.min(blocks, b0 + blocksPerWin);
        let sum = 0;
        for (let t = b0; t < b1; t++) sum += coveredBlocks[t];
        if (b1 > b0 && sum / (b1 - b0) >= 0.38) continue;
      }
      spectraInto(A2.rows, s, s + W2, n2, saWin);
      const corr = correlateInto(saWin, sv2, n2, W2, corrRe, corrIm);
      for (const p of topPeaks(corr, 2, 25)) {
        if (p.value > 0.12) add((p.lag - s) * 2, p.value);
      }
    }
  }

  // Ao vivo a musica pode andar um pouco mais rapida: cada candidato leva os vizinhos,
  // e o caminho desliza entre eles em vez de pular para outro refrao.
  const around = new Set();
  const topPool = pool.sort((a, b) => b.weight - a.weight).slice(0, needWindowScan ? 12 : 3);
  for (const p of topPool) {
    for (let d = -REACH; d <= REACH; d++) around.add(p.lag + d);
  }
  const lags = [...around].sort((a, b) => a - b);
  if (!lags.length) return { match: 0, segments: [] };

  // 3. Melhor caminho no tempo; trocar de deslocamento custa caro para que
  //    refroes repetidos nao causem pulos falsos.
  const L = lags.length;
  const score = new Array(L);
  for (let i = 0; i < L; i++) {
    if ((i & 15) === 0) checkAbort(cancel);
    score[i] = getScore(lags[i]);
  }
  const SWITCH = 9; // em blocos de correlacao perfeita: uns 2-4 s de casamento real
  const SLIDE = 0.15;
  let cost = new Float64Array(L);
  let next = new Float64Array(L);
  for (let i = 0; i < L; i++) cost[i] = score[i][0];
  const back = new Array(blocks - 1);
  for (let t = 1; t < blocks; t++) {
    let best = 0;
    let bestCost = cost[0];
    for (let i = 1; i < L; i++) {
      if (cost[i] > bestCost) { bestCost = cost[i]; best = i; }
    }
    const jump = bestCost - SWITCH;
    const from = new Uint16Array(L);
    for (let i = 0; i < L; i++) {
      let value = cost[i];
      let source = i;
      if (i > 0 && lags[i] - lags[i - 1] === 1 && cost[i - 1] - SLIDE > value) { value = cost[i - 1] - SLIDE; source = i - 1; }
      if (i + 1 < L && lags[i + 1] - lags[i] === 1 && cost[i + 1] - SLIDE > value) { value = cost[i + 1] - SLIDE; source = i + 1; }
      if (jump > value) { value = jump; source = best; }
      from[i] = source;
      next[i] = value + score[i][t];
    }
    back[t - 1] = from;
    const swap = cost; cost = next; next = swap;
  }
  let at = 0;
  for (let i = 1; i < L; i++) if (cost[i] > cost[at]) at = i;
  const path = new Uint16Array(blocks);
  for (let t = blocks - 1; t >= 0; t--) {
    path[t] = at;
    if (t > 0) at = back[t - 1][at];
  }

  dropWeakEdges(path, lags, score, 2 * SWITCH);

  // Trechos entre cortes; dentro de cada um o deslocamento pode deslizar.
  const parts = [];
  let total = 0;
  for (let t = 0; t < blocks; t++) {
    const s = score[path[t]][t];
    total += s;
    const last = parts[parts.length - 1];
    if (last && Math.abs(lags[path[t]] - lags[path[t - 1]]) <= 1) { last.sum += s; last.to = t + 1; }
    else parts.push({ from: t, to: t + 1, sum: s });
  }
  const out = [];
  for (const p of parts) {
    // Trechos fracos ou curtos demais herdam o vizinho.
    if (p.sum / (p.to - p.from) < MIN_MATCH || p.to - p.from < 12) continue;
    for (let a = p.from; a < p.to;) {
      let b = a;
      let sum = 0;
      while (b < p.to && Math.abs(lags[path[b]] - lags[path[a]]) < 5) sum += lags[path[b++]];
      const offset = Math.round((sum / (b - a) / FPS) * 100) / 100;
      const last = out[out.length - 1];
      if (!last || Math.abs(last.offset - offset) >= 0.03) out.push({ from: out.length ? (a * BLOCK) / FPS : 0, offset });
      a = b;
    }
  }
  return { match: Math.round((total / blocks) * 1000) / 1000, segments: out };
}

function viewPcm(buf, kind, byteOffset, byteLength) {
  const off = byteOffset || 0;
  const len = byteLength != null ? byteLength : buf.byteLength - off;
  if (kind === 'i16') return new Int16Array(buf, off, len >> 1);
  return new Float32Array(buf, off, len >> 2);
}

module.exports = { alignPcm, MIN_MATCH, RATE };

if (!isMainThread && workerData && workerData.ytBgAlign) {
  const cancelArr = workerData.cancelSab ? new Int32Array(workerData.cancelSab) : null;
  const runJob = (msg) => {
    const jobId = msg.jobId || 0;
    const cancel = cancelArr ? { isAborted: () => Atomics.load(cancelArr, 0) !== jobId } : null;
    try {
      const song = viewPcm(msg.song, msg.kind, msg.songOffset, msg.songLength);
      const video = viewPcm(msg.video, msg.kind, msg.videoOffset, msg.videoLength);
      const result = alignPcm(song, video, cancel);
      parentPort.postMessage({ jobId, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ jobId, ok: false, aborted: err === ABORTED, error: err.message });
    }
  };
  if (workerData.persistent) {
    parentPort.on('message', runJob);
  } else {
    runJob(workerData);
  }
}

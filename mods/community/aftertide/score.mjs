// 将 Folia 秒时钟直接映射到歌词、牌序和尾奏，倒拖和导出不依赖上一帧。
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const mix = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, x) {
    const p = clamp((x - a) / (b - a));
    return p * p * (3 - 2 * p);
}
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const blank = /^[\s\p{P}]+$/u;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;

// 标点与空格留在整行上。单字与西文单词分别对应一块牌。
function split(str) {
    const parts = [];
    const chars = segmenter ? Array.from(segmenter.segment(str), p => p.segment) : Array.from(str);
    let word = '';
    for (const ch of chars) {
        if (!cjk.test(ch) && (!blank.test(ch) || (word && /['’]/.test(ch)))) {
            word += ch;
            continue;
        }
        if (word) parts.push(word);
        word = '';
        if (!blank.test(ch)) parts.push(ch);
    }
    if (word) parts.push(word);
    return parts;
}

function piecesFor(line, text, start, end) {
    const words = (line.words || []).flatMap(w => cjk.test(w.text) && w.syllables?.length ? w.syllables : [w]);
    // 用原文切片保留精确的大小写、标点、空白。非逐字歌词均分到每个可唱单元。
    function align(parts) {
        const runs = [];
        let cursor = 0;
        for (const part of parts) {
            const tokens = split(part.text || '');
            const from = clamp(Number.isFinite(part.startTime) ? part.startTime : start, start, end);
            const to = clamp(Number.isFinite(part.endTime) ? part.endTime : end, from, end);
            for (let i = 0; i < tokens.length; i++) {
                const token = tokens[i];
                const at = text.indexOf(token, cursor);
                if (at < 0 || /[\p{L}\p{N}]/u.test(text.slice(cursor, at))) return null;
                const time = mix(from, to, i / tokens.length);
                if (runs.length && time <= runs.at(-1).start) return null;
                cursor = at + token.length;
                runs.push({ token, at, start: time, end: mix(from, to, (i + 1) / tokens.length) });
            }
        }
        return runs.length && !/[\p{L}\p{N}]/u.test(text.slice(cursor)) ? runs : null;
    }
    return align(words) || align([{ text }]) || [];
}

export function makeScore(source = []) {
    const lines = [];
    const steps = [];
    const rows = source.map((line, index) => ({ line, index }))
        .filter(({ line }) => Number.isFinite(line?.startTime))
        .sort((a, b) => a.line.startTime - b.line.startTime);
    rows.forEach(({ line, index }, i) => {
        const text = (line.fullText || line.words?.map(w => w.text).join('') || '').trim();
        if (!text) return;
        const start = line.startTime;
        const next = rows[i + 1]?.line.startTime;
        const wordEnd = line.words?.at(-1)?.endTime;
        let end = line.endTime;
        if (!(end > start && Number.isFinite(end))) end = wordEnd > start ? wordEnd : Math.min(next ?? Infinity, start + 4);
        if (next > start) end = Math.min(next, end);
        // 有逐词时间的末句有时会把整段尾奏记在行时长里。
        if (line.words?.length > 1 && wordEnd > start && wordEnd < end) end = wordEnd;
        if (end <= start) end = start + 0.3;
        const runs = piecesFor(line, text, start, end);
        if (!runs.length) return;
        const row = { index, text, start, end, runs, translation: line.translation, romanization: line.romanization };
        lines.push(row);
        steps.push(...runs);
    });
    steps.sort((a, b) => a.start - b.start);
    steps.forEach((run, index) => { run.id = index; });
    return { lines, steps, last: lines.reduce((end, row) => Math.max(end, row.end), 0) };
}

// 当歌曲没有独立尾奏时留一个短收尾，文字仍按原时码唱完。
export function schedule(score, duration, seconds) {
    const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
    const wanted = clamp(Number(seconds) || 7, 3, 14);
    if (!score.steps.length && !length) return { start: Infinity, span: wanted };
    if (!length) return { start: score.last + 0.12, span: wanted };
    const tail = length - score.last;
    const start = !score.steps.length ? Math.max(0, length - wanted - 1)
        : tail >= .65 ? score.last + Math.min(.12, tail * .08)
            : length - Math.min(1.45, length * .4);
    return { start, span: Math.min(wanted, (length - start) * 0.86), length };
}

function indexAt(list, t) {
    let lo = -1;
    let hi = list.length;
    while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid].start <= t) lo = mid;
        else hi = mid;
    }
    return lo;
}

function travel(steps, t) {
    const i = indexAt(steps, t);
    if (i < 0) return steps.length ? -Math.min(0.8, (steps[0].start - t) * 2.5) : 0;
    const from = steps[i].start;
    const next = steps[i + 1]?.start ?? Infinity;
    const until = Math.min(next, steps[i].end + 0.08);
    const part = clamp((t - from) / Math.max(0.01, until - from));
    // 长间奏停在上一张牌的末端，避免提前唱出下一句的第一个字。
    if (next > until + .24 && Number.isFinite(next)) return i + .84 * part + .16 * smooth(next - .16, next, t);
    return i + part;
}

export function sample(score, timing, t) {
    const { steps, lines } = score;
    const u = clamp((t - timing.start) / Math.max(0.001, timing.span));
    const i = indexAt(lines, t);
    const row = lines[i];
    const stop = row ? Math.min(row.end + 0.5, lines[i + 1]?.start ?? Infinity) : -Infinity;
    const current = row && t < stop && (!timing.length || t < timing.length) ? row : null;
    const word = current ? current.runs[indexAt(current.runs, t)] : null;
    // 对称采样抑制相邻字长差造成的镜头顿挫，快速拖动也能立即定位。
    const step = travel(steps, t);
    const follow = (travel(steps, t - 0.32) + 2 * travel(steps, t - 0.15) + 3 * step
        + 2 * travel(steps, t + 0.15) + travel(steps, t + 0.32)) / 9;
    return { t, u, current, word, step, follow, stop, intro: i < 0 };
}

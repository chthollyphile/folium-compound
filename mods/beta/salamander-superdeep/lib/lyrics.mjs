// Turns Folia's timed words into the grapheme timelines and caption splits the renderers use.

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

export const graphemes = (text) => {
    const value = String(text ?? '');
    if (!value) return [];
    if (segmenter) return Array.from(segmenter.segment(value), (part) => part.segment);
    return Array.from(value);
};

export const isSpaceGlyph = (glyph) => !/\S/u.test(glyph);

export const isCjkGlyph = (glyph) => /[\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff\u3040-\u30ff]/u.test(glyph);

export const isCjkText = (text) => {
    const visible = graphemes(text).filter((glyph) => !isSpaceGlyph(glyph));
    if (visible.length === 0) return false;
    return visible.filter(isCjkGlyph).length / visible.length >= 0.35;
};

const finiteTime = (value, fallback) => (Number.isFinite(value) ? value : fallback);

/**
 * One record per displayed grapheme. Word spans stay authoritative; when a word has no finer
 * timings its duration is shared evenly between its graphemes, which is how Folia's own sample
 * visualizer handles word-timed lyrics. Spaces are kept so widths and alignment stay correct.
 */
export const buildGlyphTimeline = (line) => {
    const out = [];
    if (!line) return out;
    const lineStart = finiteTime(line.startTime, 0);
    const lineEnd = Math.max(lineStart + 0.001, finiteTime(line.endTime, lineStart + 3));
    const words = Array.isArray(line.words) ? line.words : [];
    if (words.length > 0) {
        for (const word of words) {
            const glyphs = graphemes(word.text ?? '');
            if (glyphs.length === 0) continue;
            const ws = finiteTime(word.startTime, lineStart);
            const we = Math.max(ws + 0.001, finiteTime(word.endTime, lineEnd));
            const span = we - ws;
            glyphs.forEach((glyph, index) => {
                out.push({
                    ch: glyph,
                    start: ws + (span * index) / glyphs.length,
                    end: ws + (span * (index + 1)) / glyphs.length,
                    wordIndex: out.length,
                });
            });
        }
    }
    if (out.length === 0) {
        const glyphs = graphemes(line.fullText ?? '');
        const span = lineEnd - lineStart;
        glyphs.forEach((glyph, index) => {
            out.push({
                ch: glyph,
                start: lineStart + (span * index) / Math.max(1, glyphs.length),
                end: lineStart + (span * (index + 1)) / Math.max(1, glyphs.length),
                wordIndex: index,
            });
        });
    }
    return out;
};

export const glyphFillProgress = (glyph, time) => {
    if (!glyph) return 0;
    const span = Math.max(0.001, glyph.end - glyph.start);
    return Math.max(0, Math.min(1, (time - glyph.start) / span));
};

/**
 * During a gap getLineIndex is -1. Keep the line just sung on screen; before the first line there
 * is nothing to show yet. Folia's own index wins while a line is active.
 */
export const resolveLineIndex = (ctx, time) => {
    const lines = ctx.lines ?? [];
    if (lines.length === 0) return -1;
    if (ctx.staticMode) {
        return Number.isInteger(ctx.staticLineIndex) ? Math.max(0, Math.min(lines.length - 1, ctx.staticLineIndex)) : 0;
    }
    const hostIndex = ctx.getLineIndex?.();
    if (Number.isInteger(hostIndex) && hostIndex >= 0) return Math.min(lines.length - 1, hostIndex);
    let last = -1;
    for (let i = 0; i < lines.length; i += 1) {
        if ((lines[i].startTime ?? 0) <= time + 0.0005) last = i;
        else break;
    }
    return last;
};

export const trimGlyphRow = (row) => {
    let a = 0;
    let b = row.length;
    while (a < b && isSpaceGlyph(row[a].ch)) a += 1;
    while (b > a && isSpaceGlyph(row[b - 1].ch)) b -= 1;
    return row.slice(a, b);
};

/**
 * Split the active caption into one or two editorial rows. CJK lines balance by grapheme; spaced
 * Latin lines prefer a word boundary. A short single word stays on one row.
 */
export const splitCaptionRows = (glyphs) => {
    const row = glyphs.length > 0 ? glyphs : [];
    const visible = row.filter((glyph) => !isSpaceGlyph(glyph.ch));
    if (visible.length < 5) return [row];
    const text = visible.map((glyph) => glyph.ch).join('');
    if (isCjkText(text)) {
        const splitAt = Math.floor(visible.length / 2);
        const left = [];
        const right = [];
        let seen = 0;
        for (const glyph of row) {
            if (isSpaceGlyph(glyph.ch)) {
                if (seen < splitAt) left.push(glyph);
                else right.push(glyph);
                continue;
            }
            if (seen < splitAt) left.push(glyph);
            else right.push(glyph);
            seen += 1;
        }
        const a = trimGlyphRow(left);
        const b = trimGlyphRow(right);
        return a.length > 0 && b.length > 0 ? [a, b] : [row];
    }
    const candidates = [];
    row.forEach((glyph, index) => {
        if (!isSpaceGlyph(glyph.ch)) return;
        const left = trimGlyphRow(row.slice(0, index));
        const right = trimGlyphRow(row.slice(index + 1));
        if (left.length > 0 && right.length > 0) candidates.push({ left, right, distance: Math.abs(left.length - right.length) });
    });
    if (candidates.length === 0) return [row];
    candidates.sort((a, b) => a.distance - b.distance);
    return [candidates[0].left, candidates[0].right];
};

/** Merge adjacent graphemes into words for a very small ticker strip. */
export const joinRowText = (row) => row.map((glyph) => glyph.ch).join('');

export const normalizeLyricText = (text) => String(text ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');

/**
 * Smart cuts need to know which lines are choruses even when a lyric source carries no structural
 * flags. Explicit flags win; otherwise repeated non-trivial lines and chorus-like part names count.
 * A final conservative fallback keeps the mode visibly a two-style piece for unflagged lyrics.
 */
export const classifySmartLines = (lines, song) => {
    const texts = lines.map((line) => normalizeLyricText(line.fullText));
    const counts = new Map();
    for (const text of texts) if (text.length >= 2) counts.set(text, (counts.get(text) ?? 0) + 1);
    const title = normalizeLyricText(song?.title);
    const kinds = lines.map((line, index) => {
        const text = texts[index];
        const chorusLikePart = /chorus|refrain|副歌|サビ|hook/i.test(`${line.songPart ?? ''}`);
        const repeated = text.length >= 2 && (counts.get(text) ?? 0) >= 2;
        const flagged = line.isChorus === true || chorusLikePart || Boolean(line.chorusEffect);
        const titleHit = title.length >= 2 && text.length >= 2 && (text === title || (text.includes(title) && text.length <= title.length + 6));
        return {
            chorus: flagged || repeated,
            title: titleHit,
            hall: flagged || repeated || titleHit,
            explicit: flagged,
        };
    });
    if (!kinds.some((kind) => kind.hall)) {
        const usable = lines.filter((line) => normalizeLyricText(line.fullText).length >= 2);
        if (usable.length >= 4) {
            // No chorus metadata at all: the last third of the lyric is the least surprising place
            // for a refrain; this also guarantees that both halves of the style can be seen.
            const first = Math.floor(lines.length * 0.66);
            for (let i = first; i < lines.length; i += 1) {
                if (texts[i].length >= 2) {
                    kinds[i].hall = true;
                    kinds[i].inferred = true;
                }
            }
        }
    }
    return kinds;
};

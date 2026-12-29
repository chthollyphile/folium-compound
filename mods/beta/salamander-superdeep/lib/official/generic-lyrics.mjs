// Folia lyric lines -> the official Rust lyric-stage flat arrays.
// Layout is documented in vendor/generic-stage/PIPELINE.md (line/word/glyph starts, times, flags, glyphData).

const isSpace = (ch) => /^\s+$/u.test(ch);
const isWide = (ch) => /[\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u.test(ch);
const defaultAdvance = (ch) => isSpace(ch) ? 0.30 : isWide(ch) ? 1.0 : /[ilI.,'!|]/u.test(ch) ? 0.27 : 0.56;

export function prepareGenericLyrics(lines, title = '', advance = defaultAdvance, wordColors = [], hostRanges = null, hostSegments = null) {
    const chars = [];
    const keyOf = new Map();
    const keyFor = (ch) => {
        let key = keyOf.get(ch);
        if (key === undefined) { key = chars.length; keyOf.set(ch, key); chars.push(ch); }
        return key;
    };
    const validColors = (Array.isArray(wordColors) ? wordColors : []).filter((entry) => String(entry?.word ?? '') && /^#[0-9a-f]{6}$/i.test(String(entry?.color ?? '')));
    // A color belongs to one occurrence, not to every copy of the same letter in the song.
    // Give every occurrence of a potentially coloured grapheme its own atlas key/cell; other
    // graphemes keep sharing cells as before.
    const colouredChars = new Set();
    for (const entry of validColors) for (const ch of Array.from(String(entry.word))) colouredChars.add(ch);
    if (Array.isArray(hostRanges)) {
        for (let li = 0; li < lines.length; li += 1) {
            const units = Array.from(String(lines[li].fullText ?? '')); let at = 0;
            for (let i = 0; i < units.length; i += 1) {
                const end = at + units[i].length;
                if ((hostRanges[li] ?? []).some((range) => range.startOffset < end && at < range.endOffset)) colouredChars.add(units[i]);
                at = end;
            }
        }
    }
    const lineKeys = [];
    const lineWordStart = [0]; const wordGlyphStart = [0];
    const lineTimes = []; const lineFlags = []; const glyphData = [];
    const seen = new Map(); let glyphCount = 0; let wordCount = 0;
    for (let li = 0; li < lines.length; li += 1) {
        const line = lines[li];
        lineKeys[li] = [];
        let words = Array.isArray(line.words) && line.words.length ? line.words : [{ text: String(line.fullText ?? ''), startTime: line.startTime, endTime: line.endTime }];
        const host = hostSegments?.[li];
        if (Array.isArray(host) && host.length && host.map((part) => part.segment).join('') === String(line.fullText ?? '')) {
            // Use exactly the host's split: saved user word split, otherwise icu-folia / Intl.Segmenter.
            // Word timing is distributed within the line by code-point count (whitespace included).
            const totalUnits = host.reduce((sum, part) => sum + Math.max(1, Array.from(part.segment).length), 0);
            const t0 = Number(line.startTime) || 0, spanSeconds = Math.max(0.001, (Number(line.endTime) || t0) - t0) / totalUnits;
            let cursor = 0; words = [];
            for (const part of host) {
                const weight = Math.max(1, Array.from(part.segment).length);
                words.push({ text: part.segment, startTime: t0 + cursor * spanSeconds, endTime: t0 + (cursor + weight) * spanSeconds });
                cursor += weight;
            }
        }
        for (const word of words) {
            const text = String(word.text ?? '');
            // Array.from covers CJK/astral code points; Folia's shared timeline already groups composed graphemes.
            const units = Array.from(text);
            const t0 = Number(word.startTime ?? line.startTime) || 0;
            const t1 = Number(word.endTime ?? line.endTime) || t0;
            const span = Math.max(0.001, t1 - t0) / Math.max(1, units.length);
            const local0 = t0;
            for (let i = 0; i < units.length; i += 1) {
                const ch = units[i];
                let key;
                if (isSpace(ch)) key = -1;
                else if (colouredChars.has(ch)) { key = chars.length; chars.push(ch); }
                else key = keyFor(ch);
                lineKeys[li].push(key);
                const direction = /[\u3000-\u303f\uff01-\uff0f\uff1a-\uff20]/u.test(ch) ? 3 : isWide(ch) ? 1 : 0;
                glyphData.push(key, advance(ch), local0 + i * span, local0 + (i + 1) * span, direction);
                glyphCount += 1;
            }
            wordGlyphStart.push(glyphCount);
            wordCount += 1;
        }
        lineWordStart.push(wordCount);
        lineTimes.push(Number(line.startTime) || 0, Number(line.endTime) || 0);
        const text = String(line.fullText ?? '').trim();
        const normalized = text.toLowerCase(); const count = (seen.get(normalized) ?? 0) + 1; seen.set(normalized, count);
        lineFlags.push(title && normalized === String(title).trim().toLowerCase() ? 2 : (line.isChorus || line.chorus || count > 1 ? 1 : 0));
    }
    // Host keyword colours are attached to the atlas slot/glyph identity. The native scene emits
    // slot-indexed vertices; the WebGL overlay pass tints only quads belonging to these glyphs.
    const keywordColors = {};
    const letter = /[\p{L}\p{N}]/u;
    const latinEdge = /^[A-Za-z0-9]/;
    for (let li = 0; li < lines.length; li += 1) {
        const units = Array.from(String(lines[li].fullText ?? ''));
        if (Array.isArray(hostRanges)) {
            // Folia is the source of truth for phrase/word matching and priorities. Apply its UTF-16
            // ranges to the exact occurrence keys; do not guess by character or global substring.
            const starts = []; let at = 0; for (const ch of units) { starts.push(at); at += ch.length; }
            for (const range of hostRanges[li] ?? []) {
                for (let i = 0; i < units.length; i += 1) {
                    if (starts[i] >= range.startOffset && starts[i] < range.endOffset) {
                        const key = lineKeys[li][i]; if (key !== undefined && key >= 0) keywordColors[key] = range.color;
                    }
                }
            }
            continue;
        }
        for (const entry of validColors) {
            const word = Array.from(String(entry.word));
            for (let start = 0; start + word.length <= units.length; start += 1) {
                if (word.some((ch, i) => units[start + i].toLocaleLowerCase() !== ch.toLocaleLowerCase())) continue;
                // Latin words must be whole tokens ("rock" is not a match inside "dramatic").
                const before = units[start - 1], after = units[start + word.length];
                if (latinEdge.test(word[0]) && before && letter.test(before)) continue;
                if (latinEdge.test(word[word.length - 1]) && after && letter.test(after)) continue;
                for (let i = start; i < start + word.length; i += 1) {
                    const key = lineKeys[li][i]; if (key !== undefined && key >= 0) keywordColors[key] = entry.color;
                }
            }
        }
    }
    return { lines: lines.length, lineWordStart, wordGlyphStart, lineTimes, lineFlags, glyphData, graphemes: chars,
        keywordColors, keySlots: chars.map((_, index) => index < 741 ? index : -1), kind: 1 };
}

export const PROBE_LINES = [
    { fullText: '我们把微光折进眼睛', startTime: 0, endTime: 3.8, isChorus: true },
    { fullText: '晚风沿着屋檐轻轻穿行', startTime: 4.0, endTime: 7.1 },
    { fullText: '灯火把长街写成一封信', startTime: 7.3, endTime: 10.6 },
];

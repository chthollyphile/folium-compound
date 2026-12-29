// Folia 主题的 wordColors → 逐字关键词颜色。优先使用宿主的 buildWordColorRanges；旧宿主退回本地匹配。

import { readableOn, withAlpha } from './util.mjs';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Case-insensitive, non-overlapping spans; longest keyword wins, matching the host helper's purpose. */
export const fallbackWordColorRanges = (fullText, wordColors) => {
    const text = String(fullText ?? '');
    const entries = (Array.isArray(wordColors) ? wordColors : [])
        .filter((entry) => entry && typeof entry.word === 'string' && entry.word.length > 0 && typeof entry.color === 'string')
        .map((entry, index) => ({ word: entry.word, color: entry.color, index }))
        .sort((a, b) => b.word.length - a.word.length || a.index - b.index);
    if (text.length === 0 || entries.length === 0) return [];
    const claimed = new Uint8Array(text.length);
    const found = [];
    for (const entry of entries) {
        const pattern = new RegExp(escapeRegExp(entry.word), 'giu');
        let match;
        while ((match = pattern.exec(text)) !== null) {
            const startOffset = match.index;
            const endOffset = startOffset + match[0].length;
            if (match[0].length === 0) {
                pattern.lastIndex += 1;
                continue;
            }
            let free = true;
            for (let i = startOffset; i < endOffset; i += 1) {
                if (claimed[i]) {
                    free = false;
                    break;
                }
            }
            if (!free) continue;
            for (let i = startOffset; i < endOffset; i += 1) claimed[i] = 1;
            found.push({ startOffset, endOffset, color: entry.color, priority: match[0].length * 100 - startOffset });
        }
    }
    found.sort((a, b) => a.startOffset - b.startOffset);
    return found;
};

export const wordColorRanges = (folium, line, wordColors) => {
    const text = String(line?.fullText ?? '');
    try {
        const host = folium?.lyrics?.buildWordColorRanges;
        if (typeof host === 'function') {
            const ranges = host(text, wordColors);
            if (Array.isArray(ranges)) return ranges;
        }
    } catch {
        // An older or restricted host may not expose the helper; local matching keeps colours working.
    }
    return fallbackWordColorRanges(text, wordColors);
};

/**
 * Attach `color` to graphemes covered by the current theme's host-defined wordColors. Graphemes
 * come from timed words, so each is located in fullText sequentially before ranges are applied.
 * Mutates and returns the fresh timeline array made for this frame.
 */
export const applyKeywordColors = (folium, ctx, line, glyphs) => {
    let wordColors;
    try {
        wordColors = ctx?.getTheme?.()?.wordColors;
    } catch {
        wordColors = undefined;
    }
    if (!Array.isArray(wordColors) || wordColors.length === 0 || !line || !Array.isArray(glyphs)) return glyphs;
    const ranges = wordColorRanges(folium, line, wordColors);
    if (ranges.length === 0) return glyphs;
    const text = String(line.fullText ?? '');
    let cursor = 0;
    for (const glyph of glyphs) {
        glyph.color = undefined;
        const ch = String(glyph.ch ?? '');
        if (ch.length === 0) continue;
        let offset = text.indexOf(ch, cursor);
        if (offset < 0) offset = text.indexOf(ch);
        if (offset < 0) continue;
        cursor = offset + ch.length;
        const range = ranges.find((value) => offset >= value.startOffset && offset < value.endOffset);
        if (range && typeof range.color === 'string') glyph.color = range.color;
    }
    return glyphs;
};

/**
 * Resolve a keyword colour against a renderer's background. `ink` is for solid/sung glyphs; `dim`
 * is the translucent outline/upcoming state. Monochrome defaults stay exactly as before.
 */
export const keywordInkAndDim = (color, palette) => {
    const readable = readableOn(color, palette.paper);
    return {
        ink: readable,
        dim: withAlpha(readable, palette.dark ? 0.66 : 0.69),
        soft: withAlpha(readable, palette.dark ? 0.34 : 0.31),
    };
};

/** Ticker: contrast is measured against the inverted slab, not against the page. */
export const keywordSlabColor = (color, palette) => readableOn(color, palette.slab, 0.30);

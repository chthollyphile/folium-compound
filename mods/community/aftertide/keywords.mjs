// 在完整行上匹配，再按 UTF-16 区间分给牌面。只给本地时间线加色，不修改宿主歌词。
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const letter = /[\p{L}\p{M}\p{N}_]/u;

export function customColors(input) {
    if (typeof input !== 'string') return [];
    const entries = [];
    for (const pair of input.split(/[,，;；\n]/u)) {
        const match = pair.trim().match(/^(.+?)\s*[=＝:：]\s*#?([\da-f]{6}|[\da-f]{3})$/iu);
        if (match && match[1].trim()) entries.push({ word: match[1].trim(), color: '#' + match[2] });
    }
    return entries;
}

function resolveInk(color, paint) {
    if (typeof color !== 'string') return null;
    let hex = color.trim().replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3');
    if (!/^#[\da-f]{6}$/i.test(hex) && paint) {
        paint.fillStyle = 'transparent';
        paint.fillStyle = hex;
        hex = paint.fillStyle;
    }
    if (!/^#[\da-f]{6}$/i.test(hex)) return null;
    const n = parseInt(hex.slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255].map(v => v / 255);
    const light = rgb[0] * .213 + rgb[1] * .715 + rgb[2] * .072;
    return { hex, rgb, bright: light > .53, dark: light < .36 };
}

// 支持精确的自定义多词短语和带变音符号的文字，英文 sea 不会给 season 上色。
function literalRanges(text, rules) {
    const ranges = [];
    for (const { word, color } of rules) {
        const pattern = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
        for (const match of text.matchAll(pattern)) {
            const startOffset = match.index;
            const endOffset = startOffset + match[0].length;
            if (!cjk.test(word)) {
                const before = text[startOffset - 1] || '';
                const after = text[endOffset] || '';
                if ((letter.test(before) && !cjk.test(before)) || (letter.test(after) && !cjk.test(after))) continue;
            }
            ranges.push({ startOffset, endOffset, color, priority: word.length });
        }
    }
    return ranges.sort((a, b) => b.priority - a.priority || a.startOffset - b.startOffset);
}

export function makeColorizer(score, lyrics, paint) {
    let previous, revision = 0;
    return function update(settings, theme) {
        const enabled = settings.keywordColoring !== false;
        const fromTheme = enabled && Array.isArray(theme.wordColors) ? theme.wordColors : [];
        const input = enabled ? settings.keywords : '';
        const key = JSON.stringify([fromTheme, input]);
        if (key === previous) return revision;
        previous = key;
        revision++;
        const inks = new Map();
        function prepared(rules) {
            const valid = [];
            for (const entry of rules) {
                const word = entry?.word?.trim?.();
                const ink = resolveInk(entry?.color, paint);
                if (!word || !ink) continue;
                inks.set(ink.hex, ink);
                valid.push({ word, color: ink.hex });
            }
            return valid;
        }
        const custom = prepared(customColors(input));
        const base = prepared(fromTheme);
        const cache = new Map();
        for (const line of score.lines) {
            if (!cache.has(line.text)) {
                const priority = literalRanges(line.text, custom);
                const shared = base.length && lyrics?.buildWordColorRanges
                    ? lyrics.buildWordColorRanges(line.text, base) : [];
                // 旧版宿主的西文边界仅覆盖 ASCII，补齐越南语等语言的完整词。
                const fallback = literalRanges(line.text, base);
                cache.set(line.text, [...priority, ...shared, ...fallback]);
            }
            const ranges = cache.get(line.text);
            for (const run of line.runs) {
                const range = ranges.find(r => run.at < r.endOffset && run.at + run.token.length > r.startOffset);
                run.ink = range ? inks.get(range.color) : undefined;
            }
        }
        return revision;
    };
}

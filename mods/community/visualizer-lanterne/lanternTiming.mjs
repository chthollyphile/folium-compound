// mods/visualizer-lanterne/lanternTiming.mjs
// 一行歌词 → 一盏盏带时刻的灯：一个灯只放一个单词 / 一个汉字。
//
// 逐字时刻沿用宿主给的词 / 音节时间（和内置模式同一口径）；对不上（词文本与整行
// 非空白字符数不一致）才退回「整行时长平均分给每个非空白字」。
// 分组只按字形，不看分词：宽字符（汉字、假名、谚文、全角）一个字一盏灯，拉丁字母与
// 数字连成的一串整串一盏灯（词内的撇号、连字符跟着词走），空白与标点不成灯——
// 灯上总要有一个能读的字。

import { WIDE_CHAR } from './lanternLayout.mjs';

const isSpace = (char) => /\s/u.test(char);
const isWide = (char) => WIDE_CHAR.test(char);
const isPunctuation = (char) => /[\p{P}\p{S}]/u.test(char);

/** 一行每个非空白字的起止时间（秒），对齐 `Array.from(line.fullText)`；空白为 null。 */
export const buildCharTimings = (line) => {
    const chars = Array.from(line?.fullText ?? '');
    const visible = chars.filter((char) => !isSpace(char)).length;
    const drawn = [];
    (line?.words ?? []).forEach((word) => {
        const wordChars = Array.from(word?.text ?? '').filter((char) => !isSpace(char));
        if (wordChars.length === 0) return;
        const start = Number.isFinite(word.startTime) ? word.startTime : 0;
        const end = Number.isFinite(word.endTime) ? Math.max(start + 0.001, word.endTime) : start + 0.001;
        const syllables = Array.isArray(word.syllables) && word.syllables.length > 0
            ? word.syllables.filter((syllable) => Array.from(syllable?.text ?? '').some((char) => !isSpace(char)))
            : [];
        if (syllables.length > 0) {
            let matched = 0;
            syllables.forEach((syllable) => {
                const syllableChars = Array.from(syllable.text ?? '').filter((char) => !isSpace(char));
                const sStart = Number.isFinite(syllable.startTime) ? syllable.startTime : start;
                const sEnd = Number.isFinite(syllable.endTime) ? Math.max(sStart + 0.001, syllable.endTime) : end;
                syllableChars.forEach((_, index) => {
                    drawn.push({
                        start: sStart + ((sEnd - sStart) * index) / syllableChars.length,
                        end: sStart + ((sEnd - sStart) * (index + 1)) / syllableChars.length,
                    });
                });
                matched += syllableChars.length;
            });
            if (matched === wordChars.length) return;
            drawn.length -= matched;
        }
        wordChars.forEach((_, index) => {
            drawn.push({
                start: start + ((end - start) * index) / wordChars.length,
                end: start + ((end - start) * (index + 1)) / wordChars.length,
            });
        });
    });

    const lineStart = Number.isFinite(line?.startTime) ? line.startTime : 0;
    const lineEnd = Number.isFinite(line?.endTime) ? Math.max(lineStart + 0.001, line.endTime) : lineStart + 1;
    const span = Math.max(0.2, (lineEnd - lineStart) * 0.85);
    let cursor = 0;
    const useWords = visible > 0 && drawn.length === visible;
    return chars.map((char) => {
        if (isSpace(char)) return null;
        const index = cursor;
        cursor += 1;
        return useWords
            ? drawn[index]
            : {
                start: lineStart + (span * index) / visible,
                end: lineStart + (span * (index + 1)) / visible,
            };
    });
};

/**
 * 一行 → 灯：`{ text, start, end, wide }[]`。
 * `wide` 说的是这一盏是不是一个宽字符（摆的时候按字宽算）。
 */
export const splitLanternTokens = (line) => {
    const chars = Array.from(line?.fullText ?? '');
    const timings = buildCharTimings(line);
    const tokens = [];
    const pushRun = (raw) => {
        // 头尾的标点不挂在灯上；夹在词里的撇号、连字符留着（`don't`、`rock-and-roll`）。
        const indices = raw.slice();
        while (indices.length > 0 && isPunctuation(chars[indices[0]])) indices.shift();
        while (indices.length > 0 && isPunctuation(chars[indices[indices.length - 1]])) indices.pop();
        if (indices.length === 0) return;
        const text = indices.map((index) => chars[index]).join('');
        const starts = indices.map((index) => timings[index]?.start).filter(Number.isFinite);
        const ends = indices.map((index) => timings[index]?.end).filter(Number.isFinite);
        const start = starts.length > 0 ? Math.min(...starts) : (line?.startTime ?? 0);
        const end = ends.length > 0 ? Math.max(start + 0.001, Math.max(...ends)) : start + 0.001;
        tokens.push({ text, start, end, wide: isWide(text[0] ?? '') });
    };
    let run = [];
    const flush = () => {
        pushRun(run);
        run = [];
    };
    chars.forEach((char, index) => {
        if (isSpace(char)) {
            flush();
            return;
        }
        if (isWide(char)) {
            flush();
            pushRun([index]);
            return;
        }
        run.push(index);
    });
    flush();
    return tokens;
};

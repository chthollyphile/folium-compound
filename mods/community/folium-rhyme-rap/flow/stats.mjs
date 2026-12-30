// dev/folium/folium-rhyme-rap/flow/stats.mjs
// Flow 统计（纯函数、零依赖、可测）：把整首的押韵判定与行时间汇总成侧栏用的
// 可解释指标——押韵率、节奏密度、押韵结构。故意不做综合评分：没有听感依据的
// "92/100" 是假精度，指标本身才是能被检查的。

import { rhymeGroupBadge, tailTextOf } from '../rhyme/analysis.mjs';

/** 一行的音节数估算：汉字一字一音节，连续英文词算一个音节，标点/空格不算。 */
export const syllableCount = (text) => {
    const chars = Array.from(String(text ?? ''));
    let count = 0;
    let inLatin = false;
    for (const char of chars) {
        if (/[\u4e00-\u9fff]/.test(char)) {
            count += 1;
            inLatin = false;
        } else if (/[A-Za-z]/.test(char)) {
            if (!inLatin) {
                count += 1;
                inLatin = true;
            }
        } else {
            inLatin = false;
        }
    }
    return count;
};

/**
 * Flow 统计主入口。
 * @param {Array<{ fullText: string, startTime: number, endTime: number }>} lines 与判定同源的行
 * @param {Array<LineRhyme|null>} rhymes analyzeRhymes 的输出（与 lines 对齐）
 * @param {{ isCredit?: (text: string, index: number) => boolean, weakChars?: Set<string>, topGroups?: number }} options
 * @returns {{
 *   rhymeRate: number,          // 0..1：有韵行的占比（名单行不计入分母）
 *   density: number,            // 音节/秒：演唱行音节总数 / 演唱总时长
 *   structure: Array<{ letter: string, group: number, count: number, samples: string[] }>,
 *   sungLines: number,
 * }}
 */
export const computeFlowStats = (lines, rhymes, options = {}) => {
    const isCredit = options.isCredit ?? (() => false);
    const weakChars = options.weakChars;
    const topGroups = options.topGroups ?? 5;

    let sungLines = 0;
    let rhymedLines = 0;
    let totalSyllables = 0;
    let totalSeconds = 0;
    const groups = new Map();

    lines.forEach((line, index) => {
        if (isCredit(line.fullText, index)) return;
        sungLines += 1;
        const rhyme = rhymes ? rhymes[index] : null;
        if (rhyme) {
            rhymedLines += 1;
            const entry = groups.get(rhyme.group) ?? { count: 0, samples: [] };
            entry.count += 1;
            if (entry.samples.length < 3) {
                const tail = rhyme.tailText || tailTextOf(line.fullText, rhyme.tailLength, weakChars);
                if (tail && !entry.samples.includes(tail)) entry.samples.push(tail);
            }
            groups.set(rhyme.group, entry);
        }
        const duration = line.endTime - line.startTime;
        if (duration > 0.2) {
            totalSyllables += syllableCount(line.fullText);
            totalSeconds += duration;
        }
    });

    // 组按首次出现的先后排（组号本身就是出现顺序），取行数最多的前 N 个。
    const structure = [...groups.entries()]
        .sort((a, b) => b[1].count - a[1].count || a[0] - b[0])
        .slice(0, topGroups)
        .map(([group, entry]) => ({
            letter: rhymeGroupBadge(group),
            group,
            count: entry.count,
            samples: entry.samples,
        }));

    return {
        rhymeRate: sungLines > 0 ? rhymedLines / sungLines : 0,
        density: totalSeconds > 0 ? totalSyllables / totalSeconds : 0,
        structure,
        sungLines,
    };
};

// dev/folium/folium-rhyme-rap/rhyme/analysis.mjs
// 押韵分析 kit v2（零依赖，可直接拷进任何模组；finalSimilarity 来自 engine.mjs）。
// 输入歌词文本 + 引擎，输出每行的押韵信息（单押/双押/三押 + 押韵组号 + 韵尾定位）。
//
// 深度的含义：两行末尾 N 个「实词音节」的韵基逐一相似（相似度 ≥ 韵库阈值）——
// N=1 单押、2 双押、3 三押。
//
// v2 两把精度刀：
//   1. 虚词降权：「的了得勒嘛撒嗦噻哦…」这些结构助词/语气词在收集韵尾时视同非汉字
//      ——它们不参与匹配、不计入 tailLength（高亮只标实词），伪三押（"的"凑的）消失。
//   2. 相似度匹配：韵基不再非黑即白，按韵库（libraries.mjs）的阈值+偏表打分——
//      成都话的 白/黑（ai/ei）、方式/自己（-i/i）能成组，普通话严格模式等同 v1。

import { finalSimilarity, latinTailKey } from './engine.mjs';

/** 向前看多少行找同韵：副歌复现仍能归入同组，同时避免远距离误配。 */
export const DEFAULT_RHYME_WINDOW = 12;

/**
 * 虚词表：结构助词与语气词。它们几乎出现在每一行行尾（的/了/嘛/撒…），让它们参与
 * 匹配会制造大量"伪双押/伪三押"并把不同韵的行串成假链。收集韵尾时视同非汉字。
 */
export const DEFAULT_WEAK_CHARS = new Set(Array.from('的了得勒嘛撒嗦噻哦呀呢吧啦哟咯喔'));

const DEPTHS = [3, 2, 1];

/**
 * 每个押韵组一个颜色，cycled by group index。饱和霓虹系，在深色舞台上作为押韵记号
 * 可读且互相区分。DOM 渲染端用字符串，Pixi 用 rhymeTintOf。
 */
export const RHYME_COLORS = [
    '#f72585', // magenta
    '#4cc9f0', // cyan
    '#ffd60a', // yellow
    '#2ec4b6', // teal
    '#ff9f1c', // orange
    '#b5179e', // purple-magenta
    '#80ffdb', // mint
    '#ff4d6d', // red-pink
];

/** 押韵组 → CSS 颜色。 */
export const rhymeColorOf = (group) => RHYME_COLORS[((group % RHYME_COLORS.length) + RHYME_COLORS.length) % RHYME_COLORS.length];

/** 押韵组 → Pixi tint 整数。 */
export const rhymeTintOf = (group) => parseInt(rhymeColorOf(group).slice(1), 16);

/** 押韵组 → 角标字母（A/B/C…，超过 26 循环）。组号按首次出现顺序，字母随之稳定。 */
export const rhymeGroupBadge = (group) => String.fromCharCode(65 + (((group % 26) + 26) % 26));

/**
 * 一行的押韵信息。group 相同的行行尾实词韵基链相似；depth 决定弹跳强度档位；
 * tailLength 是行尾属于韵脚的实词字符数；tailText 是韵尾原文（侧栏样例用）。
 * @typedef {{ group: number, depth: 1|2|3, tailLength: number, finalsKey: string, tailText: string }} LineRhyme
 */

/**
 * 一行的键视图：keys 为逐码位韵母键，strong 标记该位置是否参与匹配
 * （键非空且不是虚词）。虚词的键仍在 keys 里（定位用），但 strong=false。
 * @typedef {{ keys: string[], strong: boolean[], text: string }} LineKeys
 */

/**
 * 构建一行的键视图。credit 行传 credit=true：全部位置置为不参与，行按无押韵处理。
 */
export const buildLineKeys = (text, engine, { weakChars = DEFAULT_WEAK_CHARS, credit = false } = {}) => {
    const keys = engine ? engine.toFinalKeys(text) : Array.from(text).map(() => '');
    const chars = Array.from(text);
    if (credit) {
        return { keys: keys.map(() => ''), strong: chars.map(() => false), text };
    }
    const strong = chars.map((char, index) => Boolean(keys[index]) && !weakChars.has(char));
    return { keys, strong, text };
};

/** 行尾在 depth 档上的键：从末尾向前收集 `depth` 个 strong 位，跳过虚词与非汉字。 */
const tailKeysOf = (lineKeys, depth) => {
    const collected = [];
    for (let index = lineKeys.keys.length - 1; index >= 0 && collected.length < depth; index -= 1) {
        if (lineKeys.strong[index]) collected.unshift(lineKeys.keys[index]);
    }
    return collected.length === depth ? collected : null;
};

/** 预计算的每行韵尾：tails[line][depthIndex]，depth 顺序为 3/2/1。 */
const buildTails = (lineKeysList, threshold, biasPairs) => lineKeysList.map((lineKeys) => (
    DEPTHS.map((depth) => {
        const tail = tailKeysOf(lineKeys, depth);
        return tail ? { tail, threshold, biasPairs } : null;
    })
));

/** 两行能在多深的档位上押韵：末 d 个键逐一 similarity ≥ 阈值。 */
const sharedDepth = (a, b) => {
    for (let depthIndex = 0; depthIndex < DEPTHS.length; depthIndex += 1) {
        const tailA = a[depthIndex];
        const tailB = b[depthIndex];
        if (tailA && tailB && tailA.tail.every((key, index) => (
            finalSimilarity(key, tailB.tail[index], tailA.biasPairs) >= tailA.threshold
        ))) {
            return DEPTHS[depthIndex];
        }
    }
    return 0;
};

/** 行尾实词文本：末 `count` 个实词单位（汉字，或拿得到韵尾键的英文词；虚词/标点不算）。 */
export const tailTextOf = (text, count, weakChars = DEFAULT_WEAK_CHARS) => {
    const chars = Array.from(text);
    const collected = [];
    let index = chars.length - 1;
    while (index >= 0 && collected.length < count) {
        const char = chars[index];
        if (/[\u4e00-\u9fff]/.test(char) && !weakChars.has(char)) {
            collected.unshift(char);
            index -= 1;
            continue;
        }
        if (/[A-Za-z]/.test(char)) {
            let start = index;
            while (start > 0 && /[A-Za-z]/.test(chars[start - 1])) start -= 1;
            const word = chars.slice(start, index + 1).join('');
            if (latinTailKey(word)) collected.unshift(word);
            index = start - 1;
            continue;
        }
        index -= 1;
    }
    return collected.join('');
};

/**
 * 押韵分组主入口（纯函数层，直接吃键视图——测试与第三方低层用这个）。
 * 两遍扫描：正向把每行并入窗口内「最深、最近」的匹配行所在组（否则自己开新组），
 * 再对成员数 ≥2 的组重推每行的深度（对组内任意成员取最深）——开组的链首行也会高亮。
 * @param {Array<LineKeys|null>} lineKeysList
 * @param {{ window?: number, threshold?: number, biasPairs?: Record<string, number> }} options
 * @returns {Array<LineRhyme|null>}
 */
export const analyzeRhymeGroups = (lineKeysList, options = {}) => {
    const windowSize = options.window ?? DEFAULT_RHYME_WINDOW;
    const threshold = options.threshold ?? 1;
    const biasPairs = options.biasPairs ?? {};
    const usable = lineKeysList.map((entry) => entry ?? { keys: [], strong: [], text: '' });
    const tails = buildTails(usable, threshold, biasPairs);
    const groupOf = new Array(usable.length).fill(-1);
    let nextGroup = 0;

    for (let index = 0; index < tails.length; index += 1) {
        let bestDepth = 0;
        let bestMatch = -1;
        const windowStart = Math.max(0, index - windowSize);
        for (let previous = windowStart; previous < index; previous += 1) {
            const depth = sharedDepth(tails[index], tails[previous]);
            // 升序扫描：同深度时后出现的（更近的）行胜出。
            if (depth > 0 && depth >= bestDepth) {
                bestDepth = depth;
                bestMatch = previous;
            }
        }
        groupOf[index] = bestMatch >= 0 ? groupOf[bestMatch] : nextGroup++;
    }

    const membersByGroup = new Map();
    groupOf.forEach((group, index) => {
        const members = membersByGroup.get(group);
        if (members) members.push(index);
        else membersByGroup.set(group, [index]);
    });

    return tails.map((lineTails, index) => {
        const members = membersByGroup.get(groupOf[index]) ?? [];
        if (members.length < 2) return null;
        let depth = 0;
        for (const other of members) {
            if (other !== index) {
                const matched = sharedDepth(lineTails, tails[other]);
                if (matched > depth) depth = matched;
            }
        }
        if (depth === 0) return null;
        const lineKeys = usable[index];
        return {
            group: groupOf[index],
            depth,
            tailLength: depth,
            finalsKey: lineTails[DEPTHS.length - depth].tail.join('|'),
            tailText: tailTextOf(lineKeys.text, depth),
        };
    });
};

/**
 * 押韵分析便捷入口（v2 主 API）：文本数组 + 引擎 → 每行 LineRhyme|null。
 * @param {string[]} texts 歌词行文本（与 ctx.lines 对齐，credit 行也占位）
 * @param {{ toFinalKeys(text: string): string[] } | null} engine rhyme/engine 的实例，null = 全部无韵
 * @param {{
 *   window?: number,
 *   weakChars?: Set<string>,
 *   library?: { threshold: number, biasPairs: Record<string, number> },
 *   isCredit?: (text: string, index: number) => boolean,
 * }} options
 */
export const analyzeRhymes = (texts, engine, options = {}) => {
    const weakChars = options.weakChars ?? DEFAULT_WEAK_CHARS;
    const library = options.library ?? { threshold: 1, biasPairs: {} };
    const lineKeysList = texts.map((text, index) => buildLineKeys(text, engine, {
        weakChars,
        credit: options.isCredit ? options.isCredit(text, index) : false,
    }));
    return analyzeRhymeGroups(lineKeysList, {
        window: options.window,
        threshold: library.threshold,
        biasPairs: library.biasPairs,
    });
};

/**
 * 韵尾的字符序号（Array.from(text) 序）：末 `count` 个实词单位——汉字各占一位，
 * 拿得到韵尾键的英文词整词占一位（整词高亮）；虚词/标点/无键英文词跳过。
 * 渲染端按这些序号给字符上组色。
 */
export const rhymeTailOrdinals = (text, count, weakChars = DEFAULT_WEAK_CHARS) => {
    const chars = Array.from(text);
    const ordinals = [];
    let index = chars.length - 1;
    while (index >= 0 && ordinals.length < count) {
        const char = chars[index];
        if (/[\u4e00-\u9fff]/.test(char) && !weakChars.has(char)) {
            ordinals.push(index);
            index -= 1;
            continue;
        }
        if (/[A-Za-z]/.test(char)) {
            let start = index;
            while (start > 0 && /[A-Za-z]/.test(chars[start - 1])) start -= 1;
            const word = chars.slice(start, index + 1).join('');
            // 只有拿得到韵尾键的英文词才算韵脚单位（engine 的后缀表为准）。
            if (latinTailKey(word)) {
                for (let i = start; i <= index; i += 1) ordinals.push(i);
            }
            index = start - 1;
            continue;
        }
        index -= 1;
    }
    return ordinals.sort((a, b) => a - b);
};

/**
 * 韵尾的码元下标（String 索引）：需要按 String 定位的渲染端用。
 */
export const rhymeTailIndexes = (text, count, weakChars = DEFAULT_WEAK_CHARS) => {
    const ordinals = rhymeTailOrdinals(text, count, weakChars);
    const indexes = [];
    let ordinal = 0;
    let offset = 0;
    for (const char of text) {
        if (ordinals.includes(ordinal)) indexes.push(offset);
        ordinal += 1;
        offset += char.length;
    }
    return indexes;
};

/**
 * 韵尾的汉字字素序号（v1 兼容）：末 `count` 个汉字（虚词跳过），不含英文位。
 */
export const rhymeTailGraphemes = (text, count, weakChars = DEFAULT_WEAK_CHARS) => {
    const chars = Array.from(text);
    const ordinals = [];
    for (let index = chars.length - 1; index >= 0 && ordinals.length < count; index -= 1) {
        if (/[\u4e00-\u9fff]/.test(chars[index]) && !weakChars.has(chars[index])) ordinals.push(index);
    }
    return ordinals.reverse();
};

/**
 * 把韵尾单位数分派到展示词序列：返回与 wordTexts 对齐的数组，
 * 每项是该词末尾属于韵脚的单位数（汉字各一位、英文词整词一位；虚词不计）。
 * 要求 wordTexts 拼回整行文本。
 */
export const assignRhymeTail = (wordTexts, tailLength, weakChars = DEFAULT_WEAK_CHARS) => {
    const counts = new Array(wordTexts.length).fill(0);
    let remaining = tailLength;
    for (let index = wordTexts.length - 1; index >= 0 && remaining > 0; index -= 1) {
        const chars = Array.from(wordTexts[index]);
        let count = 0;
        let cursor = chars.length - 1;
        while (cursor >= 0 && remaining > 0) {
            const char = chars[cursor];
            if (/[\u4e00-\u9fff]/.test(char) && !weakChars.has(char)) {
                count += 1;
                remaining -= 1;
                cursor -= 1;
                continue;
            }
            if (/[A-Za-z]/.test(char)) {
                let start = cursor;
                while (start > 0 && /[A-Za-z]/.test(chars[start - 1])) start -= 1;
                count += 1;
                remaining -= 1;
                cursor = start - 1;
                continue;
            }
            cursor -= 1;
        }
        counts[index] = count;
    }
    return counts;
};

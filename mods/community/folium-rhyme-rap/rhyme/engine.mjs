// dev/folium/folium-rhyme-rap/rhyme/engine.mjs
// 押韵引擎 v2：把歌词逐字转成归一化的「韵母键」+ 韵基相似度打分。
// pinyin-pro 在模组的 vendor/ 里（mod 不能 import 裸包名），首次用到时才动态加载；
// 加载失败静默降级——所有键为空，歌词就是"无押韵"，调用方按 null 处理即可。
//
// v2 新增：
//   - finalSimilarity(a, b, bias)：韵腹 0.7 + 韵尾 0.3 的加权相似度，偏表直给——
//     近韵不再是"全等或没有"，方言韵库（libraries.mjs）用它放宽匹配。
//   - 行尾拉丁词韵尾键：undertaker/chaser/maker、young、low key 这些英文收尾
//     按后缀表给键（键记在词末字符位），能跟汉字链互押（young 入 ang）。
//
// 第三方模组集成：拷走 analysis.mjs + 本文件 + libraries.mjs，并把 vendor/pinyin-pro
// 一起拷走；想换发音实现可以只实现同样的 toFinalKeys 接口。

let engine = null;
let loading = null;

// zhi/chi/shi/ri/zi/ci/si 是「空韵母」：写出来的 i 和 ji/qi/xi 的 i 是两个元音，
// 不能算同韵。pinyin-pro 对两者给出的 final 都是 'i'，所以用声母区分。一/意（零声母 y）不算。
const EMPTY_RIME_INITIALS = new Set(['zh', 'ch', 'sh', 'r', 'z', 'c', 's']);
const EMPTY_RIME_KEY = '-i';

// 三个不规则拼写里藏着介音：iu = iou、ui = uei、un = uen。先展开再剥介音。
const expandIrregular = (key) => (key === 'iu' ? 'ou' : key === 'ui' ? 'ei' : key === 'un' ? 'en' : key);

// i/v 是元音本身的拼写：按十三辙归位（心 xin 与 恩 en 同辙「人辰」，星 xing 与 城 cheng 同辙「中东」）。
const SELF_VOWEL_SPELLINGS = { in: 'en', ing: 'eng', vn: 'en' };

// 剥掉介音后允许剩下的合法韵基（韵腹+韵尾）。
const RHYME_BASES = new Set(['a', 'o', 'e', 'er', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng']);

/**
 * 韵基（rhyme base）：韵母去掉介音 i/u/v 之后的部分。说唱与十三辙都把 ang/iang/uang
 * 算同一个韵（江阳辙），an/ian/üan 同韵（言前辙）——比较前先归到韵基，这是标准归一，
 * 不是近韵放宽。近韵由 finalSimilarity + 韵库偏表处理。
 */
const rhymeBase = (key) => {
    const expanded = expandIrregular(key);
    const selfVowel = SELF_VOWEL_SPELLINGS[expanded];
    if (selfVowel) return selfVowel;
    if (expanded.length > 1 && (expanded[0] === 'i' || expanded[0] === 'u' || expanded[0] === 'v')) {
        const remainder = expanded.slice(1);
        if (RHYME_BASES.has(remainder)) return remainder;
    }
    return expanded;
};

const normalizeFinal = (final, initial) => {
    const key = final.toLowerCase();
    if (key === 'i' && EMPTY_RIME_INITIALS.has(initial)) return EMPTY_RIME_KEY;
    return rhymeBase(key);
};

// ─── 行尾拉丁词的韵尾键 ───
// 只给行末最后一个英文单词发键（按后缀表，最长优先），键记在该词最后一个字符的
// 位置上，其余字符位为 ''。这样从行尾收集韵尾时英文词和一个汉字等价：
// maker/chaser/taker 同得 'er'，young 得 'ang' 能跟"痒"互押，key/see 得 'i'。
const LATIN_SUFFIX_KEYS = [
    ['ing', 'eng'],
    ['igh', 'ai'],
    ['ey', 'i'],
    ['ee', 'i'],
    ['ea', 'i'],
    ['ou', 'ou'],
    ['ow', 'ou'],
    ['ai', 'ai'],
    ['ay', 'ai'],
    ['ng', 'ang'],
    ['er', 'er'],
    ['or', 'er'],
    ['y', 'i'],
    ['an', 'an'],
    ['in', 'en'],
    ['un', 'en'],
    ['ong', 'ong'],
    ['ang', 'ang'],
    ['oo', 'u'],
];

const latinTailKey = (word) => {
    const lower = word.toLowerCase();
    for (const [suffix, key] of LATIN_SUFFIX_KEYS) {
        if (lower.length > suffix.length && lower.endsWith(suffix)) return key;
    }
    return '';
};

export { latinTailKey };

/** 行末最后一个英文词（允许其后缀着标点/空格），返回 [词, 末字符在码位序中的下标]，无则 null。 */
const lastLatinWord = (chars) => {
    let end = chars.length - 1;
    while (end >= 0 && !/[A-Za-z]/.test(chars[end])) end -= 1;
    if (end < 0) return null;
    let start = end;
    while (start > 0 && /[A-Za-z]/.test(chars[start - 1])) start -= 1;
    return [chars.slice(start, end + 1).join(''), end];
};

// ─── 相似度打分 ───

/** 韵基拆 韵腹+韵尾：韵尾只有 n/ng（鼻音尾），其余整体算韵腹。'-i'（空韵母）自成韵腹。 */
const decomposeKey = (key) => {
    if (key.endsWith('ng') && key.length > 2) return { nucleus: key.slice(0, -2), coda: 'ng' };
    if (key.endsWith('n') && key.length > 1) return { nucleus: key.slice(0, -1), coda: 'n' };
    return { nucleus: key, coda: '' };
};

/**
 * 两个韵基的相似度：完全相同 = 1；韵库偏表直给；否则按 韵腹(0.7) + 韵尾(0.3) 加权——
 * 韵腹相同韵尾不同（an/ang）得 0.7，韵腹不同韵尾相同（ai/ei）得 0.3。阈值语义见
 * libraries.mjs——普通话 0.9 等于只认全等。
 */
export const finalSimilarity = (a, b, biasPairs = {}) => {
    if (a === b) return 1;
    if (!a || !b) return 0;
    const pairKey = a <= b ? `${a}|${b}` : `${b}|${a}`;
    const biased = biasPairs[pairKey];
    if (typeof biased === 'number') return biased;
    const decomposedA = decomposeKey(a);
    const decomposedB = decomposeKey(b);
    return 0.7 * (decomposedA.nucleus === decomposedB.nucleus ? 1 : 0)
        + 0.3 * (decomposedA.coda === decomposedB.coda ? 1 : 0);
};

// ─── 引擎装载 ───

/** 引擎接口：text 的每个码位一个键，非汉字为 ''（行尾英文词除外，见 LATIN_SUFFIX_KEYS）。 */
export const loadRhymeEngine = () => {
    loading ??= import('../vendor/pinyin-pro/index.mjs').then(
        ({ pinyin }) => {
            engine = {
                toFinalKeys(text) {
                    const chars = Array.from(text);
                    const finals = pinyin(text, { pattern: 'final', toneType: 'none', type: 'array', v: true });
                    const initials = pinyin(text, { pattern: 'initial', toneType: 'none', type: 'array' });
                    if (finals.length !== chars.length || initials.length !== chars.length) {
                        // 键与码位一一对齐是定位不变量的前提；对不上就全部置空，行按无押韵处理。
                        return chars.map(() => '');
                    }
                    const keys = chars.map((_, index) => {
                        const final = finals[index];
                        return final ? rhymeBase(normalizeFinal(final, initials[index] ?? '')) : '';
                    });
                    // 行尾英文词：整个词一个键，记在词末字符位。
                    const latin = lastLatinWord(chars);
                    if (latin) {
                        const key = latinTailKey(latin[0]);
                        if (key) keys[latin[1]] = key;
                    }
                    return keys;
                },
            };
            return true;
        },
        (error) => {
            console.warn('[folium-rhyme-rap] 拼音引擎加载失败，押韵高亮不可用', error);
            return false;
        },
    );
    return loading;
};

export const isRhymeEngineReady = () => engine !== null;

/** 引擎实例；未就绪时是 null，调用方按"没有押韵数据"处理。 */
export const getRhymeEngine = () => engine;

/** 测试辅助：忘掉已加载的引擎，让测试能跑到"未就绪"路径。 */
export const resetRhymeEngineForTests = () => {
    engine = null;
    loading = null;
};

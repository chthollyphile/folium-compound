// dev/folium/folium-rhyme-rap/rhyme/libraries.mjs
// 韵库预设：押韵精度的"歌手韵库"机制。一个韵库 = 一个相似度阈值 + 一张近韵偏表，
// 描述某个歌手/方言的用韵习惯——说唱里通用的普通话规则抓不住的（成都话的白/黑、
// i/ɿ 互押），在韵库里放行。给新歌手定制 = 照 preset 的形状加一个对象，别的都不用动。
//
// 阈值语义：两个韵基的相似度 ≥ threshold 才算押上。1 = 完全相同；
// 相似度打分见 engine.finalSimilarity（韵腹 0.7 + 韵尾 0.3）。
// biasPairs 里的键值对直接给相似度（键按字典序 'a|e' 排列），优先于公式。

export const RHYME_LIBRARIES = {
    /** 普通话严格：只认完全相同的韵基。等价于 v1 的行为。 */
    mandarin: {
        id: 'mandarin',
        label: { 'zh-CN': '普通话（严格）', en: 'Mandarin (strict)' },
        threshold: 0.9,
        biasPairs: {},
    },
    /** 成都话：四川说唱的用韵习惯。白[bɛ]/黑[xɛ]同韵（ai/ei 相互），i/ɿ 邻韵互押。 */
    chengdu: {
        id: 'chengdu',
        label: { 'zh-CN': '成都话（四川说唱）', en: 'Chengdu (Sichuan rap)' },
        threshold: 0.78,
        biasPairs: {
            'ai|ei': 0.95, // 画的白 / 叫小黑
            '-i|i': 0.9,   // 方式 / 自己 / 意思 / 造诣
        },
    },
};

export const DEFAULT_LIBRARY_ID = 'mandarin';

/** 按预设 id 取韵库；未知 id 回退普通话（第三方传错不炸）。 */
export const resolveRhymeLibrary = (id) => RHYME_LIBRARIES[id] ?? RHYME_LIBRARIES[DEFAULT_LIBRARY_ID];

/**
 * biasPairs 的键格式。两个键按字典序排，'|' 分隔——查询时同样排序拼接，
 * 所以 'a|e' 和 'e|a' 是同一条。
 */
export const biasPairKey = (a, b) => (a <= b ? `${a}|${b}` : `${b}|${a}`);

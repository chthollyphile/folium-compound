// dev/folium/folium-rhyme-rap/rhyme/credits.mjs
// 名单行（staff credits）识别：词/曲/编曲/混音/乐手这类行不是演唱内容，
// 拿去参与押韵匹配只会污染分组、浪费颜色（v1 在《Wake Up》里把贝斯/吉他都排成了押韵组）。
// 宿主自己的 staff 策略模组拿不到，这里是一个自足的启发式——宁可漏判（名单行被当歌词
// 也只是不给它韵脚），不要误判（把歌词行当名单会丢真韵脚）。

/** 名单行的开头词（含现场版乐手名单常见的乐器/职位）。 */
const CREDIT_HEADS = new Set(Array.from([
    '词', '曲', '编曲', '编', '混音', '混', '母带', '统筹', '出品', '出品人', '发行',
    '制作', '制作人', '联合制作人', '监制', '执行制作', '录音', '录音师', '混音工程',
    '母带工程', '和声', '和音', '伴唱', '人声编辑', '现场版', '现场演出',
    '贝斯', '贝斯手', '鼓', '鼓手', '打击乐', '吉他', '吉他手', '键盘', '键盘手', '乐手',
    'DJ', 'Program', '弦乐', '管乐', '二胡', '琵琶', '古筝', '笛', '箫',
    '企划', '宣传', '文案', '封面', '设计', '摄影', 'MV', '导演',
]));

const CREDIT_HEAD_PATTERN = new RegExp(
    // 「现场版编曲：」「原版混音：」这类 版本前缀 + 名单头 的组合也认。
    `^\\s*(?:现场版|原版|Live版|live版|Live|live)?\\s*(?:${[...CREDIT_HEADS].join('|')})\\s*[:：/／]`,
);

/** "Wake Up (Live) - 王以太" 这类 标题 - 歌手 行：有连接线、够短、没有句读。 */
const looksLikeTitleLine = (text) => (
    /\s[-–—]\s/.test(text) && text.length <= 40 && !/[。！？，；]/.test(text)
);

/**
 * 这一行是不是名单/标题行。规则（按序）：
 *  1. 名单头 + 冒号/斜杠（"编曲：MAI"、"鼓手：LeShawn Harris"、"OP/SP：…"）
 *  2. OP/SP 开头无论带不带冒号
 *  3. "标题 - 歌手" 形态的短行
 * 有冒号但开头不是名单头的行（歌词里冒号对白很少见但存在）不当名单——漏判无害。
 */
export const isCreditLine = (text) => {
    const trimmed = String(text ?? '').trim();
    if (!trimmed) return true;
    if (/^(?:OP|SP)\b/i.test(trimmed)) return true;
    if (CREDIT_HEAD_PATTERN.test(trimmed)) return true;
    return looksLikeTitleLine(trimmed);
};

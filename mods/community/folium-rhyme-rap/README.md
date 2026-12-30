# 韵脚说唱 Rhyme Rap（Folium 社区模组）

![预览：韵脚说唱在 Folia 里的运行画面——多行歌词墙，韵脚按押韵组着色，右侧 Flow 分析侧栏](preview.jpg)

![version](https://img.shields.io/badge/version-2.1.3-2ea44f)
![license](https://img.shields.io/github/license/Leaderzhangyi/folium-rhyme-rap)
![folium](https://img.shields.io/badge/folium-1-orange)
![tested on Folia](https://img.shields.io/badge/Folia-0.8.6-blue)
![network requests](https://img.shields.io/badge/network%20requests-0-crimson)
![permissions](https://img.shields.io/badge/permissions-none-success)

莫奈式**多行歌词墙**的 Rap 风格动画 + 押韵精度套件 + Flow 分析侧栏。

## 它做什么

**歌词墙**（参考内置莫奈模式）：同屏 5 行（当前行上下各 2 行），当前行全亮逐字扫字，
邻行按距离递减（透明度/缩放/模糊），行进出带位移+模糊过渡；上下边缘渐隐。

**押韵识别**（单押/双押/三押）：

- **单押**：行尾 1 个实词音节的韵基相似（如「光 / 装」）
- **双押**：行尾 2 个实词音节逐一相似（如「伤心 / 放心」）
- **三押**：行尾 3 个都相似（如「想不开 / 放不开」、「play / low / key」的英文三连）

韵脚字按**押韵组**着色（同组同色、循环八色霓虹），韵尾后挂**组字母角标**（A/B/C…，
同字母 = 同押韵组）。韵脚只做颜色标记：莫奈刷子从左到右扫过时露出组色，无缩放无辉光。

**精度套件**（v2 的核心）：

| 机制 | 解决什么 |
| --- | --- |
| 韵基归一 | ang/iang/uang 同辙（江阳），an/ian/üan 同辙（言前），in→en、ing→eng 归位，空韵母（知/思）自成一类 |
| 虚词降权 | 「的了得勒嘛撒嗦噻哦…」不参与匹配与计数——"伪三押"（靠"的"凑的）消失 |
| 加权相似度 | 韵腹 0.7 + 韵尾 0.3 打分，按韵库阈值判押；不再是"全等或没有" |
| 韵库（歌手韵库） | 按歌手/方言放宽：成都话允许 白/黑（ai-ei）、方式/自己（-i-i）这类方言近韵 |
| 英文韵尾 | 行尾英文词按后缀给键：maker/chaser/taker 成组，young 入 ang，key 入 i |
| 名单行过滤 | 词/曲/编曲/乐手…名单行不参与判定与统计 |

声调不参与判定。

**Flow 分析侧栏**（可开关）：押韵率（有韵行占比）、节奏密度（音节/秒）、
押韵结构（组角标 + 韵尾样例 + 行数）、实时 BPM（模组内谱通量检测）。
只做可解释指标，没有综合评分——没有听感依据的"92/100"是假精度。

## 安装

1. **仓库内体验**：本模组在 `dev/folium/` 下，按约定**不签名、不被加载器自动扫描**——把整个文件夹复制到 `%APPDATA%\Folia\mods`（开发仓库运行时也可复制进仓库根的 `mods/`），重启应用。
2. **打包版**：把整个文件夹压成 zip，拖进「设置 → 模组」。
3. 在「设置 → 模组」里启用（社区模组首次启用需确认），然后到可视化选择器（快捷键 m）里选「**韵脚说唱**」。

本模组**不打任何网络请求**，拼音引擎（pinyin-pro，MIT）打包在 `vendor/` 里。

## 设置

| 设置 | 说明 |
| --- | --- |
| 押韵高亮 | 关掉后只保留演唱进度色 |
| 韵脚配色 | 霓虹（八色分组）/ 单色 |
| 押韵窗口 | 向前多少行内找同韵（默认 16，上限 32；横跨整段的长链调大） |
| 韵库 | 普通话（严格）/ 成都话（四川说唱） |
| 组角标 | 韵尾后的 A/B/C 字母牌开关 |
| Flow 分析侧栏 | 右侧指标卡片开关 |
| 字号 | 0.7–1.5× |

## 给一个歌手定制韵库（歌手韵库机制）

说唱歌手的用韵习惯是固定的——方言近韵、特色语气词。给新歌手定制只需在
`rhyme/libraries.mjs` 的 `RHYME_LIBRARIES` 里加一个预设：

```js
wangyitai: {
    id: 'wangyitai',
    label: { 'zh-CN': '王以太（成都话+）', en: 'Wang Yitai' },
    threshold: 0.75,                    // 更宽的近韵门槛
    biasPairs: {
        'ai|ei': 0.95,                  // 白/黑
        '-i|i': 0.9,                    // 方式/自己/意思
        // 按歌手实际用歌补充，键为两个韵基按字典序 '|' 连接
    },
},
```

然后在模组设置的 `rhymeLib` 选项里加一行 `{ value: 'wangyitai', label: … }` 即可。
调参方法：拿该歌手 2-3 首歌跑 `rhyme-probe`（仓库同级诊断脚本）人工核对，
漏的近韵进 `biasPairs`，误配的调高 threshold。

## 第三方样式集成（押韵 kit + Flow 工具）

| 文件 | 依赖 | 提供什么 |
| --- | --- | --- |
| `rhyme/analysis.mjs` | 零依赖（import engine 的相似度） | `analyzeRhymes(texts, engine, opts)` 主入口、`analyzeRhymeGroups` 纯层、`rhymeColorOf/TintOf/Badge`、`rhymeTailOrdinals/Indexes/Graphemes`、`assignRhymeTail`、`DEFAULT_WEAK_CHARS` |
| `rhyme/engine.mjs` | `../vendor/pinyin-pro/` | `loadRhymeEngine/getRhymeEngine().toFinalKeys`、`finalSimilarity(a, b, bias)` |
| `rhyme/libraries.mjs` | 零依赖 | `RHYME_LIBRARIES` 预设、`resolveRhymeLibrary` |
| `rhyme/credits.mjs` | 零依赖 | `isCreditLine(text)` 名单行识别 |
| `flow/stats.mjs` | 零依赖 | `computeFlowStats(lines, rhymes, opts)`、`syllableCount` |
| `flow/beatDetector.mjs` | 零依赖 | `createBeatDetector()`：`step(ctx.audio, time, dt, sensitivity)` + `bpm()` |

集成三步：

```js
import { analyzeRhymes, rhymeColorOf, rhymeGroupBadge, rhymeTailOrdinals } from './rhyme/analysis.mjs';
import { getRhymeEngine, loadRhymeEngine } from './rhyme/engine.mjs';
import { resolveRhymeLibrary } from './rhyme/libraries.mjs';
import { isCreditLine } from './rhyme/credits.mjs';

// 1. 歌词到达时（ctx.lines 一次挂载内固定）算一次整曲：
void loadRhymeEngine().then((ready) => {
  if (!ready) return; // 加载失败 = 无押韵数据，样式按普通歌词渲染
  const rhymes = analyzeRhymes(
    ctx.lines.map((line) => line.fullText),
    getRhymeEngine(),
    { window: 16, library: resolveRhymeLibrary('chengdu'), isCredit: isCreditLine },
  );
  // rhymes[i] = { group, depth: 1|2|3, tailLength, finalsKey, tailText } | null
});

// 2. 渲染时定位韵脚（字符序号，虚词已跳过、英文整词）：
const tail = new Set(rhymeTailOrdinals(line.fullText, rhymes[i].tailLength));
const color = rhymeColorOf(rhymes[i].group);
const badge = rhymeGroupBadge(rhymes[i].group); // 挂在韵尾后的组字母

// 3. 韵脚只做颜色标记：tail 里的字符给组色，莫奈刷子（mask 填充）从左到右扫过时露出；
//    唱过后保持组色——组归属留在屏幕上。
```

### 行为约定（与宿主一致的安全网）

- 任何引擎/分析结果都必须能**拼回原文**：键数组与码位一一对应；对不上时该行按无押韵处理。
- 引擎加载失败是**静默降级**：样式照常渲染，只是没有韵脚标记。
- 换歌词后必须重算（宿主换歌会重挂载模组）。
- `ctx.audio.getSpectrum()` 返回的数组宿主每帧复用，跨帧必须拷贝（beatDetector 已处理）。

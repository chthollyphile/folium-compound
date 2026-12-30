// dev/folium/folium-rhyme-rap/client.mjs
// 韵脚说唱 Rhyme Rap v2：莫奈式多行歌词墙 + 押韵精度套件 + Flow 分析侧栏。
//
// 排版参考内置「莫奈」模式：同屏 5 行（当前行上下各 2 行）的绝对定位轨道，当前行
// 全亮、邻行按距离递减（透明度/缩放/模糊）；当前行用莫奈的刷子填充从左到右扫过，
// 韵脚字按押韵组霓虹着色（只做颜色标记），韵尾后挂组字母角标（A/B/C…）。
// 右侧 Flow 侧栏：押韵率 / 节奏密度 / 押韵结构（角标+韵尾样例）/ 实时 BPM
// （模组内谱通量检测，参考 52hz）。
//
// 与样例模组相同的挂载约定：ctx.lines / ctx.song 一次挂载内固定（换歌重挂载）；
// 当前行 ctx.getLineIndex() 逐帧读；时间 ctx.onFrame + ctx.lyricTime；ctx.onChange
// 覆盖时间静止时的变化（主题/设置）；disposer 只做清理。
//
// 押韵判定全在模组侧：rhyme/engine.mjs（韵基+相似度+拉丁韵尾）、rhyme/analysis.mjs
// （虚词降权+分组）、rhyme/libraries.mjs（方言/歌手韵库）、rhyme/credits.mjs（名单行）。
// Flow：flow/stats.mjs（指标）+ flow/beatDetector.mjs（节拍）+ flow/panel.mjs（侧栏）。

import {
  analyzeRhymes,
  rhymeColorOf,
  rhymeGroupBadge,
  rhymeTailOrdinals,
  RHYME_COLORS,
} from './rhyme/analysis.mjs';
import { getRhymeEngine, loadRhymeEngine } from './rhyme/engine.mjs';
import { resolveRhymeLibrary } from './rhyme/libraries.mjs';
import { isCreditLine } from './rhyme/credits.mjs';
import { computeFlowStats } from './flow/stats.mjs';
import { createBeatDetector } from './flow/beatDetector.mjs';
import { mountFlowPanel } from './flow/panel.mjs';

/** 同屏窗口：当前行上下各 2 行（与莫奈一致）。 */
const RAIL_BEFORE = 2;
const RAIL_AFTER = 2;
/** 当前行的锚点在歌词墙高度的 46% 处（莫奈同款）。 */
const ANCHOR_RATIO = 0.46;
/** 行间距：活动行邻位 18px，其余 12px（莫奈的节奏感）。 */
const GAP_ACTIVE_PX = 18;
const GAP_IDLE_PX = 12;
/** 行进出过渡（进入/离开的位移与模糊）。 */
const LINE_TRANSITION = 'opacity 0.28s ease, filter 0.28s ease, transform 0.28s ease';
const ENTER_SHIFT_PX = 34;
const EXIT_SHIFT_PX = 38;

const settings = [
  {
    key: 'highlight',
    type: 'boolean',
    label: { 'zh-CN': '押韵高亮', en: 'Rhyme highlight' },
    description: {
      'zh-CN': '行尾押韵（单押/双押/三押）的韵脚字按押韵组着色；关掉后只有演唱进度色',
      en: 'Color the rhyming line tails (single/double/triple) by rhyme group; off leaves only the sing progress color',
    },
    defaultValue: true,
  },
  {
    key: 'palette',
    type: 'select',
    label: { 'zh-CN': '韵脚配色', en: 'Rhyme palette' },
    options: [
      { value: 'neon', label: { 'zh-CN': '霓虹（八色分组）', en: 'Neon (8 group colors)' } },
      { value: 'mono', label: { 'zh-CN': '单色（所有组同色）', en: 'Mono (one color for all groups)' } },
    ],
    defaultValue: 'neon',
  },
  {
    key: 'window',
    type: 'number',
    label: { 'zh-CN': '押韵窗口', en: 'Rhyme window' },
    description: {
      'zh-CN': '向前多少行内找同韵；副歌复现靠它归组，横跨整段的长链调大',
      en: 'How many lines back a match may reach; chorus reprises rely on it, raise it for song-long chains',
    },
    min: 2,
    max: 32,
    step: 1,
    defaultValue: 16,
  },
  {
    key: 'rhymeLib',
    type: 'select',
    label: { 'zh-CN': '韵库', en: 'Rhyme library' },
    description: {
      'zh-CN': '按歌手/方言放宽押韵判定：成都话允许 白/黑（ai-ei）、方式/自己（-i-i）这类方言近韵',
      en: 'Loosen rhyme matching per artist/dialect: Chengdu allows ai-ei (白/黑) and -i-i (方式/自己) pairs',
    },
    options: [
      { value: 'mandarin', label: { 'zh-CN': '普通话（严格）', en: 'Mandarin (strict)' } },
      { value: 'chengdu', label: { 'zh-CN': '成都话（四川说唱）', en: 'Chengdu (Sichuan rap)' } },
    ],
    defaultValue: 'mandarin',
  },
  {
    key: 'badges',
    type: 'boolean',
    label: { 'zh-CN': '组角标', en: 'Group badges' },
    description: {
      'zh-CN': '韵尾后挂组字母牌（A/B/C…），同字母即同一押韵组',
      en: 'Attach a group letter (A/B/C…) after each rhyme tail; same letter = same rhyme group',
    },
    defaultValue: true,
  },
  {
    key: 'panel',
    type: 'boolean',
    label: { 'zh-CN': 'Flow 分析侧栏', en: 'Flow panel' },
    description: {
      'zh-CN': '右侧显示押韵率、节奏密度、押韵结构和实时 BPM（模组内检测节拍）',
      en: 'Show rhyme rate, syllable density, rhyme structure and live BPM (detected in-mod) on the right',
    },
    defaultValue: true,
  },
  {
    key: 'fontScale',
    type: 'number',
    label: { 'zh-CN': '字号', en: 'Text size' },
    min: 0.7,
    max: 1.5,
    step: 0.05,
    defaultValue: 1,
  },
];

// ─── 逐字时间轴：行内逐词时间，没有词时间就整行均分（与官方样例同一策略）。 ───
const buildCharTimings = (line) => {
  if (line.words.length > 0) {
    const timings = [];
    line.words.forEach((word) => {
      const chars = Array.from(word.text);
      const duration = Math.max(0.001, word.endTime - word.startTime);
      chars.forEach((char, index) => {
        timings.push({
          char,
          start: word.startTime + (duration * index) / chars.length,
          end: word.startTime + (duration * (index + 1)) / chars.length,
        });
      });
    });
    return timings;
  }
  const chars = Array.from(line.fullText);
  const duration = Math.max(0.001, line.endTime - line.startTime);
  return chars.map((char, index) => ({
    char,
    start: line.startTime + (duration * index) / chars.length,
    end: line.startTime + (duration * (index + 1)) / chars.length,
  }));
};

// ─── 换行测量：canvas measureText 估算一行占几行（结果缓存，不逐帧测）。 ───
const createWrapMeasurer = () => {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const cache = new Map();
  return (text, fontPx, fontFamily, weight, maxWidth) => {
    const font = `${weight} ${fontPx}px ${fontFamily}`;
    const key = `${text.length}|${text}|${font}|${Math.round(maxWidth)}`;
    const cached = cache.get(key);
    if (cached) return cached;
    context.font = font;
    const width = context.measureText(text).width;
    const lines = Math.max(1, Math.ceil(width / Math.max(80, maxWidth)));
    if (cache.size > 400) cache.clear();
    cache.set(key, lines);
    return lines;
  };
};

const mountRapFlow = (folium, container, ctx) => {
  const measurer = createWrapMeasurer();
  const beatDetector = createBeatDetector();

  const shell = document.createElement('div');
  shell.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
  const rail = document.createElement('div');
  rail.style.cssText = [
    'position:absolute', 'left:50%', 'transform:translateX(-50%)',
    'width:min(86%, 980px)', 'top:10%', 'bottom:6%',
    'pointer-events:none',
    'mask-image:linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)',
    '-webkit-mask-image:linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)',
  ].join(';');
  shell.appendChild(rail);
  container.appendChild(shell);

  let flowPanel = null;

  // 演唱行清单：空行与名单行（词/曲/编曲/乐手…）不占歌词墙的槽位，也不参与押韵。
  const singableIndexes = [];
  (ctx.lines ?? []).forEach((line, index) => {
    if (line.fullText && !isCreditLine(line.fullText)) singableIndexes.push(index);
  });
  /** 宿主锚点 → 展示锚点：落在名单行/空行/行间时，吸附到最近的上一个演唱行。 */
  const displayAnchorOf = (anchor) => {
    let result = null;
    for (const index of singableIndexes) {
      if (index <= anchor) result = index;
      else break;
    }
    return result;
  };

  // ─── 押韵数据：每歌重挂载时算一次；引擎晚到、韵库/窗口设置变化时重算。 ───
  let rhymes = null;
  let analysisKey = '';
  let analysisEngine = null;
  const ensureAnalysis = (settingsValues) => {
    if (!ctx.lines || ctx.lines.length === 0) {
      rhymes = null;
      return;
    }
    const key = `${settingsValues.window}|${settingsValues.rhymeLib}|${ctx.lines.length}`;
    if (rhymes && analysisKey === key) return;
    if (!analysisEngine) {
      rhymes = null;
      return;
    }
    rhymes = analyzeRhymes(
      ctx.lines.map((line) => line.fullText),
      analysisEngine,
      {
        window: Math.round(settingsValues.window),
        library: resolveRhymeLibrary(settingsValues.rhymeLib),
        isCredit: isCreditLine,
      },
    );
    analysisKey = key;
  };

  let currentSettings = null;
  // 设置读取的唯一入口：懒拉取并缓存（同一对象直到用户改动），onChange 里置空失效。
  const settingsOf = () => (currentSettings ??= ctx.getSettings() ?? {});

  const getStats = () => {
    ensureAnalysis(settingsOf());
    return computeFlowStats(ctx.lines ?? [], rhymes, {
      isCredit: isCreditLine,
      topGroups: 5,
    });
  };

  // 拼音引擎懒加载：就绪前先走无押韵状态，就绪后重算并整墙重绘。
  void loadRhymeEngine().then((ready) => {
    if (!ready) return;
    analysisEngine = getRhymeEngine();
    rhymes = null;
    ensureAnalysis(settingsOf());
    renderedAnchor = -2;
    rebuild();
    paint(ctx.lyricTime.get());
    flowPanel?.refresh();
  });

  const fontPxOf = (settingsValues) => {
    const base = Math.min(Math.max(1.34 * 16, window.innerWidth * 0.0275), 2.28 * 16);
    return base * ctx.getDisplay().lyricsFontScale * settingsValues.fontScale;
  };

  const groupColorOf = (settingsValues, group) => (
    settingsValues.palette === 'mono' ? RHYME_COLORS[0] : rhymeColorOf(group)
  );

  const applyTheme = () => {
    const settingsValues = settingsOf();
    const theme = ctx.getTheme();
    const fontFamily = folium.theme.resolveFontStack(theme);
    const weight = folium.theme.resolveFontWeight(theme, 600);
    const fontPx = fontPxOf(settingsValues);
    rail.style.fontFamily = fontFamily;
    rail.style.fontWeight = String(weight);
    rail.style.fontSize = `${fontPx}px`;
    shell.style.setProperty('--rap-dim', theme.isDaylight ? 'rgba(0,0,0,0.32)' : 'rgba(255,255,255,0.34)');
    shell.style.setProperty('--rap-ink', theme.primaryColor);
    shell.style.setProperty('--rap-accent', theme.accentColor);
    return { settingsValues, fontFamily, weight, fontPx };
  };

  // ─── 行元素池：key = 行号，进出带过渡，不整墙重建。 ───
  const rendered = new Map();
  const exiting = new Set();
  let renderedAnchor = -2;

  const toneOf = (distance) => {
    if (distance === 0) return { opacity: 1, blur: 0, scale: 1 };
    if (distance > 0) {
      // 下方未唱：随距离衰减（莫奈数值）。
      const decay = Math.pow(0.9, distance - 1);
      return {
        opacity: Math.max(0.36, 0.72 * decay),
        blur: Math.min(3, 0.7 + 0.8 * distance),
        scale: Math.max(0.68, 0.72 * decay),
      };
    }
    // 上方已唱：淡出更狠。
    const d = -distance;
    return {
      opacity: Math.max(0.28, 0.52 - 0.12 * (d - 1)),
      blur: Math.min(3, 1.1 + 0.7 * d),
      scale: 1,
    };
  };

  const buildLineEl = (index, settingsValues) => {
    const line = ctx.lines[index];
    const el = document.createElement('div');
    el.style.cssText = [
      'position:absolute', 'left:0', 'right:0',
      'text-align:center', 'line-height:1.38', 'letter-spacing:0.02em',
      'white-space:pre-wrap', 'word-break:break-word',
      'transform-origin:50% 100%', 'will-change:transform,filter,opacity',
      `transition:${LINE_TRANSITION}`,
    ].join(';');

    const rhyme = settingsValues.highlight ? rhymes?.[index] ?? null : null;
    const rhymeOrdinals = rhyme
      ? new Set(rhymeTailOrdinals(line.fullText, rhyme.tailLength))
      : null;
    const groupColor = rhyme ? groupColorOf(settingsValues, rhyme.group) : null;

    // 莫奈刷子：两层同构文本，底 = 未唱的暗色，面 = 已唱的亮色（含韵脚组色），
    // 面层用 mask 从左到右揭示，边缘 22px 渐变就是笔刷的湿边。
    const baseLayer = document.createElement('div');
    baseLayer.style.cssText = 'position:relative;color:var(--rap-dim);';
    const overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:absolute', 'inset:0', '--fill:0px',
      '-webkit-mask-image:linear-gradient(90deg, #000 0, #000 max(0px, calc(var(--fill) - 22px)), rgba(0,0,0,0.4) var(--fill), transparent calc(var(--fill) + 7px))',
      'mask-image:linear-gradient(90deg, #000 0, #000 max(0px, calc(var(--fill) - 22px)), rgba(0,0,0,0.4) var(--fill), transparent calc(var(--fill) + 7px))',
    ].join(';');
    el.appendChild(baseLayer);
    el.appendChild(overlay);

    const spans = [];
    buildCharTimings(line).forEach(({ char, start, end }, ordinal) => {
      const isRhyme = rhymeOrdinals?.has(ordinal) ?? false;
      const mkSpan = (layer, bright) => {
        const span = document.createElement('span');
        span.textContent = char;
        span.style.cssText = 'display:inline-block;white-space:pre;';
        if (bright && isRhyme) span.style.color = groupColor;
        else if (bright) span.style.color = 'var(--rap-ink)';
        layer.appendChild(span);
        return span;
      };
      mkSpan(baseLayer, false);
      const spanEl = mkSpan(overlay, true);
      spans.push({ el: spanEl, start, end, isRhyme, rhymeColor: groupColor, x: 0, width: 0 });
    });

    // 组角标：韵尾之后挂组字母牌。底层放同尺寸的隐形牌占位，两层文本保持对齐。
    let badge = null;
    if (rhyme && settingsValues.badges && groupColor) {
      const mkBadge = (layer, ghost) => {
        const b = document.createElement('span');
        b.textContent = rhymeGroupBadge(rhyme.group);
        b.style.cssText = [
          'display:inline-block', 'margin-left:0.35em', 'vertical-align:super',
          'font-size:0.42em', 'font-weight:700', 'line-height:1',
          'padding:0.14em 0.42em', 'border-radius:0.4em',
        ].join(';');
        if (ghost) {
          b.style.visibility = 'hidden';
        } else {
          b.style.color = groupColor;
          b.style.border = '1.5px solid ' + groupColor;
          b.style.background = groupColor + '1e';
        }
        layer.appendChild(b);
        return b;
      };
      mkBadge(baseLayer, true);
      badge = mkBadge(overlay, false);
    }

    rail.appendChild(el);
    // 量 overlay 每个 span 的横向位置：刷子填充推进用（一行一次）。
    spans.forEach((span) => {
      span.x = span.el.offsetLeft;
      span.width = span.el.offsetWidth;
    });
    return { el, overlay, overlayWidth: overlay.offsetWidth || 1, spans, badge, lineIndex: index };
  };

  const applyTone = (entry, distance, y, fontPx) => {
    const tone = toneOf(distance);
    entry.el.style.opacity = String(tone.opacity);
    entry.el.style.filter = tone.blur > 0.05 ? `blur(${tone.blur.toFixed(2)}px)` : 'none';
    entry.el.style.transform = `translateY(${y.toFixed(1)}px) scale(${tone.scale.toFixed(3)})`;
    entry.el.style.zIndex = distance === 0 ? '2' : '1';
    entry.el.style.fontSize = `${fontPx}px`;
  };

  const enterPose = (el, fromBelow) => {
    el.style.opacity = '0';
    el.style.filter = 'blur(5px)';
    el.style.transform = `translateY(${fromBelow ? ENTER_SHIFT_PX : -ENTER_SHIFT_PX}px) scale(0.86)`;
  };

  const exitPose = (el, wasBelow) => {
    el.style.opacity = '0';
    el.style.filter = 'blur(6px)';
    el.style.transform = `translateY(${wasBelow ? EXIT_SHIFT_PX : -EXIT_SHIFT_PX}px) scale(0.9)`;
  };

  /** 窗口重建：展示锚点变了才进来。间奏/行间冻结当前墙（不清空、不滑动）。 */
  const rebuild = () => {
    const { settingsValues, fontFamily, weight, fontPx } = applyTheme();
    const rawAnchor = ctx.staticMode && ctx.staticLineIndex !== null
      ? ctx.staticLineIndex
      : ctx.getLineIndex();
    const anchor = displayAnchorOf(rawAnchor);
    // 行间（无演唱行可展示）与间奏：保持上一次的墙，不做任何进出——这就是"突然下滑出空白"的根源修复。
    if (anchor === null || anchor === renderedAnchor) return;
    renderedAnchor = anchor;
    const railHeight = rail.clientHeight || Math.round(window.innerHeight * 0.52);
    const railWidth = rail.clientWidth || Math.round(window.innerWidth * 0.86);
    const lineHeight = fontPx * 1.38 * 1.15;

    const keep = new Set();
    // 窗口在"演唱行清单"上取（当前行上下各 2 个演唱行），名单行/空行不占槽位。
    const anchorPos = singableIndexes.indexOf(anchor);
    const entries = [];
    for (
      let pos = Math.max(0, anchorPos - RAIL_BEFORE);
      pos <= Math.min(singableIndexes.length - 1, anchorPos + RAIL_AFTER);
      pos += 1
    ) {
      const index = singableIndexes[pos];
      const line = ctx.lines[index];
      const wraps = measurer(line.fullText, fontPx, fontFamily, weight, railWidth);
      entries.push({ index, height: wraps * lineHeight });
    }
    const activeEntry = entries.find((entry) => entry.index === anchor);
    const above = entries.filter((entry) => entry.index < anchor);
    const gapOf = (distance) => (Math.abs(distance) === 1 ? GAP_ACTIVE_PX : GAP_IDLE_PX);
    const aboveTotal = above.reduce((sum, entry) => sum + entry.height, 0)
      + above.reduce((sum, entry) => sum + gapOf(entry.index - anchor), 0);
    let cursor = railHeight * ANCHOR_RATIO
      - (activeEntry ? activeEntry.height / 2 : lineHeight / 2)
      - aboveTotal;
    for (const entry of entries) {
      keep.add(entry.index);
      const distance = entry.index - anchor;
      let existing = rendered.get(entry.index);
      if (!existing) {
        existing = buildLineEl(entry.index, settingsValues);
        rendered.set(entry.index, existing);
        enterPose(existing.el, distance > 0);
        // 强制一次重排让过渡生效。
        void existing.el.offsetHeight;
      } else if (exiting.has(entry.index)) {
        // 退出中又被窗口纳回（快速换行）：取消移除，拉回正常姿态，避免残影闪烁。
        if (existing.removeTimer) {
          clearTimeout(existing.removeTimer);
          existing.removeTimer = null;
        }
        exiting.delete(entry.index);
      }
      applyTone(existing, distance, cursor, fontPx);
      cursor += entry.height + gapOf(distance);
    }

    // 不在新窗口里的行：走退出姿态后移除。
    rendered.forEach((entry, index) => {
      if (keep.has(index) || exiting.has(index)) return;
      exiting.add(index);
      exitPose(entry.el, anchor >= 0 && index > anchor);
      entry.removeTimer = setTimeout(() => {
        entry.el.remove();
        rendered.delete(index);
        exiting.delete(index);
      }, 300);
    });
  };

  const paint = (timeSec) => {
    const settingsValues = settingsOf();
    ensureAnalysis(settingsValues);
    rebuild();

    const activeIndex = ctx.staticMode && ctx.staticLineIndex !== null ? ctx.staticLineIndex : ctx.getLineIndex();

    // 行间（宿主索引 -1）：冻结上一帧的刷子填充与 tone。否则每一行的空隙里
    // 所有亮色层（含韵脚组色）会瞬间归零变暗、下一行开始又亮回来——整墙闪烁。
    if (activeIndex < 0) {
      flowPanel?.tick(ctx.getDisplay().showText);
      return;
    }

    rendered.forEach((entry) => {
      const isActive = entry.lineIndex === activeIndex;

      // ─── 莫奈刷子：整行从左到右连续填充，软边缘扫过 ───
      let fillPx;
      if (!isActive) {
        fillPx = entry.lineIndex < activeIndex ? entry.overlayWidth + 60 : 0;
      } else {
        const last = entry.spans[entry.spans.length - 1];
        if (!last || timeSec < entry.spans[0].start) {
          fillPx = 0;
        } else if (timeSec >= last.end) {
          fillPx = entry.overlayWidth + 60;
        } else {
          const span = entry.spans.find((s) => timeSec >= s.start && timeSec < s.end) ?? last;
          const progress = (timeSec - span.start) / Math.max(0.001, span.end - span.start);
          fillPx = span.x + span.width * Math.min(1, Math.max(0, progress));
        }
      }
      entry.overlay.style.setProperty('--fill', `${fillPx.toFixed(1)}px`);
      // 韵脚只用颜色标记：组色由面层字色给出，刷子扫过即亮，无缩放无辉光。
    });

    flowPanel?.tick(ctx.getDisplay().showText);
  };

  // 每帧：时间推进 + 节拍检测（BPM 侧 500ms 节流刷新；用宿主帧时间戳计时节流）。
  let lastTime = ctx.lyricTime.get();
  let lastBpmRefresh = 0;
  ctx.onFrame((frameTimestamp) => {
    const time = ctx.lyricTime.get();
    const dt = Math.max(0, Math.min(0.1, time - lastTime));
    lastTime = time;
    if (ctx.getDisplay().showText) {
      beatDetector.step(ctx.audio, time, dt, 1);
    }
    if (frameTimestamp - lastBpmRefresh > 500) {
      lastBpmRefresh = frameTimestamp;
      flowPanel?.refreshBpm();
    }
    paint(time);
  });

  applyTheme();
  ensureAnalysis(settingsOf());
  rebuild();
  paint(ctx.lyricTime.get());
  if (settingsOf().panel) {
    flowPanel = mountFlowPanel(container, ctx, { getStats, beatDetector });
  }

  ctx.onChange(() => {
    const previous = settingsOf();
    currentSettings = null; // 失效缓存，让 settingsOf() 拉到新设置
    const settingsValues = settingsOf();
    if (settingsValues.panel && !flowPanel) {
      flowPanel = mountFlowPanel(container, ctx, { getStats, beatDetector });
    } else if (!settingsValues.panel && flowPanel) {
      flowPanel.dispose();
      flowPanel = null;
    }
    // 窗口/韵库变了要重算；任何设置变化都强制整墙按新 tone 重建。
    if (previous.window !== settingsValues.window || previous.rhymeLib !== settingsValues.rhymeLib) {
      rhymes = null;
    }
    ensureAnalysis(settingsValues);
    renderedAnchor = -2;
    rebuild();
    paint(ctx.lyricTime.get());
    flowPanel?.refresh();
  });

  return () => {
    shell.remove();
    flowPanel?.dispose();
    flowPanel = null;
    rendered.clear();
    exiting.clear();
  };
};

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'rap-flow',
    label: { 'zh-CN': '韵脚说唱', en: 'Rhyme Rap' },
    order: 440,
    mount: (container, ctx) => mountRapFlow(folium, container, ctx),
    settings,
  });
}

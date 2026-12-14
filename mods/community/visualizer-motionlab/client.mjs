// mods/visualizer-motionlab/client.mjs
// 动字实验台：三种动字范式，共用一个时间轴。
//
// 设计上的两条硬规矩：
//   - 全部画面从「歌词时间 + ctx.audio」现算，不用 CSS transition。
//     暂停、拖动、导出换帧都要能瞬间落到正确状态，动画不能靠补间"追上去"。
//   - 不接管背景、不接管字幕层：宿主照常画封面与模糊底，这里只写字。
//
// 三个模式：
//   wipe    遮罩上推——每行从裁切线里升起，逐词点亮，行下有进度条
//   liquid  液态——逐字正弦形变，字重/宽度跟着音量和相位走
//   squeeze 3D 挤压——逐词从纵深冲进镜头，落定时闪一下光

//
// 操作台（独立引擎界面）的页面在 consolePage.mjs，srcdoc 塞进浮层 iframe。

import { consoleHtml, consoleScript } from './consolePage.mjs';
import { OPTIONS, KEYS } from './options.mjs';
import { PRESETS } from './presets.mjs';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t) => { const x = clamp01(t); return 1 - (1 - x) * (1 - x) * (1 - x); };
const easeOutSoft = (t) => { const x = clamp01(t); return 1 - (1 - x) * (1 - x); };

/** 这一行什么时候该从屏幕上退掉（宿主给的是 renderEndTime，没有就退回 endTime）。 */
const lineEndTime = (line) => {
  const hint = line && line.renderHints && Number(line.renderHints.renderEndTime);
  if (Number.isFinite(hint) && hint > 0) return hint;
  return Number.isFinite(line.endTime) ? line.endTime : line.startTime + 3;
};

/**
 * 当前该画哪一行。
 * 宿主在句间会返回 -1，这里保留上一行再撑 0.7 秒，让淡出有时间做完。
 */
const lineAt = (ctx, time) => {
  if (ctx.staticMode && typeof ctx.staticLineIndex === 'number') return ctx.staticLineIndex;
  const lines = ctx.lines || [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (time >= line.startTime - 0.05 && time <= lineEndTime(line) + 0.7) return i;
  }
  try {
    const i = ctx.getLineIndex();
    return typeof i === 'number' ? i : -1;
  } catch { return -1; }
};

/** 一行拆成词 → 字，字带自己的起止（词按字数均分）。 */
const splitLine = (line) => {
  const words = (line.words && line.words.length)
    ? line.words
    : [{ text: line.fullText, startTime: line.startTime, endTime: line.endTime }];
  return words.map((word) => {
    const text = String(word.text || '');
    const start = Number.isFinite(word.startTime) ? word.startTime : line.startTime;
    const end = Number.isFinite(word.endTime) && word.endTime > start ? word.endTime : line.endTime;
    const span = Math.max(0.001, end - start);
    const count = Math.max(1, Array.from(text).length);
    const chars = Array.from(text).map((ch, i) => ({
      ch,
      start: start + (span * i) / count,
      end: start + (span * (i + 1)) / count,
    }));
    return { text, start, end, chars };
  });
};

const lineStyle = (folium, theme) => {
  const primary = theme.primaryColor || '#f4f4f5';
  const accent = theme.accentColor || primary;
  const dim = theme.secondaryColor || primary;
  let fontStack = '';
  let weight = 600;
  try { fontStack = folium.theme.resolveFontStack(theme) || ''; } catch { fontStack = ''; }
  try { weight = folium.theme.resolveFontWeight(theme, 600) || 600; } catch { weight = 600; }
  return { primary, accent, dim, fontStack, weight, isDaylight: Boolean(theme.isDaylight) };
};

/** 建一行：词是 inline-block（3D 要按词推），字在里面 inline-block（能自己动）。 */
const buildLine = (line, look) => {
  const el = document.createElement('div');
  el.style.cssText = [
    'text-align:center', 'line-height:1.32', 'letter-spacing:0.02em',
    'word-break:normal', 'overflow-wrap:normal',
  ].join(';');
  const words = splitLine(line).map((word) => {
    const wEl = document.createElement('span');
    wEl.style.cssText = 'display:inline-block;max-width:100%;white-space:normal;transform-style:preserve-3d;';
    const chars = word.chars.map((c) => {
      const s = document.createElement('span');
      s.textContent = c.ch;
      s.style.cssText = 'display:inline-block;white-space:pre;will-change:transform;';
      wEl.appendChild(s);
      return { el: s, start: c.start, end: c.end };
    });
    // 词与词之间补一口气：中日文没有空格，用一段固定留白，别塞真空格（会把行拉得很散）
    const gap = document.createElement('span');
    gap.style.cssText = 'display:inline-block;width:0.11em;';
    el.appendChild(wEl);
    el.appendChild(gap);
    return { el: wEl, start: word.start, end: word.end, chars, lit: null };
  });
  return { el, words };
};

const mountCommon = (folium, container, ctx, kind) => {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  container.appendChild(root);

  // 只压字底下一条窄渐变，保证浅色封面上也读得清；不铺满整屏。
  const scrim = document.createElement('div');
  scrim.style.cssText = 'position:absolute;left:0;right:0;bottom:0;height:52%;pointer-events:none;';
  root.appendChild(scrim);

  const stage = document.createElement('div');
  stage.style.cssText = [
    'position:absolute', 'inset:0', 'box-sizing:border-box',
    'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center',
    'padding:0 7%',
  ].join(';');
  if (kind === 'squeeze') stage.style.perspective = '900px';
  if (kind === 'squeeze') stage.style.perspectiveOrigin = '50% 42%';
  root.appendChild(stage);

  let size = { width: 0, height: 0 };
  let index = -1;
  let built = null;
  let nextBuilt = null;

  const settings = () => {
    try { return ctx.getSettings() || {}; } catch { return {}; }
  };
  const intensity = () => {
    const v = Number(settings().intensity);
    return Number.isFinite(v) && v > 0 ? v : 1;
  };

  const readSize = () => {
    if (size.width > 0 && size.height > 0) return size;
    const rect = typeof container.getBoundingClientRect === 'function' ? container.getBoundingClientRect() : null;
    size = {
      width: Math.max(1, (rect && rect.width) || container.clientWidth || window.innerWidth),
      height: Math.max(1, (rect && rect.height) || container.clientHeight || window.innerHeight),
    };
    return size;
  };

  /* 字号跟着舞台短边走：桌面大、手机小，和芙莉亚内建样式的手感对齐。 */
  const fontPx = () => {
    const { width, height } = readSize();
    let scale = 1;
    try { scale = Number(ctx.getDisplay().lyricsFontScale) || 1; } catch { scale = 1; }
    const base = Math.min(width, height) * (kind === 'squeeze' ? 0.092 : 0.086);
    return Math.max(18, Math.min(104, base)) * scale;
  };

  let look = lineStyle(folium, ctx.getTheme());
  let appliedKey = '';

  const applyLook = () => {
    const key = `${look.primary}|${look.accent}|${look.dim}|${look.fontStack}|${look.weight}|${Math.round(fontPx())}`;
    if (key === appliedKey) return;
    appliedKey = key;
    scrim.style.background = look.isDaylight
      ? 'linear-gradient(to top, rgba(255,255,255,0.52), rgba(255,255,255,0) 62%)'
      : 'linear-gradient(to top, rgba(0,0,0,0.46), rgba(0,0,0,0) 62%)';
    if (!built) return;
    built.el.style.fontFamily = look.fontStack;
    built.el.style.fontWeight = String(look.weight);
    built.el.style.fontSize = `${fontPx().toFixed(1)}px`;
    built.el.style.color = look.primary;
  };

  const rebuild = (i) => {
    index = i;
    stage.replaceChildren();
    built = null;
    nextBuilt = null;
    const line = i >= 0 ? ctx.lines[i] : null;
    if (!line) return;

    built = buildLine(line, look);
    built.el.style.fontFamily = look.fontStack;
    built.el.style.fontWeight = String(look.weight);
    built.el.style.fontSize = `${fontPx().toFixed(1)}px`;
    built.el.style.color = look.primary;
    built.el.style.willChange = 'transform,opacity';

    if (kind === 'wipe') {
      // 主句塞进裁切窗口，下一句在下面垫一层，交代"还有一句"。
      const mask = document.createElement('div');
      mask.style.cssText = 'position:relative;width:100%;overflow:hidden;padding:0.14em 0 0.06em;box-sizing:border-box;';
      mask.appendChild(built.el);
      stage.appendChild(mask);

      // 进度条紧贴当前句下方，两端做淡出，别像一根孤零零的横杠。
      const ruleWrap = document.createElement('div');
      ruleWrap.style.cssText = [
        'position:relative', 'width:min(46%, 460px)', 'height:2px', 'margin-top:0.62em',
        `background:${look.accent}22`, 'border-radius:2px', 'overflow:hidden',
        '-webkit-mask-image:linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)',
        'mask-image:linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)',
      ].join(';');
      const rule = document.createElement('div');
      rule.style.cssText = `position:absolute;inset:0;background:${look.accent};transform-origin:0 50%;transform:scaleX(0);`;
      ruleWrap.appendChild(rule);
      stage.appendChild(ruleWrap);
      built.rule = rule;

      const next = i + 1 < ctx.lines.length ? ctx.lines[i + 1] : null;
      if (next) {
        nextBuilt = buildLine(next, look);
        nextBuilt.el.style.marginTop = '0.58em';
        nextBuilt.el.style.opacity = '0.46';
        nextBuilt.el.style.fontSize = `${(fontPx() * 0.46).toFixed(1)}px`;
        nextBuilt.el.style.color = look.dim;
        nextBuilt.el.style.fontFamily = look.fontStack;
        nextBuilt.el.style.fontWeight = '450';
        stage.appendChild(nextBuilt.el);
      }

      built.nextPart = nextBuilt;
      appliedKey = '';
    } else if (kind === 'glitch') {
      // 正片 + 一条错位色带（同内容再做一层，只在爆点上露出来）
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:relative;width:100%;';
      wrap.appendChild(built.el);

      const clone = buildLine(line, look);
      clone.el.style.position = 'absolute';
      clone.el.style.inset = '0';
      clone.el.style.fontFamily = look.fontStack;
      clone.el.style.fontWeight = String(look.weight);
      clone.el.style.fontSize = `${fontPx().toFixed(1)}px`;
      clone.el.style.lineHeight = '1.32';
      clone.el.style.letterSpacing = '0.02em';
      clone.el.style.color = look.accent;
      clone.el.style.opacity = '0';
      clone.el.style.pointerEvents = 'none';
      clone.el.style.mixBlendMode = 'screen';
      wrap.appendChild(clone.el);
      stage.appendChild(wrap);
      built.clone = clone;

      const scan = document.createElement('div');
      scan.style.cssText = [
        'position:absolute', 'inset:0', 'pointer-events:none', 'opacity:0.075',
        'background:repeating-linear-gradient(0deg, rgba(255,255,255,.5) 0 1px, rgba(0,0,0,0) 1px 4px)',
      ].join(';');
      root.appendChild(scan);
      built.scan = scan;
      appliedKey = '';
    } else if (kind === 'stack') {
      // 卡点堆叠：词按顺序砸到各自位置，落定就不再动，像贴上去的卡片
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;inset:0;';
      const pattern = [
        { x: 40, y: 36, s: 1.24, r: -2 },
        { x: 68, y: 56, s: 1.02, r: 1.5 },
        { x: 26, y: 63, s: 0.92, r: 2.5 },
        { x: 58, y: 26, s: 0.78, r: -3 },
        { x: 83, y: 73, s: 0.68, r: 3 },
        { x: 44, y: 78, s: 0.62, r: -1.5 },
      ];
      built.words.forEach((word, wi) => {
        const p = pattern[wi % pattern.length];
        const box = word.el;
        box.style.position = 'absolute';
        box.style.left = `${p.x}%`;
        box.style.top = `${p.y}%`;
        box.style.transformOrigin = '50% 50%';
        box.style.fontSize = `${(fontPx() * p.s).toFixed(1)}px`;
        box.style.color = look.primary;
        box.style.textAlign = 'center';
        box.style.transform = `translate(-50%,-50%) rotate(${p.r}deg) scale(1.35)`;
        box.style.opacity = '0';
        box.style.willChange = 'transform,opacity';
        if (wi === 0) box.style.zIndex = '2';
        wrap.appendChild(box);
        word.slot = p;
      });
      stage.appendChild(wrap);
      built.wrap = wrap;
      appliedKey = '';
    } else {
      stage.appendChild(built.el);
      appliedKey = '';
    }
    applyLook();
  };

  /* ---------------- wipe ---------------- */
  const paintWipe = (time) => {
    if (!built) return;
    const line = ctx.lines[index];
    const start = line.startTime;
    const enter = easeOut((time - start) / 0.5);
    const end = lineEndTime(line);
    const out = time > end ? 1 - clamp01((time - end) / 0.42) : 1;
    built.el.style.transform = `translateY(${((1 - enter) * 96).toFixed(2)}%)`;
    built.el.style.opacity = String(clamp01(enter * out).toFixed(3));
    if (built.rule) {
      const span = Math.max(0.25, (line.endTime || end) - start);
      built.rule.style.transform = `scaleX(${clamp01((time - start) / span).toFixed(3)})`;
      built.rule.style.opacity = String(out.toFixed(3));
    }
    if (built.nextPart) {
      built.nextPart.el.style.opacity = String((0.46 * clamp01(enter)).toFixed(3));
      built.nextPart.el.style.transform = `translateY(${((1 - enter) * 12).toFixed(2)}px)`;
    }
    built.words.forEach((word) => {
      const lit = time >= word.start - 0.02;
      if (lit === word.lit) return;
      word.lit = lit;
      word.el.style.color = lit ? look.accent : look.primary;
      word.el.style.textShadow = lit ? `0 0 20px ${look.accent}55` : 'none';
      word.el.style.transform = lit ? 'translateY(-0.045em)' : 'none';
    });
  };

  /* ---------------- liquid ---------------- */
  const paintLiquid = (time) => {
    if (!built) return;
    const line = ctx.lines[index];
    const enter = easeOutSoft((time - line.startTime) / 0.55);
    const end = lineEndTime(line);
    const out = time > end ? 1 - clamp01((time - end) / 0.42) : 1;
    built.el.style.opacity = String(clamp01(enter * out).toFixed(3));
    built.el.style.transform = `translateY(${((1 - enter) * 10).toFixed(2)}px)`;

    let power = 0.35;
    try { power = Number(ctx.audio.getPower()) || 0; } catch { power = 0.35; }
    const amp = (0.45 + power * 1.35) * intensity();

    built.words.forEach((word, wi) => {
      word.chars.forEach((c, ci) => {
        const k = wi * 4 + ci;
        const phase = time * 2.15 - k * 0.17;
        const wave = Math.sin(phase);
        const slow = Math.sin(phase * 0.47 + 1.2);
        const y = wave * amp * 7;
        const sy = 1 + wave * amp * 0.085;
        const sx = 1 - wave * amp * 0.045;
        c.el.style.transform = `translateY(${y.toFixed(2)}px) rotate(${(wave * amp * 2.4).toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
        c.el.style.opacity = String((0.74 + 0.26 * clamp01(0.5 + 0.5 * slow)).toFixed(3));
        const wght = Math.round(380 + (0.5 + 0.5 * slow) * 320 * Math.min(1, amp));
        const wdth = Math.round(100 + wave * 9);
        if (wght !== c.wght || wdth !== c.wdth) {
          c.wght = wght;
          c.wdth = wdth;
          // 可变字体认这两个轴；不支持的字体会忽略，形变仍由上面的 scale 保证。
          c.el.style.fontVariationSettings = `"wght" ${wght}, "wdth" ${wdth}`;
        }
        // 逐字点亮：字落到自己的时间就把颜色推上去，比整词变色的颗粒更细。
        const lit = time >= c.start - 0.01;
        if (lit !== c.lit) {
          c.lit = lit;
          c.el.style.color = lit ? look.accent : look.primary;
          c.el.style.textShadow = lit ? `0 0 14px ${look.accent}3a` : 'none';
        }
      });
    });
  };

  /* ---------------- squeeze ---------------- */
  const paintSqueeze = (time) => {
    if (!built) return;
    const line = ctx.lines[index];
    const enter = easeOut((time - line.startTime) / 0.7);
    const end = lineEndTime(line);
    const out = time > end ? 1 - clamp01((time - end) / 0.38) : 1;
    const push = 1 - out;

    built.el.style.opacity = String(clamp01(0.55 * enter * out + 0.45 * out).toFixed(3));
    built.el.style.transform = [
      `translateZ(${((1 - enter) * -190 + push * 260).toFixed(0)}px)`,
      `rotateX(${((1 - enter) * 11).toFixed(2)}deg)`,
    ].join(' ');
    built.el.style.filter = out < 1 ? `blur(${((1 - out) * 3).toFixed(1)}px)` : 'none';

    built.words.forEach((word) => {
      const p = easeOut((time - word.start + 0.42) / 0.78);
      const z = (1 - p) * -640 * intensity();
      word.el.style.transform = `translateZ(${z.toFixed(0)}px)`;
      word.el.style.opacity = String((0.06 + 0.94 * p).toFixed(3));
      const lit = time >= word.start - 0.02;
      if (lit !== word.lit) {
        word.lit = lit;
        word.el.style.color = lit ? look.accent : look.primary;
        word.el.style.textShadow = lit ? `0 0 26px ${look.accent}66` : 'none';
      }
    });
  };

  /* ---------------- glitch / 扫描 ---------------- */
  const paintGlitch = (time) => {
    if (!built) return;
    const line = ctx.lines[index];
    const start = line.startTime;
    const end = lineEndTime(line);
    const out = time > end ? 1 - clamp01((time - end) / 0.3) : 1;
    // 入场是硬切：到点整行出现，不淡入，符合"故障"的脾气
    built.el.style.opacity = String((time >= start ? out : 0).toFixed(3));

    let power = 0;
    try { power = Number(ctx.audio.getPower()) || 0; } catch { power = 0; }
    // 爆点：音量尖峰 + 两条不同频率的窗口，节拍感够但不会一直闪
    const burst = power > 0.72 || Math.sin(time * 11.7) > 0.93 || Math.sin(time * 5.3 + 2.1) > 0.9;
    const jitter = burst ? Math.sin(time * 47) : 0;

    built.el.style.transform = burst
      ? `translate(${(jitter * 2).toFixed(1)}px, ${(jitter * 1.2).toFixed(1)}px)`
      : 'none';
    built.el.style.textShadow = burst
      ? `${(-3 + jitter * 2).toFixed(1)}px 0 ${look.accent}cc, ${(3 + jitter * 2).toFixed(1)}px 0 rgba(80,200,255,.75)`
      : 'none';

    if (built.clone) {
      const c = built.clone.el;
      c.style.opacity = burst ? '0.42' : '0';
      c.style.transform = burst ? `translateX(${(6 + jitter * 3).toFixed(1)}px)` : 'none';
      c.style.clipPath = burst
        ? `polygon(0 ${(18 + jitter * 12).toFixed(1)}%, 100% ${(18 + jitter * 12).toFixed(1)}%, 100% ${(46 + jitter * 8).toFixed(1)}%, 0 ${(46 + jitter * 8).toFixed(1)}%, 0 ${(58 + jitter * 6).toFixed(1)}%, 100% ${(58 + jitter * 6).toFixed(1)}%, 100% 100%, 0 100%)`
        : 'none';
    }
    if (built.scan) built.scan.style.backgroundPositionY = `${((time * 42) % 6).toFixed(2)}px`;

    built.words.forEach((word) => {
      const lit = time >= word.start - 0.02;
      const state = (lit && time < word.end) ? 2 : (lit ? 1 : 0);
      if (state === word.state) return;
      word.state = state;
      word.el.style.color = state === 2 ? look.accent : (state === 1 ? look.primary : look.dim);
      word.el.style.opacity = state === 0 ? '0.34' : '1';
    });
  };

  /* ---------------- 卡点堆叠 ---------------- */
  const paintStack = (time) => {
    if (!built) return;
    const line = ctx.lines[index];
    const end = lineEndTime(line);
    const out = time > end ? 1 - clamp01((time - end) / 0.35) : 1;
    built.wrap.style.opacity = String(out.toFixed(3));
    built.wrap.style.transform = `translateY(${((1 - out) * -14).toFixed(1)}px)`;

    const amp = intensity();
    built.words.forEach((word) => {
      // 砸下来的时间：默认 0.16s，动势越大越快越狠
      const p = clamp01((time - word.start) / (0.16 * (2 - amp)));
      const slot = word.slot;
      const scale = 1 + (1 - p) * 0.35 * amp;
      word.el.style.transform = `translate(-50%,-50%) rotate(${(slot.r + (1 - p) * 2.5).toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      word.el.style.opacity = String(clamp01(p * 1.2).toFixed(3));

      // 正在唱的词用强调色，唱过的回落正文色
      const cur = time >= word.start && time <= word.end + 0.1;
      const state = cur ? 2 : (time >= word.start ? 1 : 0);
      if (state !== word.state) {
        word.state = state;
        word.el.style.color = state === 2 ? look.accent : (state === 1 ? look.primary : look.dim);
      }
    });
  };

  const paint = (time) => {
    try {
      if (!ctx.getDisplay().showText) { root.style.visibility = 'hidden'; return; }
      root.style.visibility = 'visible';
    } catch { /* 读不到就按可见处理 */ }

    const i = lineAt(ctx, time);
    if (i !== index) rebuild(i);
    if (!built || index < 0) return;

    // 主题/字号可能在暂停时变：每帧对一次签名，变了就重设（不重建 DOM）。
    look = lineStyle(folium, ctx.getTheme());
    applyLook();

    if (kind === 'wipe') paintWipe(time);
    else if (kind === 'liquid') paintLiquid(time);
    else if (kind === 'squeeze') paintSqueeze(time);
    else if (kind === 'glitch') paintGlitch(time);
    else paintStack(time);
  };

  ctx.onLyricTime(paint);
  const offChange = ctx.onChange(() => {
    look = lineStyle(folium, ctx.getTheme());
    appliedKey = '';
    paint(ctx.lyricTime.get());
  });
  const offResize = typeof ctx.onResize === 'function'
    ? ctx.onResize((next) => {
      size = { width: next.width, height: next.height };
      appliedKey = '';
      paint(ctx.lyricTime.get());
    })
    : null;

  look = lineStyle(folium, ctx.getTheme());
  paint(ctx.lyricTime.get());

  return () => {
    try { offChange(); } catch { /* 已停 */ }
    try { offResize && offResize(); } catch { /* 已停 */ }
    root.remove();
  };
};

/* ---------------- 动字 · 编排（Yura.js kineticLyrics） ---------------- */

const YURA_MOODS = ['mix', 'calm', 'pop', 'glitch', 'graphic', 'editorial'];

let yuraPromise = null;
const loadYura = () => {
  if (!yuraPromise) {
    yuraPromise = import('./yura.js').catch((error) => {
      yuraPromise = null;   // 失败后允许下次重试，别把错误缓存成永久
      throw error;
    });
  }
  return yuraPromise;
};

/**
 * 编排模式：把歌词交给 Yura 的 kineticLyrics，由它按 mood 选入场/停留/退场配方、
 * 逐字上屏，并可在整行上套一层文字处理（挤出 / 镀铬 / 网点 / 剪贴）。
 *
 * 与上面五个手写模式的区别：这里不自己算每一帧，只提供时间轴（ctx.lyricTime）、
 * 主题字体与颜色，剩下交给引擎的模板库。
 */
const mountPlan = (folium, container, ctx) => {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  const stageEl = document.createElement('div');
  stageEl.style.cssText = 'position:absolute;inset:0;';
  root.appendChild(stageEl);
  container.appendChild(root);

  let run = null;
  let disposed = false;
  let ticket = 0;

  const read = () => { try { return ctx.getSettings() || {}; } catch { return {}; } };
  const moodOf = () => {
    const value = read().mood;
    return YURA_MOODS.includes(value) ? value : 'mix';
  };
  const treatOf = () => {
    const value = read().treat;
    return value && value !== 'auto' && value !== 'none' ? value : undefined;
  };
  const seedOf = () => {
    const value = Number(read().seed);
    return Number.isFinite(value) ? value : 1;
  };
  const bpmOf = () => {
    const value = Number(read().bpm);
    return Number.isFinite(value) && value >= 40 ? value : 96;
  };

  const fontPx = () => {
    let scale = 1;
    try { scale = Number(ctx.getDisplay().lyricsFontScale) || 1; } catch { scale = 1; }
    // 交给引擎按视口短边算，这里只把用户的歌词字号倍率带进去：
    // 用固定 px 会在宿主舞台尺寸变化时失真，vmin 会跟着容器走。
    return `${(6.4 * scale).toFixed(2)}vmin`;
  };

  const planLines = () => {
    const out = [];
    (ctx.lines || []).forEach((line, index) => {
      const text = line.text || (line.words || []).map((word) => word.text).join('');
      if (!text) return;
      out.push({ text, at: Math.max(0, Number(line.startTime) || 0), accent: index % 5 === 2 });
    });
    return out;
  };

  const stopRun = () => {
    if (!run) return;
    try { run.stop(); } catch { /* 已停 */ }
    run = null;
  };

  const build = async () => {
    const mine = ++ticket;
    stopRun();
    stageEl.replaceChildren();
    if (disposed) return;

    const lines = planLines();
    if (!lines.length) return;

    let yura = null;
    try {
      yura = await loadYura();
    } catch (error) {
      console.warn('[motionlab] Yura 引擎加载失败', error);
      return;
    }
    if (disposed || mine !== ticket) return;

    const theme = ctx.getTheme() || {};
    const options = {
      mood: moodOf(),
      seed: seedOf(),
      size: fontPx(),
      font: folium.theme.resolveFontStack(theme) || undefined,
      weight: folium.theme.resolveFontWeight(theme, 800) || 800,
      color: theme.primaryColor || '#f2ede9',
      bpm: bpmOf(),
      // 长句自动缩，不然 86px 一行中文很容易出框
      lineScale: (line) => {
        const count = line.text.length;
        return count > 9 ? Math.max(0.5, 9 / count) : 1;
      },
    };
    const treat = treatOf();
    if (treat) options.treat = treat;

    try {
      if (ctx.staticMode && Number.isInteger(ctx.staticLineIndex) && ctx.staticLineIndex >= 0) {
        const line = ctx.lines[ctx.staticLineIndex];
        const text = line && (line.text || (line.words || []).map((word) => word.text).join(''));
        if (!text) return;
        // 静态模式只画这一句的定格帧：不给调度器排帧，画一次就停
        const at = 0.9;
        run = yura.kineticLyrics(stageEl, [{ text, at: 0, accent: true }], Object.assign({}, options, {
          clock: () => at,
          scheduler: { request: () => 0, cancel: () => {} },
        }));
        run.render(at);
        return;
      }
      run = yura.kineticLyrics(stageEl, lines, Object.assign({}, options, {
        clock: () => { try { return Number(ctx.lyricTime.get()) || 0; } catch { return 0; } },
      }));
    } catch (error) {
      console.warn('[motionlab] Yura 编排渲染失败', error);
    }
  };

  build();

  const offChange = ctx.onChange(() => { build(); });
  const offResize = typeof ctx.onResize === 'function' ? ctx.onResize(() => { build(); }) : null;

  return () => {
    disposed = true;
    ticket += 1;
    stopRun();
    try { offChange(); } catch { /* 已停 */ }
    try { offResize && offResize(); } catch { /* 已停 */ }
    stageEl.replaceChildren();
    root.remove();
  };
};

/* ---------------- 动字 · 舞台（Yura.js lyricStage：每句切镜 + 装饰 + 颗粒 + 闪白） ---------------- */

const STAGE_THEMES = [
  'noir', 'sumi', 'washi', 'crimson', 'broadcast', 'synthwave', 'abyss', 'gilded',
  'comic', 'nightrec', 'blueprint', 'sakura', 'aurora', 'hazard', 'bubblegum', 'chroma',
  'ocean', 'lagoon', 'cathedral', 'rain', 'mapping', 'ruins', 'curse', 'ink',
];

// 操作台里的中文名：勾选面板要能一眼认出来
const THEME_ZH = {
  noir: '黑白杂志', sumi: '纯墨', washi: '和纸', crimson: '赤', broadcast: '播控',
  synthwave: '合成波', abyss: '深渊', gilded: '镀金', comic: '漫画', nightrec: '夜录',
  blueprint: '蓝图', sakura: '樱', aurora: '极光', hazard: '警戒', bubblegum: '泡泡糖',
  chroma: '色度', ocean: '海面', lagoon: '潟湖', cathedral: '教堂', rain: '雨夜',
  mapping: '投影', ruins: '废土', curse: '咒', ink: '水墨',
};

const STAGE_BACKDROPS = ['', 'seigaiha', 'asanoha', 'sunburst', 'halftone-fade', 'speed-lines', 'vhs', 'god-rays'];
const BACKDROP_ZH = {
  '': '无', seigaiha: '青海波', asanoha: '麻叶', sunburst: '放射光', 'halftone-fade': '网点渐变',
  'speed-lines': '速度线', vhs: '录像带', 'god-rays': '丁达尔光',
};

// 可勾选的装饰件与屏幕特效：来源就是 Yura 的 stageDecor / screenFx
const DECOR_ITEMS = [
  { key: 'corners', zh: '四角框' },
  { key: 'timecode', zh: '时间码' },
  { key: 'index', zh: '句序' },
  { key: 'crosshair', zh: '十字准星' },
  { key: 'ruler', zh: '刻度尺' },
  { key: 'barcode', zh: '条形码' },
  { key: 'coords', zh: '坐标' },
  { key: 'progress', zh: '进度条' },
  { key: 'counter', zh: '计数' },
  { key: 'bigtype', zh: '大字背景' },
  { key: 'spectrum', zh: '频谱' },
  { key: 'waveform', zh: '波形' },
  { key: 'big-punct', zh: '大标点' },
  { key: 'slashes', zh: '斜线' },
];

const FX_ITEMS = [
  { key: 'flash', zh: '闪白' },
  { key: 'chroma', zh: '色散' },
  { key: 'rgb-split', zh: 'RGB 分离' },
  { key: 'zoom-punch', zh: '变焦冲击' },
  { key: 'zoom-blur', zh: '变焦模糊' },
  { key: 'strobe', zh: '闪烁' },
  { key: 'light-leak', zh: '光漏' },
  { key: 'film-burn', zh: '烧片' },
];

const STAGE_DECOR = {
  hud: ['corners', 'timecode', 'index', 'crosshair', 'ruler'],
  minimal: ['rules', 'bigtype', 'waterline'],
  code: ['timecode', 'coords', 'barcode', 'progress', 'counter'],
  dense: ['corners', 'timecode', 'index', 'bigtype', 'spectrum', 'waveform', 'big-punct', 'slashes', 'crosshair'],
  none: [],
};

const STAGE_FX = {
  none: [],
  light: ['flash', 'chroma'],
  medium: ['flash', 'chroma', 'zoom-blur', 'light-leak'],
  heavy: ['flash', 'rgb-split', 'zoom-punch', 'strobe', 'light-leak', 'film-burn'],
};

const STAGE_CAMERAS = [
  'auto', 'dolly-in', 'pull-back', 'orbit', 'crane', 'truck', 'dutch', 'handheld', 'whip', 'spiral',
  'float', 'beat-zoom', 'underwater', 'surface-break', 'ascend', 'tide', 'vertigo',
];
const STAGE_CUTS = [
  'auto', 'cut', 'flash', 'black', 'wipe', 'slash', 'iris', 'blinds', 'shutter', 'push',
  'ripple', 'flood', 'light-leak', 'bloom', 'drip', 'rain', 'prism', 'godray',
];

// 这些版式是竖排或整块挤在窄条里，文字层再放大就会上下出框，只给一点点余量
const STAGE_TALL_LAYOUTS = new Set([
  'vertical', 'vertical-left', 'vertical-right', 'tanzaku', 'kakejiku', 'noren', 'book-spine', 'shoji',
]);

/**
 * 舞台模式：交给 Yura 的 lyricStage，每句都是一次剪辑——换一套配色、换一个机位、
 * 进场转场、强调句闪白，底下还有颗粒/扫描线/暗角与一圈图式装饰（时间码、十字准星、大标点）。
 *
 * 这一层不需要 Three.js：不传 three 时它用主题自带的 CSS 底纹当世界。
 * 代价是配色与字体全跟主题走，不吃 Folia 的主题色。
 */
/** 播放条「一键生成」用：临时覆盖一层参数并当场重建，不写宿主设置（即点即换）。 */
let liveOverride = null;
/** 当前真正挂着的舞台构建函数；只有它为真时才谈得上「一键生成」。 */
let liveBuild = null;
/**
 * 播放条「一键生成」的入口，稳定引用，不随每次重建换对象：
 * 舞台在场就直接盖一层随机参数重建，绝不再退回「打开操作台」。
 */
const liveStageKick = (patch) => {
  if (typeof liveBuild !== 'function') return false;
  liveOverride = Object.assign({}, patch || {});
  liveBuild();
  return true;
};

const mountStage = (folium, container, ctx, preset) => {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  const stageEl = document.createElement('div');
  // :where() 的库内样式的特异性是 0，这几行内联会稳稳盖住它（否则它会强制 16/9 且刷黑底）
  stageEl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:transparent;overflow:hidden;';
  root.appendChild(stageEl);
  container.appendChild(root);

  let run = null;
  let disposed = false;
  let ticket = 0;
  let zoomTimer = null;

  const read = () => {
    let base = {};
    try { base = ctx.getSettings() || {}; } catch { base = {}; }
    return liveOverride ? Object.assign({}, base, liveOverride) : base;
  };
  const pick = (key, list, fallback) => {
    const value = read()[key];
    return list.includes(value) ? value : fallback;
  };
  const themeOf = () => pick('theme', STAGE_THEMES, preset.theme);
  const decorOf = () => pick('decor', Object.keys(STAGE_DECOR), preset.decor);
  const fxOf = () => pick('fx', Object.keys(STAGE_FX), preset.fx);
  const cameraOf = () => pick('camera', STAGE_CAMERAS, preset.camera || 'auto');
  const cutOf = () => pick('transition', STAGE_CUTS, preset.transition || 'auto');
  const backdropOf = () => {
    const value = read().backdrop;
    if (typeof value === 'string' && STAGE_BACKDROPS.includes(value)) return value === 'none' ? '' : value;
    return preset.backdrop || '';
  };
  const seedOf = () => {
    const value = Number(read().seed);
    return Number.isFinite(value) && value >= 0 ? value : (preset.seed || 1);
  };
  const bpmOf = () => {
    const value = Number(read().bpm);
    return Number.isFinite(value) && value >= 40 ? value : (preset.bpm || 110);
  };
  const time = () => { try { return Number(ctx.lyricTime.get()) || 0; } catch { return 0; } };

  const stageLines = () => {
    const out = [];
    (ctx.lines || []).forEach((line, index) => {
      const text = line.text || (line.words || []).map((word) => word.text).join('');
      if (!text) return;
      out.push({ text, at: Math.max(0, Number(line.startTime) || 0), accent: read().uniform !== true && index % 5 === 2 });
    });
    return out;
  };

  const stopRun = () => {
    if (!run) return;
    try { run.stop(); } catch { /* 已停 */ }
    run = null;
  };

  const build = async () => {
    const mine = ++ticket;
    stopRun();
    stageEl.replaceChildren();
    if (disposed) return;

    // 舞台内部的字号按容器短边算（约 3%），在播放器窗口里偏小。
    // 只把文字层拉近，装饰与底纹保持原样，HUD 的四角才不会被裁掉。
    stageEl.style.transform = '';
    liveBuild = build;

    let libFont = 0;
    let libFontRaw = '';

    const zoomText = () => {
      const layer = stageEl.querySelector('.yura-kinetic');
      if (!layer) return;
      // Yura 的舞台字号是库按容器短边算的绝对量，改内层字号会打乱它的版式换算；
      // 这里只跟随宿主的「歌词字号」设置做轻微放大，默认 1 倍 = 完全不动库的原值。
      // 库把 4.6em 写在 style 上，清空它等于把字号扔掉（会缩成继承值），所以要记原串。
      let fontScale = 1;
      try { fontScale = Number(ctx.getDisplay().lyricsFontScale) || 1; } catch { fontScale = 1; }
      const k = Math.max(0.85, Math.min(1.4, fontScale));
      if (!libFontRaw) {
        const current = layer.style.fontSize || '';
        if (current && !current.endsWith('px') && !current.startsWith('calc(')) libFontRaw = current;
      }
      const restore = () => {
        if (libFontRaw && layer.style.fontSize !== libFontRaw) layer.style.fontSize = libFontRaw;
      };
      if (k === 1) {
        restore();
        return;
      }
      restore();
      if (!libFont) libFont = parseFloat(getComputedStyle(layer).fontSize) || 0;
      if (!libFont) return;
      const value = (libFont * k).toFixed(1) + 'px';
      if (layer.style.fontSize !== value) layer.style.fontSize = value;
    };
    let zoomPending = false;
    const scheduleZoom = () => {
      if (zoomPending) return;
      zoomPending = true;
      const fire = () => {
        zoomPending = false;
        try { zoomText(); } catch { /* 层还没建好 */ }
        if (zoomTimer) { clearInterval(zoomTimer); }
        // 版式逐句变化，缩放要跟着走；100ms 一次足够，别每帧算
        zoomTimer = setInterval(() => { try { zoomText(); } catch { /* 已停 */ } }, 100);
      };
      // 别用 rAF 排队：后台标签里 rAF 会被挂起，缩放就永远不生效
      if (typeof setTimeout === 'function') setTimeout(fire, 0);
      else fire();
    };

    const lines = stageLines();
    if (!lines.length) return;

    let yura = null;
    try {
      yura = await loadYura();
    } catch (error) {
      console.warn('[motionlab] Yura 引擎加载失败', error);
      return;
    }
    if (disposed || mine !== ticket) return;

    // 操作台模式给的是函数（每次读最新勾选），预设模式仍按 decor/fx 分组名取
    const decor = typeof preset.decorList === 'function'
      ? preset.decorList()
      : (Array.isArray(preset.decorList) ? preset.decorList : STAGE_DECOR[decorOf()]);
    const fx = typeof preset.fxList === 'function'
      ? preset.fxList()
      : (Array.isArray(preset.fxList) ? preset.fxList : STAGE_FX[fxOf()]);
    const treats = typeof preset.treatList === 'function' ? preset.treatList() : null;
    const camera = cameraOf();
    const transition = cutOf();
    const song = ctx.song || {};
    // 操作台预览用：把这一轮的歌词与歌名留一份
    lastLive = {
      lines: (ctx.lines || []).map((line) => ({
        text: line.text || (line.words || []).map((word) => word.text).join(''),
        at: Math.max(0, Number(line.startTime) || 0),
      })),
      song: { title: song.title || '', artist: song.artist || '' },
    };
    const backdrop = backdropOf();
    const options = {
      theme: themeOf(),
      seed: seedOf(),
      bpm: bpmOf(),
      decor: decor === undefined ? undefined : decor,
      fx,
      treats: treats && treats.length ? treats : undefined,
      camera: camera === 'auto' ? undefined : camera,
      transition: transition === 'auto' ? undefined : transition,
      backdrop: backdrop || undefined,
      title: song.title || undefined,
      artist: song.artist || undefined,
      texture: true,
      parallax: false,
      a11y: 'hidden',
    };

    try {
      if (ctx.staticMode && Number.isInteger(ctx.staticLineIndex) && ctx.staticLineIndex >= 0) {
        const line = ctx.lines[ctx.staticLineIndex];
        const text = line && (line.text || (line.words || []).map((word) => word.text).join(''));
        if (!text) return;
        const at = 0.9;
        run = yura.lyricStage(stageEl, [{ text, at: 0, accent: true }], Object.assign({}, options, {
          clock: () => at,
          scheduler: { request: () => 0, cancel: () => {} },
        }));
        run.render(at);
        scheduleZoom();
        return;
      }
      run = yura.lyricStage(stageEl, lines, Object.assign({}, options, { clock: time }));
      scheduleZoom();
    } catch (error) {
      console.warn('[motionlab] Yura 舞台渲染失败', error);
    }
  };

  /* 播放条上的「一键生成」靠这个当场重建舞台：只改内存里的一层覆盖，不动宿主设置。 */
  build();

  const offChange = ctx.onChange(() => { build(); });
  const offResize = typeof ctx.onResize === 'function' ? ctx.onResize(() => { build(); }) : null;

  return () => {
    disposed = true;
    ticket += 1;
    stopRun();
    if (liveBuild === build) { liveBuild = null; liveOverride = null; }
    if (zoomTimer) { clearInterval(zoomTimer); zoomTimer = null; }
    try { offChange(); } catch { /* 已停 */ }
    try { offResize && offResize(); } catch { /* 已停 */ }
    stageEl.replaceChildren();
    root.remove();
  };
};

/** 最近一次挂载时的歌词与歌曲：操作台拿它当预览素材。 */
let lastLive = { lines: [], song: {} };

/** yura.js 是 ESM，末尾一个 export{...}；把别名摊成 globalThis.Yura，好塞进 srcdoc。 */
const yuraToGlobal = (code) => {
  const match = code.match(/export\s*\{([^}]*)\}\s*;/);
  if (!match) return code;
  const pairs = match[1].split(',').map((item) => item.trim()).filter(Boolean).map((item) => {
    const parts = item.split(/\s+as\s+/);
    return `${parts[1] || parts[0]}:${parts[0]}`;
  });
  return code.replace(match[0], `globalThis.Yura={${pairs.join(',')}};`);
};

let pagePromise = null;
/** 操作台的勾选与导出设置由 client 从 folium.storage 取出，页面只负责改它。 */
const readConsolePrefs = async (folium) => {
  try {
    const store = folium && folium.storage;
    if (!store || typeof store.get !== 'function') return {};
    const value = await store.get('motionlab.prefs');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    /* 旧版同源 iframe 把勾选写在宿主 localStorage 的 motionlab.* 键里，升级后搬一次。 */
    const legacy = {};
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.indexOf('motionlab.') === 0) legacy[key] = localStorage.getItem(key);
      }
    } catch { /* 宿主不允许读也不影响新存储 */ }
    if (Object.keys(legacy).length) {
      try { await store.set('motionlab.prefs', legacy); } catch { /* 配额不够就先用内存 */ }
      return legacy;
    }
    return {};
  } catch (error) {
    try { folium.log && folium.log.warn && folium.log.warn('读取操作台设置失败', error); } catch { /* 忽略 */ }
    return {};
  }
};

const buildConsolePage = (prefsPromise) => {
  if (!pagePromise) {
    pagePromise = Promise.all([
      fetch(new URL('./yura.js', import.meta.url)).then((res) => { if (!res.ok) throw new Error('yura-fetch-' + res.status); return res.text(); }),
      fetch(new URL('./three.js', import.meta.url)).then((res) => { if (!res.ok) throw new Error('three-fetch-' + res.status); return res.text(); }).catch(() => ''),
    ])
      .then(([code, threeCode]) => {
        const inline = (';(function(){' + threeCode + '\n})();\n' + yuraToGlobal(code)).replace(/<\/script/gi, '<\\/script');
        const editor = consoleScript.replace(/<\/script/gi, '<\\/script');
        return consoleHtml
          .replace('/*__YURA__*/', () => inline)
          .replace('/*__OPTIONS__*/', () => JSON.stringify(OPTIONS))
          .replace('/*__PRESETS__*/', () => JSON.stringify(PRESETS))
          .replace('/*__EDITOR__*/', () => '(function(){' + editor + '\n})();');
      })
      .catch((error) => { pagePromise = null; throw error; });
  }
  const prefs = (prefsPromise || Promise.resolve({})).catch(() => ({})).then((value) => value || {});
  return Promise.all([pagePromise, prefs]).then(([html, value]) => {
    const safe = JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return html.replace('<script type="module">', '<script>window.__ML_PREFS__=' + safe + ';</script><script type="module">');
  });
};

/** 最近一次挂载设置面板时拿到的 panelCtx：播放条上的「编辑台」按钮要靠它写回设置。 */
let lastPanelCtx = null;
/** 操作台里最后一次的导出设置：播放条「一键导出」直接照这份规格来。 */
let lastExportSpec = null;
/** 当前打开的操作台关闭函数：重复点入口时先关旧层，避免两层叠在一起。 */
let closeConsoleOnce = null;

/** 设置面板在另一个文档里，lastLive 可能是空的：直接向宿主读当前播放快照。 */
const snapshotLive = (folium) => {
  try {
    const snap = folium.runtime && folium.runtime.getPlaybackSnapshot && folium.runtime.getPlaybackSnapshot();
    if (snap && Array.isArray(snap.lines) && snap.lines.length) {
      return {
        lines: snap.lines.map((line) => ({
          text: line.fullText || (line.words || []).map((word) => word.text).join(''),
          at: Math.max(0, Number(line.startTime) || 0),
        })),
        song: {
          title: (snap.song && (snap.song.title || snap.song.name)) || '',
          artist: (snap.song && (snap.song.artist || snap.song.singer)) || '',
        },
      };
    }
  } catch { /* 旧宿主没有 runtime.getPlaybackSnapshot */ }
  return null;
};

/**
 * 打开「动字实验台」：一层全屏浮层 + sandbox iframe（srcdoc）。
 * 与页面只走 postMessage：ready / init、set（勾选写回宿主设置）、export（交给主入口导出）、close。
 */
const openConsole = (folium, panelCtx) => {
  /* 入口可能从设置面板、播放条等多处点到；旧层不关就会出现两层操作台。 */
  if (closeConsoleOnce) {
    try { closeConsoleOnce(); } catch { /* 旧层已不存在 */ }
    closeConsoleOnce = null;
  }
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#08090d;display:flex';
  const frame = document.createElement('iframe');
  // 页面是我们自己的代码，但不给它宿主 origin：localStorage / IndexedDB 都留在沙箱里，
  // 需要记住的设置、字体与背景图全部走 postMessage 交给 client 保存。
  // 保存方案 / 导出 AE 都要靠页内下载，所以必须显式放行 allow-downloads。
  frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
  frame.style.cssText = 'flex:1;border:0;width:100%;height:100%;background:#08090d';
  layer.append(frame);
  document.body.append(layer);

  const access = panelCtx && panelCtx.settings;

  const close = () => {
    window.removeEventListener('message', onMessage);
    try { frame.remove(); } catch { /* 已经移掉 */ }
    layer.remove();
    if (closeConsoleOnce === close) closeConsoleOnce = null;
  };

  const onMessage = (event) => {
    if (event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'ready') {
      const live = lastLive.lines.length ? lastLive : (snapshotLive(folium) || lastLive);
      frame.contentWindow.postMessage({
        type: 'init',
        values: access ? access.get() : {},
        lines: live.lines,
        song: live.song,
      }, '*');
    } else if (data.type === 'set') {
      try { if (access) access.set(data.patch || {}); } catch (error) {
        folium.log && folium.log.warn && folium.log.warn('操作台写入设置失败', error);
      }
    } else if (data.type === 'exp') {
      // 操作台里的导出设置：记下来，播放条那颗「一键导出」就用它，别再固定 1080p。
      if (data.spec && typeof data.spec === 'object') lastExportSpec = data.spec;
    } else if (data.type === 'prefs') {
      // 页内没有宿主 origin，勾选与导出设置由 client 写进 folium.storage。
      try {
        if (folium.storage && typeof folium.storage.set === 'function') {
          folium.storage.set('motionlab.prefs', data.values && typeof data.values === 'object' ? data.values : {})
            .catch((error) => { folium.log && folium.log.warn && folium.log.warn('保存操作台设置失败', error); });
        }
      } catch (error) {
        folium.log && folium.log.warn && folium.log.warn('保存操作台设置失败', error);
      }
    } else if (data.type === 'asset-read' || data.type === 'asset-write' || data.type === 'asset-delete') {
      // 字体、背景图 / 视频、角色图层是二进制，folium.storage 只有 1MB；走主入口写进模组数据目录。
      const reply = (result) => {
        try {
          frame.contentWindow.postMessage(Object.assign({ type: data.type + '-result', id: data.id }, result || {}), '*');
        } catch { /* 页面已关 */ }
      };
      const args = data.type === 'asset-write'
        ? [data.asset, data.name, data.mime, data.data]
        : [data.asset];
      folium.rpc.call(data.type, ...args)
        .then((result) => reply(result && typeof result === 'object' ? result : { ok: false, error: 'asset-empty-result' }))
        .catch((error) => reply({ ok: false, error: String((error && error.message) || error) }));
    } else if (data.type === 'export') {
      const spec = data.spec || {};
      folium.rpc.call('export-video', spec)
        .then((result) => {
          frame.contentWindow.postMessage(Object.assign({ type: 'export-result' }, result || {}), '*');
        })
        .catch((error) => {
          frame.contentWindow.postMessage({ type: 'export-result', ok: false, error: String((error && error.message) || error) }, '*');
        });
    } else if (data.type === 'close') {
      close();
    }
  };
  window.addEventListener('message', onMessage);

  buildConsolePage(readConsolePrefs(folium)).then((html) => { frame.srcdoc = html; }).catch((error) => {
    const note = document.createElement('div');
    note.textContent = '操作台页面没加载起来：' + String((error && error.message) || error);
    note.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#b9b9b9;font-size:13px';
    layer.append(note);
  });

  closeConsoleOnce = close;
  return close;
};

export default function activate(folium) {

  /* 22 套成品预设与「编排」模式已删除：整个模组只留一个入口「动字实验台」，
   * 全部能力在它的操作台里勾（一个入口，不再一个主题一个模式）。 */

  /* ---------------- 动字 · 操作台 ----------------
   * 面板只留一个入口按钮，真正的编辑界面是独立引擎页（consolePage.mjs）。
   * 勾选一律存成逗号串：部件 40、特效 48、排版 63 逐项 boolean 会把 schema 撑爆。 */
  const CONSOLE_DECOR_DEFAULT = 'corners,timecode,crosshair,ruler,index';
  const CONSOLE_FX_DEFAULT = 'flash,chroma';
  const CONSOLE_TREAT_DEFAULT = '';

  const splitSet = (raw, pool) => String(raw || '')
    .split(/[,，\s]+/)
    .map((item) => item.trim())
    .filter((item) => item && pool.includes(item));

  const sampleKeys = (pool, min, max) => {
    const n = min + Math.floor(Math.random() * (max - min + 1));
    const rest = pool.slice();
    const out = [];
    while (out.length < n && rest.length) out.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    return out.join(',');
  };

  /** 一键生成：随机主题 + 底纹 + 种子 + 一套部件/特效/排版，直接写进设置（不弹浮层）。 */
  const randomScheme = () => {
    const one = (pool) => pool[Math.floor(Math.random() * pool.length)];
    return {
      theme: one(KEYS.themes),
      backdrop: Math.random() < 0.6 ? one(KEYS.backdrops) : '',
      seed: 1 + Math.floor(Math.random() * 97),
      camera: 'auto',
      transition: 'auto',
      decorSet: sampleKeys(KEYS.decor, 3, 6),
      fxSet: sampleKeys(KEYS.fx, 2, 3),
      treatSet: Math.random() < 0.2 ? '' : sampleKeys(KEYS.treats, 1, 2),
    };
  };

  const CONSOLE_GROUP_THEME = { 'zh-CN': '主题与底纹', en: 'Theme & backdrop' };
  const CONSOLE_GROUP_CAMERA = { 'zh-CN': '镜头与节奏', en: 'Camera & pace' };
  const CONSOLE_GROUP_PRESET = { 'zh-CN': '方案', en: 'Preset' };

  const consoleSchema = [
    {
      key: 'preset', type: 'select', label: { 'zh-CN': '方案', en: 'Preset' },
      description: { 'zh-CN': '23 套现成方案，选定即整套换掉主题/底纹/部件/特效/处理/机位/切句；操作台里点一下就切。', en: '23 ready-made presets.' },
      group: CONSOLE_GROUP_PRESET, defaultValue: 'noir',
      options: PRESETS.map((it) => ({ value: it.id, label: { 'zh-CN': '动字 · ' + it.zh, en: it.id } })),
    },
    {
      key: 'theme', type: 'select', label: { 'zh-CN': '主题', en: 'Theme' },
      group: CONSOLE_GROUP_THEME, defaultValue: 'noir',
      options: OPTIONS.themes.map((it) => ({ value: it.k, label: { 'zh-CN': it.zh, en: it.k } })),
    },
    {
      key: 'backdrop', type: 'select', label: { 'zh-CN': '底纹', en: 'Backdrop' },
      description: { 'zh-CN': 'CSS 画的背景纹样，54 种；不传 THREE 时它顶替 3D 世界。', en: '54 CSS patterns; stands in for the 3D world.' },
      group: CONSOLE_GROUP_THEME, defaultValue: '',
      options: [{ value: '', label: { 'zh-CN': '无', en: 'none' } }]
        .concat(OPTIONS.backdrops.map((it) => ({ value: it.k, label: { 'zh-CN': it.zh, en: it.k } }))),
    },
    {
      key: 'uniform', type: 'boolean', label: { 'zh-CN': '统一感', en: 'Uniform' },
      description: { 'zh-CN': '整段不做强调句，配色与节奏保持一致。', en: 'No accent line; one palette throughout.' },
      group: CONSOLE_GROUP_THEME, defaultValue: true,
    },
    {
      key: 'decorSet', type: 'text', label: { 'zh-CN': '文字排版部件', en: 'Decor set' },
      description: { 'zh-CN': '逗号分隔的部件名，40 个可选；在操作台里勾。', en: 'Comma-separated decor names (40).' },
      group: { 'zh-CN': '使用文字排版部件', en: 'Type decor' }, defaultValue: CONSOLE_DECOR_DEFAULT,
    },
    {
      key: 'fxSet', type: 'text', label: { 'zh-CN': '全局特效', en: 'FX set' },
      description: { 'zh-CN': '逗号分隔的特效名，48 个可选；切句时触发。', en: 'Comma-separated FX names (48).' },
      group: { 'zh-CN': '使用全局特效', en: 'Global FX' }, defaultValue: CONSOLE_FX_DEFAULT,
    },
    {
      key: 'treatSet', type: 'text', label: { 'zh-CN': '文字处理', en: 'Treat set' },
      description: { 'zh-CN': '逗号分隔的排版处理（描边/霓虹/烫金…63 种），空 = 跟主题走。', en: 'Comma-separated treatments (63); empty = theme default.' },
      group: { 'zh-CN': '文字处理', en: 'Treatments' }, defaultValue: CONSOLE_TREAT_DEFAULT,
    },
    {
      key: 'camera', type: 'select', label: { 'zh-CN': '机位', en: 'Camera' },
      group: CONSOLE_GROUP_CAMERA, defaultValue: 'auto',
      options: OPTIONS.cameras.map((c) => ({ value: c.k, label: { 'zh-CN': c.zh, en: c.k } })),
    },
    {
      key: 'transition', type: 'select', label: { 'zh-CN': '切句转场', en: 'Cut transition' },
      group: CONSOLE_GROUP_CAMERA, defaultValue: 'auto',
      options: OPTIONS.cuts.map((c) => ({ value: c.k, label: { 'zh-CN': c.zh, en: c.k } })),
    },
    {
      key: 'bpm', type: 'number', label: { 'zh-CN': '拍速', en: 'BPM' },
      description: { 'zh-CN': '只影响卡点密度。', en: 'Drives beat-locked edits only.' },
      group: CONSOLE_GROUP_CAMERA, defaultValue: 110, min: 40, max: 200, step: 1,
    },
    {
      key: 'seed', type: 'number', label: { 'zh-CN': '随机种子', en: 'Seed' },
      description: { 'zh-CN': '同一种子每次播放完全一致。', en: 'Same seed, same edit.' },
      group: CONSOLE_GROUP_CAMERA, defaultValue: 1, min: 1, max: 999, step: 1,
    },
  ];

  folium.registries.visualizers.register({
    id: 'console',
    label: { 'zh-CN': '动字实验台', en: 'Motion Lab' },
    order: 59,
    mount: (container, ctx) => {
      const setOf = (key, fallback, pool) => {
        let base = {};
        try { base = ctx.getSettings() || {}; } catch { base = {}; }
        const merged = liveOverride ? Object.assign({}, base, liveOverride) : base;
        const raw = typeof merged[key] === 'string' ? merged[key] : fallback;
        return splitSet(raw, pool);
      };
      return mountStage(folium, container, ctx, {
        theme: 'noir',
        decorList: () => setOf('decorSet', CONSOLE_DECOR_DEFAULT, KEYS.decor),
        fxList: () => setOf('fxSet', CONSOLE_FX_DEFAULT, KEYS.fx),
        treatList: () => setOf('treatSet', CONSOLE_TREAT_DEFAULT, KEYS.treats),
      });
    },
    hostLayers: { background: true, subtitles: false },
    settings: consoleSchema,
    settingsPanel: (container, panelCtx) => {
      lastPanelCtx = panelCtx;
      const box = document.createElement('div');
      box.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:2px 0;';

      const open = document.createElement('button');
      open.type = 'button';
      open.style.cssText = [
        'display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px',
        'border-radius:10px;border:1px solid color-mix(in srgb,currentColor 18%,transparent)',
        'background:color-mix(in srgb,currentColor 7%,transparent);color:inherit;font:inherit',
        'font-size:13px;cursor:pointer;text-align:left;transition:background .15s ease',
      ].join(';');
      open.addEventListener('pointerenter', () => { open.style.background = 'color-mix(in srgb,currentColor 14%,transparent)'; });
      open.addEventListener('pointerleave', () => { open.style.background = 'color-mix(in srgb,currentColor 7%,transparent)'; });

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('fill', 'none');
      svg.innerHTML = '<rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" stroke-width="1.7"/>'
        + '<path d="M3 9h18" stroke="currentColor" stroke-width="1.7"/>'
        + '<rect x="13" y="12" width="6" height="3.4" rx="1" stroke="currentColor" stroke-width="1.4"/>'
        + '<path d="M6 12.5h4M6 16h3" stroke="currentColor" stroke-width="1.4"/>';
      svg.style.cssText = 'flex:none;opacity:.85';
      open.append(svg);

      const text = document.createElement('div');
      text.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0';
      const t1 = document.createElement('span');
      t1.textContent = '动字实验台';
      t1.style.cssText = 'font-weight:600';
      const t2 = document.createElement('span');
      t2.textContent = '独立引擎界面：勾选部件、一键生成、一键导出';
      t2.style.cssText = 'font-size:11px;opacity:.6;line-height:1.35';
      text.append(t1, t2);
      open.append(text);
      open.addEventListener('click', () => { openConsole(folium, panelCtx); });

      const shuffle = document.createElement('button');
      shuffle.type = 'button';
      shuffle.textContent = '一键生成';
      shuffle.style.cssText = [
        'align-self:flex-start;padding:5px 10px;border-radius:8px;font:inherit;font-size:12px',
        'border:1px solid color-mix(in srgb,currentColor 20%,transparent)',
        'background:color-mix(in srgb,currentColor 5%,transparent);color:inherit;cursor:pointer',
      ].join(';');
      shuffle.addEventListener('click', () => {
        const patch = randomScheme();
        try { panelCtx.settings.set(patch); } catch (error) { folium.log?.warn?.('生成失败', error); }
      });

      const hint = document.createElement('p');
      hint.textContent = '「一键生成」不出浮层，直接按随机方案换一套；面板里那些字段是操作台的存档。';
      hint.style.cssText = 'margin:2px;font-size:11px;opacity:.45;line-height:1.4';

      box.append(open, shuffle, hint);
      container.appendChild(box);
      return () => box.remove();
    },
  });

  /* ---- 播放条上的两颗按钮 —— 一键生成 / 一键导出。
     结构也照搬：宿主给的自定义元素当 22×22 的 host（留在流里但用负 margin 抵回宽度，
     跟宿主胶囊同一个槽、同一个尺寸），主位放一键生成，一键导出落在它正上方 30px。
     只在「动字实验台」这套样式下露脸，切走就整块 display:none，不占槽位。 ---- */
  // 宿主里的样式 id 是带命名空间的 mod:<模组目录>:<样式 id>。
  // 只比裸 'console' 永远不成立，按钮会整块 display:none —— 这就是上一版看不见的原因。
  const CONSOLE_MODE_ID = 'mod:visualizer-motionlab:console';
  const isMine = () => {
    try {
      const mode = folium.visualizer.getMode();
      if (typeof mode === 'string') {
        // 目录名万一被宿主改写（重装/改名），后缀 :console 仍然认。
        return mode === CONSOLE_MODE_ID || mode === 'console' || /:console$/i.test(mode);
      }
    } catch { /* 忽略 */ }
    return Boolean(liveBuild);
  };

  const barVisibility = new Set();
  const syncBar = () => { barVisibility.forEach((fn) => { try { fn(); } catch { /* 已摘 */ } }); };
  const exportUi = { state: 'idle', text: '', apply: null };
  const syncExport = (state, text) => {
    exportUi.state = state;
    exportUi.text = text || '';
    if (typeof exportUi.apply === 'function') exportUi.apply(state, exportUi.text);
  };

  let barEntry = null;
  try {
    const reg = folium.registries && folium.registries.progressButtons;
    if (reg && typeof reg.register === 'function') {
      barEntry = reg.register({
        id: 'motionlab',
        slot: 'progress.trailing',
        order: 391,
        hideWhenCollapsed: true,
        mount(container, barCtx) {
          // 宿主给的是自定义元素：拿它的 host 当那一块 22×22 的骨头。
          const hostEl = (container.getRootNode && container.getRootNode().host) || container;
          hostEl.style.cssText = 'position:relative;display:block;flex:0 0 auto;width:22px;height:22px;margin:0 -26px 0 0;pointer-events:auto;';
          // 宿主会反复重挂槽：上一轮的按钮要清掉，否则留着挂在旧 host 上（量到 0 尺寸、点击还在）。
          // 用自己的标记清，避免误伤同名按钮。
          document.querySelectorAll('button[data-motionlab]').forEach((el) => el.remove());

          const color = (barCtx && typeof barCtx.getColors === 'function') ? (barCtx.getColors().text || '') : '';

          // 图标同一副骨相：13px 线稿、1.9 描边。
          const ICO_GEN = '<svg aria-hidden="true" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11.6 3.4l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8z"/><path d="M18.4 15.2l.85 2.05 2.05.85-2.05.85-.85 2.05-.85-2.05-2.05-.85 2.05-.85z"/></svg>';
          const ICO_EXPORT = '<svg aria-hidden="true" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.2v8.6"/><path d="M8.6 9.6L12 13l3.4-3.4"/><path d="M5.2 15.4v3.1c0 .8.6 1.4 1.4 1.4h10.8c.8 0 1.4-.6 1.4-1.4v-3.1"/></svg>';
          const SPIN = '<svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 4.2a7.8 7.8 0 1 1-5.52 2.28"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.9s" repeatCount="indefinite"/></path></svg>';

          const base = 'display:flex;align-items:center;justify-content:center;box-sizing:border-box;'
            + 'width:22px;height:22px;padding:0;border:0;border-radius:7px;background:transparent;'
            + 'color:' + (color || 'currentColor') + ';cursor:pointer;'
            + 'transition:background .15s ease,color .15s ease;'
            + 'touch-action:manipulation;-webkit-tap-highlight-color:transparent;';
          const mk = (label, svg) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.motionlab = '1';
            b.setAttribute('aria-label', label);
            b.title = label;
            b.style.cssText = base;
            b.innerHTML = svg;
            b.addEventListener('pointerenter', () => { b.style.background = 'rgba(127,127,127,.16)'; });
            b.addEventListener('pointerleave', () => {
              if (b.dataset.state !== 'busy' && b.dataset.state !== 'pct') b.style.background = 'transparent';
            });
            return b;
          };

          // ---- 主位：一键生成。点一下当场换一套，不弹浮层。
          const genBtn = mk('一键生成', ICO_GEN);
          genBtn.dataset.state = 'idle';
          genBtn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const prev = genBtn.style.background;
            genBtn.style.background = 'rgba(127,127,127,.16)';
            window.setTimeout(() => { genBtn.style.background = prev && prev !== 'rgba(127, 127, 127, 0.16)' ? prev : 'transparent'; }, 240);
            if (liveStageKick(randomScheme())) return;
            // 舞台还没挂（比如预览被关掉）：把随机方案写进宿主设置，让播放器自己重建，绝不跳进操作台。
            const access = lastPanelCtx && lastPanelCtx.settings;
            if (access) {
              try { access.set(randomScheme()); } catch { /* 写不进去就算了 */ }
              return;
            }
            openConsole(folium, lastPanelCtx);
          });

          // ---- 副位：一键导出，跟主位同一条水平线并排（左边一格），同尺寸；跑起来转圈、出百分比。
          const exportBtn = mk('一键导出', ICO_EXPORT);
          exportBtn.dataset.state = 'idle';
          exportBtn.style.cssText = base + 'position:absolute;left:0;top:0;';
          const draw = (state, text) => {
            exportBtn.dataset.state = state;
            const busy = state === 'busy' || state === 'pct';
            exportBtn.disabled = busy;
            if (state === 'pct') {
              // 百分比就地收成一行数字，尺寸与旁边那颗一致，保证一条线不跳。
              exportBtn.style.width = '22px';
              exportBtn.style.height = '22px';
              exportBtn.style.borderRadius = '7px';
              exportBtn.style.fontSize = '8px';
              exportBtn.style.lineHeight = '1';
              exportBtn.style.fontWeight = '600';
              exportBtn.style.fontVariantNumeric = 'tabular-nums';
              exportBtn.style.background = 'transparent';
              exportBtn.textContent = text || '';
              return;
            }
            exportBtn.style.width = '22px';
            exportBtn.style.height = '22px';
            exportBtn.style.borderRadius = '7px';
            exportBtn.style.fontSize = '10px';
            exportBtn.innerHTML = state === 'busy' ? SPIN : ICO_EXPORT;
          };
          exportUi.apply = draw;
          draw(exportUi.state, exportUi.text);
          exportBtn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (exportBtn.disabled) return;
            syncExport('busy');
            const spec = lastExportSpec || { codec: 'vp9', width: 1920, height: 1080, fps: 30, background: 'theme' };
            folium.rpc.call('export-video', spec)
              .then((result) => {
                if (result && result.ok) {
                  syncExport('pct', '100%');
                  window.setTimeout(() => { if (exportUi.state === 'pct') syncExport('idle'); }, 1800);
                } else {
                  syncExport('pct', '!');
                  window.setTimeout(() => { if (exportUi.state === 'pct') syncExport('idle'); }, 2200);
                }
              })
              .catch(() => {
                syncExport('pct', '!');
                window.setTimeout(() => { if (exportUi.state === 'pct') syncExport('idle'); }, 2200);
              });
          });

          container.appendChild(genBtn);
          container.appendChild(exportBtn);

          // ---- 摆放（摆放算法）：
          // 生成键贴到槽里锚点（宿主那颗 MV 键）右侧；
          // 导出键落在它正上方，垂直中心与胶囊上那枚「下一首」箭头对齐 —— 就是用户要的「一条线平齐」。
          const parentSlot = hostEl.parentElement || null;
          const shownPos = { hl: null, ht: null, xl: null, xt: null };
          const put = (el, key, val) => {
            const slot = el === hostEl ? (key === 'left' ? 'hl' : 'ht') : (key === 'left' ? 'xl' : 'xt');
            const prev = shownPos[slot];
            if (prev !== null && Math.abs(val - prev) < 0.7) return;
            const snapped = Math.round(val);
            shownPos[slot] = snapped;
            const next = `${snapped}px`;
            if (el.style[key] !== next) el.style[key] = next;
          };
          const scaleOf = () => {
            if (!parentSlot) return 1;
            const r = parentSlot.getBoundingClientRect();
            return parentSlot.offsetWidth ? Math.max(0.2, r.width / parentSlot.offsetWidth) : 1;
          };
          let nextBtnRef = null;
          const nextCenterY = (slotTop) => {
            const ok = (el) => {
              if (!el || !el.isConnected) return false;
              const r = el.getBoundingClientRect();
              return r.height > 0 && Math.abs(r.top + r.height / 2 - (slotTop - 20)) < 40;
            };
            if (!ok(nextBtnRef)) {
              nextBtnRef = null;
              let root = parentSlot;
              for (let i = 0; i < 4 && root && !nextBtnRef; i += 1) {
                nextBtnRef = [...root.querySelectorAll('button')]
                  .find((b) => /下一|Next/i.test(b.getAttribute('aria-label') || '')) || null;
                root = root.parentElement;
              }
            }
            if (!ok(nextBtnRef)) return null;
            const r = nextBtnRef.getBoundingClientRect();
            return r.top + r.height / 2;
          };
          const place = () => {
            if (!parentSlot) return;
            const s = scaleOf();
            const slotRect = parentSlot.getBoundingClientRect();
            const anchorNow = [...parentSlot.children]
              .find((el) => el !== hostEl && el !== exportBtn && el.getBoundingClientRect().width > 0) || null;
            const curL = parseFloat(hostEl.style.left) || 0;
            const curT = parseFloat(hostEl.style.top) || 0;
            const nr = hostEl.getBoundingClientRect();
            if (!nr.width || !nr.height) return;
            const natL = nr.left - curL * s;
            const natT = nr.top - curT * s;
            let tgtL;
            let tgtT;
            if (!anchorNow) {
              tgtL = Math.max(slotRect.left, slotRect.right - 24);
              tgtT = slotRect.top + (slotRect.height - 22 * s) / 2;
            } else {
              const ar = anchorNow.getBoundingClientRect();
              if (!ar.width || !ar.height) return;
              tgtL = ar.right + 1;
              tgtT = ar.top + (ar.height - 22 * s) / 2;
            }
            put(hostEl, 'left', (tgtL - natL) / s);
            put(hostEl, 'top', (tgtT - natT) / s);
            const hostRect = hostEl.getBoundingClientRect();
            const cy = nextCenterY(hostRect.top);
            const expTop = cy === null ? -30 : (cy - hostRect.top) / s - 11;
            put(exportBtn, 'left', 0);
            put(exportBtn, 'top', expTop);
          };
          place();
          let rafId = 0;
          const follow = () => { place(); rafId = requestAnimationFrame(follow); };
          rafId = requestAnimationFrame(follow);
          let resizeObserver = null;
          if (parentSlot && typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => place());
            resizeObserver.observe(parentSlot);
          }
          window.addEventListener('resize', place);

          // 只在这一份样式下露脸。藏在 host 这层，display:none 的 flex 项不占槽位。
          const applyVisibility = () => { hostEl.style.display = isMine() ? 'block' : 'none'; };
          barVisibility.add(applyVisibility);
          applyVisibility();

          let offColor = null;
          if (barCtx && typeof barCtx.onChange === 'function') {
            offColor = barCtx.onChange(() => {
              const next = (barCtx.getColors && barCtx.getColors().text) || '';
              if (!next) return;
              genBtn.style.color = next;
              exportBtn.style.color = next;
            });
          }

          return () => {
            if (rafId) cancelAnimationFrame(rafId);
            if (resizeObserver) resizeObserver.disconnect();
            window.removeEventListener('resize', place);
            if (typeof offColor === 'function') offColor();
            barVisibility.delete(applyVisibility);
            if (exportUi.apply === draw) exportUi.apply = null;
            genBtn.remove();
            exportBtn.remove();
          };
        },
      });
    }
  } catch (error) {
    folium.log?.warn?.('播放条按钮注册失败', error);
  }

  // 切样式时当场重判：宿主重挂进度条那一刻新 host 就位，不等事件也不会错。
  syncBar();
  let offBarMode = null;
  try { offBarMode = folium.events.on('visualizer.modeChanged', syncBar); } catch { /* 没事件 */ }

  return () => {
    if (typeof offBarMode === 'function') offBarMode();
    if (barEntry && typeof barEntry.unregister === 'function') {
      try { barEntry.unregister(); } catch { /* 宿主收尾 */ }
    }
    lastPanelCtx = null;
  };
}





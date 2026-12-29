(() => {
  'use strict';

  // 桌面宠物 · 侧边透明歌词浮窗
  // 只显示歌词/歌名文本，无底色无边框；窗口位置、字号与左右侧由主进程决定。
  // 联动：角色侧小尾巴 + 换句从角色方向滑入 + M4 节拍轻晃。

  const stage = document.getElementById('lyricStage');
  const bubble = document.getElementById('lyricBubble');
  const text = document.getElementById('lyricText');
  const api = window.lyricOverlay;

  let currentText = '';
  let currentKind = '';
  let currentSide = 'right';
  let swapCount = 0;
  let currentDisplay = 'transparent';
  let currentColor = '#ffffff';
  // 透明 / 气泡、颜色与字号都由主进程随整包 payload 下发，节拍帧不会覆盖它们。
  const beatState = { active: false, pulse: 0, side: 1 };

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeColor(value) {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
    if (!match) return '#ffffff';
    const hex = match[1];
    return `#${hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex}`;
  }

  function applyBeat(beat) {
    const b = beat && typeof beat === 'object' ? beat : {};
    const pulse = clampNumber(b.pulse, 0, 1, 0);
    const side = Number(b.side) < 0 ? -1 : 1;
    beatState.active = Boolean(b.active) && pulse > 0.004;
    beatState.pulse = beatState.active ? pulse : 0;
    beatState.side = side;
    const p = beatState.pulse;
    stage.style.setProperty('--beat-x', `${(side * p * 2.2).toFixed(2)}px`);
    stage.style.setProperty('--beat-y', `${(p * -1.4).toFixed(2)}px`);
    stage.style.setProperty('--beat-rot', `${(side * p * 1.1).toFixed(2)}deg`);
    stage.style.setProperty('--beat-scale', `${(1 + p * 0.025).toFixed(4)}`);
    bubble.dataset.beat = beatState.active ? '1' : '0';
    if (window.__lyricOverlayDebug) {
      window.__lyricOverlayDebug.beatActive = beatState.active;
      window.__lyricOverlayDebug.beatPulse = Number(beatState.pulse.toFixed(3));
      window.__lyricOverlayDebug.beatSide = beatState.side;
    }
  }

  function pulseLineSwap() {
    swapCount += 1;
    text.classList.remove('line-swap');
    void text.offsetWidth;
    text.classList.add('line-swap');
  }

  function writeDebug(visible, value, kind, fontSize) {
    const cs = getComputedStyle(bubble);
    window.__lyricOverlayDebug = {
      visible,
      text: visible ? value : '',
      kind,
      fontSize,
      side: currentSide,
      display: currentDisplay,
      color: currentColor,
      opacity: cs.opacity,
      background: cs.backgroundColor,
      textColor: cs.color,
      width: window.innerWidth,
      height: window.innerHeight,
      tailDots: bubble.querySelectorAll('.lyric-tail i').length,
      lineSwapCount: swapCount,
      lineSwap: text.classList.contains('line-swap'),
      beatActive: beatState.active,
      beatPulse: Number(beatState.pulse.toFixed(3)),
      beatSide: beatState.side,
    };
  }

  function render(payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    // 节拍帧只更新动效变量，不重绘歌词，避免换句动画被反复打断。
    if (p.beat && p.visible === undefined && p.text === undefined) {
      applyBeat(p.beat);
      return;
    }
    const value = String(p.text || '').trim();
    const kind = p.kind === 'song' ? 'song' : 'lyric';
    const fontSize = Math.round(clampNumber(p.fontSize, 8, 24, 14));
    const side = p.side === 'left' || p.side === 'top' ? p.side : 'right';
    const display = p.display === 'bubble' ? 'bubble' : 'transparent';
    const color = normalizeColor(p.color);
    const visible = Boolean(p.visible && value);
    const wasVisible = bubble.classList.contains('show');

    currentSide = side;
    currentDisplay = display;
    currentColor = color;
    stage.dataset.side = side;
    stage.style.setProperty('--lyric-font-size', `${fontSize}px`);
    stage.style.setProperty('--lyric-color', color);
    bubble.dataset.display = display;
    bubble.dataset.kind = kind;

    if (visible) {
      const changed = value !== currentText || kind !== currentKind;
      if (changed) {
        text.textContent = value;
        // 已显示时换句：只让文字从角色方向滑入，浮窗本身和尾巴保持稳定；首次出现由 .show 过渡负责。
        if (wasVisible) pulseLineSwap();
        else text.classList.remove('line-swap');
      }
      bubble.classList.add('show');
      currentText = value;
      currentKind = kind;
      if (p.beat) applyBeat(p.beat);
    } else {
      bubble.classList.remove('show');
      bubble.dataset.beat = '0';
      text.classList.remove('line-swap');
      text.textContent = '';
      currentText = '';
      currentKind = '';
      applyBeat({ active: false, pulse: 0, side: 1 });
    }
    writeDebug(visible, value, kind, fontSize);
  }

  if (api && typeof api.onBubble === 'function') api.onBubble(render);
})();
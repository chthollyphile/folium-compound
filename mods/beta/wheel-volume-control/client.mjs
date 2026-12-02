export default function activate(folium) {
  if (folium.env?.context === 'export') {
    return;
  }

  // 1% (0..6), 2% (6..26), 3% (26..44), 4% (44..52), 5% (52..72), 6% (72..84), 8% (84..100)
  const EXP_STOPS = [
    0, 1, 2, 3, 4, 5, 6,
    8, 10, 12, 14, 16, 18, 20, 22, 24, 26,
    29, 32, 35, 38, 41, 44,
    48, 52,
    57, 62, 67, 72,
    78, 84,
    92, 100,
  ];

  function getNextVolumeStep(currentStep, dir) {
    if (dir > 0) {
      for (let i = 0; i < EXP_STOPS.length; i++) {
        if (EXP_STOPS[i] > currentStep) return EXP_STOPS[i];
      }
      return 100;
    }
    for (let i = EXP_STOPS.length - 1; i >= 0; i--) {
      if (EXP_STOPS[i] < currentStep) return EXP_STOPS[i];
    }
    return 0;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SLIDE_OFFSET_PX = 12;
  const DEFAULT_GAP_PX = 10;
  const PILL2_WAIT_MAX_MS = 320;
  const NO_PILL2_FALLBACK_MS = 160;

  let hudEl = null;
  let hudIconWrap = null;
  let hudFillEl = null;
  let hudHideTimer = null;
  let hudWatchRaf = null;
  let hudRevealRaf = null;
  let pendingReveal = null;
  let lastIconMode = '';
  let isHudVisible = false;
  let activePillEl = null;
  let activeAnimSpec = { durationMs: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', watchEls: [] };
  let prevOpacityMap = new Map();
  let prevPillTop = null;

  function snapPx(value) {
    const dpr = window.devicePixelRatio || 1;
    return Math.round(value * dpr) / dpr;
  }

  function buildSpeakerSvg(mode) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('shape-rendering', 'geometricPrecision');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.style.display = 'block';

    const body = document.createElementNS(SVG_NS, 'polygon');
    body.setAttribute('points', '11 5 6 9 2 9 2 15 6 15 11 19 11 5');
    body.setAttribute('fill', 'currentColor');
    svg.appendChild(body);

    if (mode === 'muted') {
      const l1 = document.createElementNS(SVG_NS, 'line');
      l1.setAttribute('x1', '21');
      l1.setAttribute('y1', '9');
      l1.setAttribute('x2', '15');
      l1.setAttribute('y2', '15');
      const l2 = document.createElementNS(SVG_NS, 'line');
      l2.setAttribute('x1', '15');
      l2.setAttribute('y1', '9');
      l2.setAttribute('x2', '21');
      l2.setAttribute('y2', '15');
      svg.appendChild(l1);
      svg.appendChild(l2);
    } else {
      const wave1 = document.createElementNS(SVG_NS, 'path');
      wave1.setAttribute('d', 'M15.54 8.46a5 5 0 0 1 0 7.07');
      svg.appendChild(wave1);

      if (mode === 'high') {
        const wave2 = document.createElementNS(SVG_NS, 'path');
        wave2.setAttribute('d', 'M19.07 4.93a10 10 0 0 1 0 14.14');
        svg.appendChild(wave2);
      }
    }

    return svg;
  }

  function ensureHud() {
    if (hudEl && hudEl.isConnected) return hudEl;

    hudEl = document.createElement('div');
    hudEl.setAttribute('data-wheel-volume-hud', 'true');
    Object.assign(hudEl.style, {
      position: 'fixed',
      left: '0px',
      top: '0px',
      zIndex: '2147483647',
      pointerEvents: 'none',
      boxSizing: 'border-box',
      transform: `translateY(${SLIDE_OFFSET_PX}px)`,
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      height: '38px',
      padding: '0 14px',
      borderRadius: '9999px',
      color: 'rgba(255, 255, 255, 0.94)',
      backgroundColor: 'rgba(22, 22, 26, 0.58)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 10px 28px rgba(0, 0, 0, 0.35)',
      backdropFilter: 'blur(24px) saturate(160%)',
      WebkitBackdropFilter: 'blur(24px) saturate(160%)',
      opacity: '0',
    });

    hudIconWrap = document.createElement('div');
    Object.assign(hudIconWrap.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '18px',
      height: '18px',
      flexShrink: '0',
      transition: 'opacity 150ms ease',
    });

    const trackEl = document.createElement('div');
    Object.assign(trackEl.style, {
      width: '116px',
      height: '6px',
      borderRadius: '9999px',
      background: 'rgba(255, 255, 255, 0.2)',
      overflow: 'hidden',
      flexShrink: '0',
    });

    hudFillEl = document.createElement('div');
    Object.assign(hudFillEl.style, {
      width: '0%',
      height: '100%',
      borderRadius: '9999px',
      background: 'rgba(255, 255, 255, 0.9)',
      transition: 'width 110ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease',
    });

    trackEl.appendChild(hudFillEl);
    hudEl.appendChild(hudIconWrap);
    hudEl.appendChild(trackEl);
    document.body.appendChild(hudEl);
    return hudEl;
  }

  function getEffectiveOpacity(el) {
    let op = 1;
    let cur = el;
    for (let i = 0; cur && i < 5 && cur !== document.body; i++) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      op *= parseFloat(cs.opacity);
      if (op <= 0.005) return 0;
      cur = cur.parentElement;
    }
    return op;
  }

  function getSurfaceInfo(el) {
    const cs = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');

    const bfMain = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : cs.webkitBackdropFilter || '';
    const bfBefore = before.backdropFilter && before.backdropFilter !== 'none' ? before.backdropFilter : before.webkitBackdropFilter || '';

    const hasAnyBlur = Boolean((bfMain && bfMain !== 'none') || (bfBefore && bfBefore !== 'none'));
    const hasCssBlur = Boolean(
      (bfMain && bfMain !== 'none' && !bfMain.includes('url(')) ||
      (bfBefore && bfBefore !== 'none' && !bfBefore.includes('url(')),
    );

    const hasBg =
      (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') ||
      (cs.backgroundImage && cs.backgroundImage !== 'none') ||
      (before.backgroundColor && before.backgroundColor !== 'rgba(0, 0, 0, 0)' && before.backgroundColor !== 'transparent') ||
      (before.backgroundImage && before.backgroundImage !== 'none');

    const hasBorder = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;

    let score = 0;
    if (hasAnyBlur) score += 4;
    if (hasBg) score += 2;
    if (hasBorder) score += 1;
    if (radius >= 12) score += 2;

    return { score, hasAnyBlur, hasCssBlur, radius, cs, before };
  }

  function findPill2Above(pillRect, pillEl) {
    let bestBar = null;
    let bestRect = null;
    let bestScore = -1;
    let glassEl = null;

    try {
      const pillCenterX = pillRect.left + pillRect.width / 2;
      const maxBarWidth = Math.max(pillRect.width * 1.1, 600);
      const nodes = document.body.querySelectorAll('div, nav, section, aside, header, footer');

      for (const cur of nodes) {
        if (cur === hudEl || hudEl?.contains(cur)) continue;
        if (cur === pillEl || cur.contains(pillEl)) continue;

        const rect = cur.getBoundingClientRect();
        if (rect.width < 140 || rect.width > maxBarWidth || rect.height < 28 || rect.height > 72) {
          continue;
        }
        if (rect.top > pillRect.top - 26 || rect.bottom < pillRect.top - 32 || rect.bottom > pillRect.top + 12) {
          continue;
        }

        const barCenterX = rect.left + rect.width / 2;
        if (Math.abs(barCenterX - pillCenterX) > 80) continue;

        const info = getSurfaceInfo(cur);
        const btnCount = info.score >= 2 ? 0 : cur.querySelectorAll('button, [role="button"], svg').length;
        if (info.score < 2 && btnCount < 3) continue;

        if (info.cs.display === 'none' || info.cs.visibility === 'hidden') continue;

        const isBetterSurface = info.score > bestScore;
        const isSameScoreHigher = info.score === bestScore && bestRect && rect.top < bestRect.top;

        if (!bestRect || isBetterSurface || isSameScoreHigher) {
          bestBar = cur;
          bestRect = rect;
          bestScore = info.score;
          if (info.hasCssBlur || info.score >= 4) {
            glassEl = cur;
          }
        }
      }
    } catch {
      return { clearBar: null, clearBarRect: null, glassEl: pillEl };
    }

    if (bestBar && !glassEl) {
      const inner = bestBar.querySelectorAll('div');
      for (const child of inner) {
        const info = getSurfaceInfo(child);
        if (info.hasCssBlur || info.score >= 4) {
          glassEl = child;
          break;
        }
      }
      if (!glassEl) glassEl = bestBar;
    }

    if (!glassEl && pillEl) {
      const info = getSurfaceInfo(pillEl);
      if (info.hasCssBlur && info.radius >= 16) {
        glassEl = pillEl;
      }
    }

    return { clearBar: bestBar, clearBarRect: bestRect, glassEl };
  }

  function findAnimSpec(pillEl, clearBar) {
    const watchEls = [];
    const seen = new Set();
    let foundDuration = null;
    let foundEasing = null;

    for (const start of [clearBar, pillEl]) {
      let cur = start;
      for (let depth = 0; cur && depth < 6 && cur !== document.body; depth++) {
        if (!seen.has(cur)) {
          seen.add(cur);
          watchEls.push(cur);

          if (foundDuration === null) {
            const cs = getComputedStyle(cur);
            const props = (cs.transitionProperty || '').split(',').map((s) => s.trim());
            const durs = (cs.transitionDuration || '').split(',').map((s) => s.trim());
            const easings = (cs.transitionTimingFunction || '').split(',').map((s) => s.trim());

            for (let i = 0; i < props.length; i++) {
              const p = props[i];
              if (p === 'all' || p === 'opacity' || p === 'transform') {
                const rawDur = durs[i % durs.length] || '0s';
                const ms = rawDur.endsWith('ms') ? parseFloat(rawDur) : parseFloat(rawDur) * 1000;
                if (ms >= 100 && ms <= 1000) {
                  foundDuration = Math.round(ms);
                  foundEasing = easings[i % easings.length] || 'cubic-bezier(0.22, 1, 0.36, 1)';
                  break;
                }
              }
            }
          }
        }
        cur = cur.parentElement;
      }
    }

    return {
      durationMs: foundDuration ?? 280,
      easing: foundEasing ?? 'cubic-bezier(0.22, 1, 0.36, 1)',
      watchEls,
    };
  }

  function computePlacement(pillRect, clearBarRect) {
    if (clearBarRect) {
      const measuredGap = Math.round(pillRect.top - clearBarRect.bottom);
      const gapPx = measuredGap >= 4 && measuredGap <= 28 ? measuredGap : DEFAULT_GAP_PX;
      return { anchorTop: clearBarRect.top, gapPx };
    }
    return { anchorTop: pillRect.top, gapPx: DEFAULT_GAP_PX };
  }

  function positionHudAt(el, pillRect, anchorTop, gapPx) {
    const hudWidth = el.offsetWidth || 168;
    const hudHeight = el.offsetHeight || 38;
    const centerX = pillRect.left + pillRect.width / 2;
    const rawLeft = Math.max(12, Math.min(window.innerWidth - hudWidth - 12, centerX - hudWidth / 2));
    const rawTop = Math.max(12, anchorTop - gapPx - hudHeight);

    el.style.left = `${snapPx(rawLeft)}px`;
    el.style.top = `${snapPx(rawTop)}px`;
  }

  function applyHudTransition(el, anim) {
    el.style.transition = `opacity ${anim.durationMs}ms ${anim.easing}, transform ${anim.durationMs}ms ${anim.easing}`;
  }

  function stopPillWatch() {
    if (hudWatchRaf) {
      cancelAnimationFrame(hudWatchRaf);
      hudWatchRaf = null;
    }
  }

  function stopRevealWait() {
    if (hudRevealRaf) {
      cancelAnimationFrame(hudRevealRaf);
      hudRevealRaf = null;
    }
    pendingReveal = null;
  }

  function hideHud() {
    stopRevealWait();
    if (hudHideTimer) {
      clearTimeout(hudHideTimer);
      hudHideTimer = null;
    }
    stopPillWatch();
    if (!hudEl || !isHudVisible) return;
    isHudVisible = false;
    applyHudTransition(hudEl, activeAnimSpec);
    hudEl.style.transform = `translateY(${SLIDE_OFFSET_PX}px)`;
    hudEl.style.opacity = '0';
  }

  function applyLiveGlassStyle(el, glassSource) {
    if (!glassSource) return;
    try {
      const info = getSurfaceInfo(glassSource);
      const cs = info.cs;
      const before = info.before;

      let bf = '';
      if (cs.backdropFilter && cs.backdropFilter !== 'none' && !cs.backdropFilter.includes('url(')) {
        bf = cs.backdropFilter;
      } else if (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none' && !cs.webkitBackdropFilter.includes('url(')) {
        bf = cs.webkitBackdropFilter;
      } else if (before.backdropFilter && before.backdropFilter !== 'none' && !before.backdropFilter.includes('url(')) {
        bf = before.backdropFilter;
      }

      if (bf) {
        el.style.backdropFilter = bf;
        el.style.webkitBackdropFilter = bf;
      }

      const bgCol =
        cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent'
          ? cs.backgroundColor
          : before.backgroundColor;

      if (bgCol && bgCol !== 'rgba(0, 0, 0, 0)' && bgCol !== 'transparent') {
        el.style.backgroundColor = bgCol;
      }

      const bgImg = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : before.backgroundImage;
      if (bgImg && bgImg !== 'none') {
        el.style.backgroundImage = bgImg;
      }

      if (cs.borderTopWidth && parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') {
        el.style.borderWidth = `${snapPx(parseFloat(cs.borderTopWidth))}px`;
        el.style.borderStyle = cs.borderTopStyle;
        el.style.borderColor = cs.borderTopColor;
      }
      if (cs.boxShadow && cs.boxShadow !== 'none') {
        el.style.boxShadow = cs.boxShadow;
      }
    } catch {
      // keep default glass fallback
    }
  }

  function startPillWatch() {
    stopPillWatch();
    const tick = () => {
      if (!isHudVisible || !activePillEl || !activePillEl.isConnected) {
        hudWatchRaf = null;
        return;
      }

      const pillRect = activePillEl.getBoundingClientRect();
      let hiding = false;

      for (const el of activeAnimSpec.watchEls) {
        if (!el || !el.isConnected) {
          hiding = true;
          break;
        }
        const cs = getComputedStyle(el);
        const op = parseFloat(cs.opacity);
        const prevOp = prevOpacityMap.has(el) ? prevOpacityMap.get(el) : op;

        if (cs.visibility === 'hidden' || cs.display === 'none' || op <= 0.02) {
          hiding = true;
          break;
        }
        if (op < prevOp - 0.015 && op < 0.96) {
          hiding = true;
          break;
        }
        prevOpacityMap.set(el, op);
      }

      if (!hiding && prevPillTop !== null && pillRect.top > prevPillTop + 2) {
        hiding = true;
      }
      prevPillTop = pillRect.top;

      if (hiding) {
        hideHud();
        return;
      }

      if (hudEl) {
        const { clearBarRect, glassEl } = findPill2Above(pillRect, activePillEl);
        const { anchorTop, gapPx } = computePlacement(pillRect, clearBarRect);
        applyLiveGlassStyle(hudEl, glassEl);
        positionHudAt(hudEl, pillRect, anchorTop, gapPx);
      }

      hudWatchRaf = requestAnimationFrame(tick);
    };
    hudWatchRaf = requestAnimationFrame(tick);
  }

  function renderHudNow(percent, muted, pillEl, clearBar, clearBarRect, glassEl) {
    const el = ensureHud();
    activePillEl = pillEl;
    const pillRect = pillEl.getBoundingClientRect();

    const mode = muted || percent === 0 ? 'muted' : percent < 50 ? 'low' : 'high';
    if (mode !== lastIconMode) {
      lastIconMode = mode;
      hudIconWrap.replaceChildren(buildSpeakerSvg(mode));
    }

    hudIconWrap.style.opacity = muted ? '0.55' : '0.95';
    hudFillEl.style.width = `${percent}%`;
    hudFillEl.style.background = muted
      ? 'rgba(255, 255, 255, 0.35)'
      : 'rgba(255, 255, 255, 0.9)';

    const { anchorTop, gapPx } = computePlacement(pillRect, clearBarRect);
    activeAnimSpec = findAnimSpec(pillEl, clearBar);
    applyLiveGlassStyle(el, glassEl);

    prevOpacityMap = new Map();
    for (const w of activeAnimSpec.watchEls) {
      prevOpacityMap.set(w, parseFloat(getComputedStyle(w).opacity));
    }
    prevPillTop = pillRect.top;

    if (!isHudVisible) {
      el.style.transition = 'none';
      positionHudAt(el, pillRect, anchorTop, gapPx);
      el.style.transform = `translateY(${SLIDE_OFFSET_PX}px)`;
      el.style.opacity = '0';
      void el.offsetHeight;
    } else {
      positionHudAt(el, pillRect, anchorTop, gapPx);
    }

    applyHudTransition(el, activeAnimSpec);
    el.style.transform = 'translateY(0px)';
    el.style.opacity = '1';
    isHudVisible = true;

    startPillWatch();

    if (hudHideTimer) clearTimeout(hudHideTimer);
    hudHideTimer = setTimeout(() => {
      hideHud();
    }, 1100);
  }

  function showVolumeHud(percent, muted, pillEl) {
    const pillRect = pillEl.getBoundingClientRect();
    const { clearBar, clearBarRect, glassEl } = findPill2Above(pillRect, pillEl);

    if (isHudVisible || (clearBar && getEffectiveOpacity(clearBar) >= 0.45)) {
      stopRevealWait();
      renderHudNow(percent, muted, pillEl, clearBar, clearBarRect, glassEl);
      return;
    }

    pendingReveal = {
      percent,
      muted,
      pillEl,
      startedAt: performance.now(),
    };

    if (hudRevealRaf) return;

    const waitTick = () => {
      if (!pendingReveal) {
        hudRevealRaf = null;
        return;
      }

      const { percent: p, muted: m, pillEl: targetPill, startedAt } = pendingReveal;
      if (!targetPill || !targetPill.isConnected || getEffectiveOpacity(targetPill) <= 0.05) {
        stopRevealWait();
        return;
      }

      const elapsed = performance.now() - startedAt;
      const curRect = targetPill.getBoundingClientRect();
      const found = findPill2Above(curRect, targetPill);
      const pill2Opacity = found.clearBar ? getEffectiveOpacity(found.clearBar) : 0;

      if (found.clearBar) {
        if (pill2Opacity >= 0.45 || elapsed >= PILL2_WAIT_MAX_MS) {
          stopRevealWait();
          renderHudNow(p, m, targetPill, found.clearBar, found.clearBarRect, found.glassEl);
          return;
        }
      } else if (elapsed >= NO_PILL2_FALLBACK_MS) {
        stopRevealWait();
        renderHudNow(p, m, targetPill, null, null, found.glassEl);
        return;
      }

      hudRevealRaf = requestAnimationFrame(waitTick);
    };

    hudRevealRaf = requestAnimationFrame(waitTick);
  }

  function findPillFromEvent(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = event.target instanceof Element ? event.target : null;

    const progressRoots = document.querySelectorAll('[data-folium-part="progress.root"]');
    for (const root of progressRoots) {
      let pillContainer = root;
      let interactiveContainer = root;
      let cur = root.parentElement;

      while (cur && cur !== document.body && cur !== document.documentElement) {
        const rect = cur.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
          cur = cur.parentElement;
          continue;
        }
        if (rect.height > 220 || rect.height >= window.innerHeight * 0.45) {
          break;
        }
        pillContainer = cur;
        if (getComputedStyle(cur).pointerEvents !== 'none') {
          interactiveContainer = cur;
        }
        cur = cur.parentElement;
      }

      const activeBox = interactiveContainer;
      const pillRect = activeBox.getBoundingClientRect();
      if (pillRect.width === 0 || pillRect.height === 0) continue;

      const hitByPath =
        path.includes(root) ||
        path.includes(activeBox) ||
        path.includes(pillContainer) ||
        (target && (root.contains(target) || activeBox.contains(target)));

      const hitByCoords =
        event.clientX >= pillRect.left &&
        event.clientX <= pillRect.right &&
        event.clientY >= pillRect.top &&
        event.clientY <= pillRect.bottom;

      if (!hitByPath && !hitByCoords) continue;

      for (const node of path) {
        if (!(node instanceof Element)) continue;
        if (node === pillContainer || node === activeBox || node === root) break;
        if (
          node.matches(
            'textarea, select, input[type="text"], input[type="search"], [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"]',
          )
        ) {
          return null;
        }
      }

      if (getComputedStyle(activeBox).visibility !== 'hidden') {
        return activeBox;
      }
    }

    return null;
  }

  let wheelAccum = 0;
  let lastWheelAt = 0;
  const TRACKPAD_THRESHOLD = 24;

  function normalizeDeltaY(event) {
    let dy = event.deltaY;
    if (event.deltaMode === 1) dy *= 33;
    else if (event.deltaMode === 2) dy *= 300;
    return dy;
  }

  function onWheel(event) {
    try {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const pill = findPillFromEvent(event);
      if (!pill) return;

      const dy = normalizeDeltaY(event);
      if (dy === 0) return;

      event.preventDefault();
      event.stopPropagation();

      const now = Date.now();
      if (now - lastWheelAt > 250 || (wheelAccum !== 0 && Math.sign(dy) !== Math.sign(wheelAccum))) {
        wheelAccum = 0;
      }
      lastWheelAt = now;
      wheelAccum += dy;

      if (Math.abs(wheelAccum) < TRACKPAD_THRESHOLD) return;

      const dir = wheelAccum < 0 ? 1 : -1;
      wheelAccum = 0;

      const state = folium.playback.getVolume();
      const currentStep = Math.round((Number(state?.volume) || 0) * 100);
      const nextStep = getNextVolumeStep(currentStep, dir);

      let isMuted = Boolean(state?.muted);

      if (nextStep !== currentStep) {
        folium.playback.setVolume(nextStep / 100);
      }
      if (isMuted && dir > 0 && nextStep > 0) {
        folium.playback.setMuted(false);
        isMuted = false;
      }

      showVolumeHud(nextStep, isMuted, pill);
    } catch (err) {
      folium.log?.error?.(String(err));
    }
  }

  document.addEventListener('wheel', onWheel, { capture: true, passive: false });

  return () => {
    document.removeEventListener('wheel', onWheel, { capture: true });
    if (hudHideTimer) clearTimeout(hudHideTimer);
    stopRevealWait();
    stopPillWatch();
    if (hudEl) {
      hudEl.remove();
      hudEl = null;
    }
  };
}
'use strict';

(() => {
  const host = window.sleeve;
  const $ = (s) => document.querySelector(s);
  const root = $('#sleeve'),
    rig = $('.rig'),
    sheet = $('.sheet'),
    tile = $('.tile');
  const disc = $('.disc'),
    edgeArm = $('.edge-arm'),
    soloRig = $('.solo-rig'),
    deck = $('.deck'),
    main = $('.toggle'),
    heart = $('.like'),
    loopBtn = $('.loop'),
    queueBtn = $('.queue-btn');
  const queueSurface = $('.queue-surface'),
    qCount = $('.q-count'),
    qShuffle = $('.q-shuffle'),
    qClose = $('.q-close'),
    qList = $('.q-list'),
    toast = $('.toast');
  const title = $('.meta strong'),
    artist = $('.credit span'),
    edition = $('.edition');
  const arc = $('.trackArc'),
    engraving = $('.static-etch'),
    textPath = $('.ring-song textPath');
  const rail = $('.rail'),
    seek = $('input'),
    railOut = $('.rail output'),
    time = $('.credit time'),
    elapsed = $('.elapsed');
  const art = window.createArtwork(root);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const trackActions = [main, heart, $('.previous'), $('.next')];
  const allActions = [...trackActions, loopBtn, queueBtn];
  const labels = { previous: '上一首', next: '下一首', toggle: '播放', like: '收藏' };
  const loopOrder = ['off', 'all', 'one'];
  const loopNames = { off: '顺序播放', all: '列表循环', one: '单曲循环' };
  const loopHints = {
    off: '顺序播放（点击切列表循环）',
    all: '列表循环（点击切单曲循环）',
    one: '单曲循环（点击切顺序播放）',
  };
  const set = (name, value) => root.style.setProperty('--' + name, value);
  const flag = (name, value) => root.toggleAttribute('data-' + name, !!value);
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const fmt = (sec) => {
    const n = Math.max(0, Math.floor(sec || 0));
    const pad = (x) => String(x).padStart(2, '0');
    return (
      (n >= 3600 ? Math.floor(n / 3600) + ':' + pad(Math.floor(n / 60) % 60) : Math.floor(n / 60)) +
      ':' +
      pad(n % 60)
    );
  };
  let prefs = {},
    g = {},
    type = '',
    open = false,
    queueOpen = false,
    zone = 'outside',
    coverTimer,
    hoverTimer,
    toastTimer,
    gesture = null;
  let song = {
    key: '',
    title: '',
    artist: '',
    position: 0,
    duration: 0,
    playing: false,
    liked: false,
    loopMode: 'off',
  };
  let queueData = { version: '', kind: 'queue', length: 0, currentIndex: -1, offset: 0, items: [] };
  let scrollCenterPending = false,
    resetScrollNext = false;
  let stamp = 0,
    reading = false,
    hoverSec = null,
    scrub = null,
    waiting = null,
    ignoreClick = false,
    pressing = false;
  let accent = '#f58c60',
    drawDeck,
    frame = 0,
    prevFrame = 0,
    rpm = 0,
    phase = 0,
    arm = -32,
    up = 1;
  const still = () => prefs.still || reduce.matches;
  const portrait = () => type === 'depth' || type === 'flat';
  const drawerStyle = () => Boolean(g.drawer > 0);
  const hasFocus = () => root.matches(':has(:focus-visible)');
  const position = () => {
    if (scrub) return scrub.position;
    if (waiting && performance.now() < waiting.until) return waiting.position;
    const drift = song.playing ? Math.min(1.15, (performance.now() - stamp) / 1000) : 0;
    const current = song.position + drift;
    return song.duration > 0 ? clamp(current, 0, song.duration) : Math.max(0, current);
  };

  function showToast(text) {
    if (!text) return;
    toast.textContent = text;
    toast.dataset.show = 'true';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.dataset.show = 'false';
    }, 1350);
  }

  function measureText(text, font, spacing = 0) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = font;
    const chars = Array.from(text);
    return ctx.measureText(text).width + Math.max(0, chars.length - 1) * spacing;
  }

  function engrave() {
    if (type !== 'edge') return;
    const node = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
    const name = song.title || '留声卡';
    const chars = Array.from(name);
    const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name);
    engraving.replaceChildren();
    if (cjk) {
      const words = chars.length > 11 ? [...chars.slice(0, 10), '…'] : chars;
      const step = Math.min(0.215, 1.74 / Math.max(1, words.length - 1));
      const letters = ['✧', ...words, '✧'];
      letters.forEach((letter, i) => {
        const a = (i - (letters.length - 1) / 2) * step;
        const el = node('text');
        el.setAttribute('x', 120 + (g.left ? 98 : -98) * Math.cos(a));
        el.setAttribute('y', 124.4 + 98 * Math.sin(a));
        el.textContent = letter;
        if (!i || i === letters.length - 1) el.setAttribute('fill', 'var(--arc)');
        engraving.append(el);
      });
    } else {
      const txt = node('text'),
        path = node('textPath');
      path.setAttribute('href', g.left ? '#fl-right' : '#fl-latin');
      path.setAttribute('startOffset', '50%');
      const letters = chars.slice(0, 32);
      while (letters.length > 1 && measureText(letters.join(''), '500 13px -apple-system, sans-serif', 0.25) > 155)
        letters.pop();
      path.textContent = '✧  ' + letters.join('') + (chars.length > letters.length ? '…' : '') + '  ✧';
      txt.append(path);
      engraving.append(txt);
    }

    const orbitFont = '500 12.5px "PingFang SC", -apple-system, sans-serif';
    let basePhrase = name + (song.artist ? ' · ' + song.artist : '');
    const baseChars = Array.from(basePhrase);
    while (baseChars.length > 4 && measureText(baseChars.join('') + '…  ✦  ', orbitFont, 1.5) > 540) {
      baseChars.pop();
    }
    const cleanText = baseChars.length < Array.from(basePhrase).length ? baseChars.join('') + '…' : basePhrase;
    const minUnit = cleanText + '   ✦   ';
    const minWidth = Math.max(40, measureText(minUnit, orbitFont, 1.5));
    const repeats = Math.max(1, Math.min(6, Math.floor(600 / minWidth)));
    const spaceWidth = Math.max(4, measureText('\u00A0', orbitFont, 1.5));
    const extraSpaces = Math.max(0, Math.min(6, Math.floor((600 - repeats * minWidth) / (repeats * 2 * spaceWidth))));
    const pad = '\u00A0'.repeat(2 + extraSpaces);
    const unit = cleanText + pad + '✦' + pad;
    textPath.removeAttribute('textLength');
    textPath.removeAttribute('lengthAdjust');
    textPath.textContent = unit.repeat(repeats);
  }

  function updateClock() {
    const value = position(),
      max = song.duration;
    const ratio = max > 0 ? clamp(value / max, 0, 1) : 0;
    const percent = ratio * 100;
    const now = fmt(value),
      both = now + ' / ' + (max ? fmt(max) : '–:––');
    const shownTip = hoverSec !== null && !scrub ? fmt(hoverSec) + ' / ' + (max ? fmt(max) : '–:––') : both;
    const tipPct =
      hoverSec !== null && !scrub && max > 0 ? clamp((hoverSec / max) * 100, 12, 88) : clamp(percent, 12, 88);

    rail.style.setProperty('--at', percent + '%');
    rail.style.setProperty('--tip-x', tipPct.toFixed(1) + '%');
    arc.setAttribute('stroke-dasharray', percent + ' 100');
    set('solo-arm', (-2 + ratio * 17).toFixed(1) + 'deg');
    set('edge-arm', (-9 + ratio * 20).toFixed(1) + 'deg');

    if (!scrub) seek.value = String(value);
    seek.setAttribute('aria-valuetext', both);
    const clockText = type === 'square' && open && song.key ? now : '';
    if (time.textContent !== clockText) time.textContent = clockText;
    const full = !!(reading || scrub || seek.matches(':focus-visible'));
    elapsed.textContent = portrait() && full && both.length < 15 ? both : now;
    railOut.textContent = shownTip;
    flag('read', full);
  }

  function renderQueueList() {
    const prevScroll = resetScrollNext ? 0 : qList.scrollTop;
    resetScrollNext = false;
    const { items, length, currentIndex, kind } = queueData;
    const isFm = kind === 'fm';
    const isStage = kind === 'stage';
    const isUnsupported = kind === 'unsupported';
    qCount.textContent = isFm
      ? '私人 FM'
      : length > 0
        ? `播放队列 · ${length} 首`
        : '播放队列';
    qShuffle.disabled = isFm || isStage || isUnsupported || length <= 1;
    qShuffle.title = qShuffle.disabled
      ? isFm
        ? '私人 FM 暂不支持打乱队列'
        : isStage
          ? '外部播放暂不支持打乱队列'
          : '队列不足两首，无需打乱'
      : '保留当前曲目，随机打乱后续队列';

    const frag = document.createDocumentFragment();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'q-empty';
      empty.textContent = isUnsupported
        ? '当前 Folia 版本暂不支持读取播放队列'
        : isFm
          ? '正在收听私人 FM'
          : '播放队列为空';
      frag.append(empty);
      qList.replaceChildren(frag);
      return;
    }

    const firstIndex = items[0].index;
    const lastIndex = items[items.length - 1].index;
    if (firstIndex > 0) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'q-page';
      prevBtn.dataset.pageOffset = String(Math.max(0, firstIndex - 200));
      prevBtn.textContent = `查看更早的曲目（前 ${firstIndex} 首）`;
      frag.append(prevBtn);
    }

    for (const item of items) {
      const isCur = item.index === currentIndex;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'q-item';
      row.disabled = isStage;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(isCur));
      row.dataset.qindex = String(item.index);
      row.dataset.current = String(isCur);

      const num = document.createElement('span');
      num.className = 'q-num';
      if (isCur) {
        const bars = document.createElement('span');
        bars.className = 'q-bars';
        bars.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
        num.append(bars);
      } else {
        num.textContent = String(item.index + 1).padStart(2, '0');
      }

      const info = document.createElement('span');
      info.className = 'q-info';
      const tEl = document.createElement('span');
      tEl.className = 'q-title';
      tEl.textContent = item.title || '未命名歌曲';
      const aEl = document.createElement('span');
      aEl.className = 'q-artist';
      aEl.textContent = item.artist || '未知乐手';
      info.append(tEl, aEl);

      row.append(num, info);
      if (item.duration > 0) {
        const dur = document.createElement('span');
        dur.className = 'q-dur';
        dur.textContent = fmt(item.duration);
        row.append(dur);
      }
      frag.append(row);
    }

    if (lastIndex + 1 < length) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'q-page';
      nextBtn.dataset.pageOffset = String(lastIndex + 1);
      nextBtn.textContent = `加载后续曲目（余 ${length - lastIndex - 1} 首）`;
      frag.append(nextBtn);
    }

    qList.replaceChildren(frag);
    if (scrollCenterPending) {
      scrollCenterPending = false;
      const activeRow = qList.querySelector('.q-item[data-current="true"]');
      if (activeRow) {
        const fitsFromTop = activeRow.offsetTop + activeRow.offsetHeight <= qList.clientHeight - 8;
        qList.scrollTop = fitsFromTop ? 0 : Math.max(0, activeRow.offsetTop - 48);
      } else {
        qList.scrollTop = 0;
      }
    } else {
      qList.scrollTop = prevScroll;
    }
  }

  function animate(now) {
    frame = 0;
    if (!portrait() || document.hidden || !prefs.visible) return;
    const dt = prevFrame ? clamp((now - prevFrame) / 1000, 0, 0.12) : 0;
    if (prevFrame && dt < 0.033) {
      wake();
      return;
    }
    prevFrame = now;
    const move = (a, b, s) =>
      still() || Math.abs(a - b) < 0.003 ? b : a + (b - a) * (1 - Math.exp(-s * dt));
    const target = song.playing ? (18 * position()) / (song.duration || Infinity) : -32;
    rpm = move(rpm, song.playing ? 1 : 0, 6);
    up = move(up, song.playing && Math.abs(target - arm) < 2 ? 0 : 1, 13);
    if (song.playing || up > 0.45) arm = move(arm, target, 8);
    if (!still()) phase = (phase + (dt * Math.PI * 2 * rpm) / prefs.speed) % (Math.PI * 2);
    if (type === 'depth') {
      if (!drawDeck) drawDeck = window.createTurntable($('.deck canvas'));
      drawDeck({
        azimuth: prefs.azimuth,
        elevation: prefs.elevation,
        accent,
        arm,
        up,
        phase,
        playing: song.playing,
      });
    } else {
      deck.style.setProperty('--phase', phase + 'rad');
      deck.style.setProperty('--arm', arm + 'deg');
    }
    if (!still() && !open && (rpm > 0 || song.playing || up !== 1 || Math.abs(arm - target) > 0.005)) wake();
    else prevFrame = 0;
  }
  function wake() {
    if (!frame && portrait() && prefs.visible && !document.hidden) frame = requestAnimationFrame(animate);
  }
  function controls() {
    rig.dataset.state = type === 'edge' && !open ? 'arc' : 'show';
    sheet.inert = type === 'edge' && !open;
    disc.hidden = type !== 'edge';
    disc.inert = type !== 'edge';
    if (edgeArm) edgeArm.toggleAttribute('hidden', type !== 'edge');
    soloRig.hidden = type !== 'square';
    deck.hidden = !portrait();
    $('.deck canvas').hidden = type === 'depth' ? false : true;
    $('.fp-table').hidden = type !== 'flat';
    $('.dim').hidden = !(portrait() || type === 'square' || type === 'edge');
    elapsed.hidden = !portrait() && type !== 'capsule';
    const retract = !open && (type === 'square' || portrait() || type === 'capsule');
    for (const button of allActions) {
      if (type === 'keys') {
        button.inert = !open && (button === loopBtn || button === queueBtn);
      } else {
        button.inert = retract && (type === 'square' ? true : button !== main);
      }
    }
    queueSurface.inert = !queueOpen;
    queueSurface.setAttribute('aria-hidden', String(!queueOpen));
    queueBtn.setAttribute('aria-expanded', String(queueOpen));
    rail.inert = retract || (!open && type === 'keys') || (queueOpen && type === 'plain');
    if (type === 'keys' || type === 'capsule') tile.setAttribute('aria-expanded', String(open));
    else tile.removeAttribute('aria-expanded');
    tile.setAttribute(
      'aria-label',
      type === 'keys' || type === 'capsule'
        ? '切换歌曲详情'
        : type === 'square' || portrait()
          ? '显示操作按钮'
          : '播放或暂停'
    );
    updateClock();
    wake();
  }
  function expand(value) {
    if (!value && queueOpen) return;
    if (value === open) return;
    open = value;
    flag('open', open);
    flag('art', false);
    host.open(open);
    controls();
  }
  function setQueueOpen(next, offset) {
    const want = Boolean(next);
    if (want === queueOpen && offset === undefined) return;
    queueOpen = want;
    flag('queue', queueOpen);
    flag('art', false);
    if (queueOpen) {
      scrollCenterPending = offset === undefined;
      if (type === 'square' || type === 'edge' || portrait() || type === 'keys' || type === 'capsule') {
        expand(true);
      }
      host.queue(true, offset);
      renderQueueList();
    } else {
      host.queue(false);
    }
    controls();
    if (!queueOpen) hover();
  }
  function hover() {
    clearTimeout(hoverTimer);
    clearTimeout(coverTimer);
    if (gesture || scrub || pressing) return;
    if (queueOpen) {
      flag('art', false);
      return;
    }
    flag('art', false);
    if (type === 'keys' || type === 'capsule' || type === 'plain' || type === 'strip') return;
    const inside = zone !== 'outside';
    const want = hasFocus() || (type === 'square' ? zone === 'controls' : inside);
    if (want) {
      if (type === 'edge' && !open && !hasFocus()) hoverTimer = setTimeout(() => expand(true), 130);
      else if (type === 'square' && !open && !hasFocus()) hoverTimer = setTimeout(() => expand(true), 90);
      else expand(true);
    } else {
      if (open) hoverTimer = setTimeout(() => expand(false), type === 'edge' ? 235 : 210);
      if (type === 'square' && prefs.reveal && zone === 'card' && song.key)
        coverTimer = setTimeout(() => flag('art', true), 1100);
    }
  }
  function setZone(next) {
    if (next === zone) return;
    zone = next;
    hover();
  }
  function point(e) {
    if (!type || !prefs.visible) return;
    const { clientX: x, clientY: y } = e;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return setZone('outside');
    if (type === 'edge') {
      return setZone(open || e.target.closest?.('.disc') ? 'card' : 'outside');
    }
    if (type === 'square') {
      const bottomBand = (open ? 102 + g.extra : 102) * g.scale;
      return setZone(y >= innerHeight - bottomBand ? 'controls' : 'card');
    }
    setZone('card');
  }
  document.addEventListener('pointerover', point);
  document.addEventListener('pointerdown', point, true);
  document.documentElement.addEventListener('pointerleave', () => setZone('outside'));
  document.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget) setZone('outside');
  });

  function view(data) {
    const reset =
      data.reset ||
      type !== data.g.type ||
      g.left !== data.g.left ||
      prefs.scale !== data.prefs.scale ||
      prefs.visible !== data.prefs.visible;
    g = data.g;
    prefs = data.prefs;
    type = g.type;

    // Mount single queue surface inside .rig for flat drawer styles, or inside .sheet for back-sleeve overlays.
    const wantParent = drawerStyle() ? rig : sheet;
    if (queueSurface.parentNode !== wantParent) {
      if (wantParent === sheet) sheet.insertBefore(queueSurface, soloRig);
      else rig.insertBefore(queueSurface, toast);
    }

    if (reset) {
      clearTimeout(hoverTimer);
      clearTimeout(coverTimer);
      open = false;
      queueOpen = false;
      zone = 'outside';
      reading = false;
      hoverSec = null;
      pressing = false;
      gesture = null;
      scrub = null;
      flag('setup', true);
      flag('open', false);
      flag('queue', false);
      flag('art', false);
      flag('drag', false);
      rail.removeAttribute('data-seeking');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      host.open(false);
      host.queue(false);
    }
    const queueUpAnchor = Boolean(g.drawer && g.queueUp && g.queueWide);
    root.hidden = false;
    root.dataset.style = type;
    root.dataset.etch = prefs.etch;
    root.dataset.finish = prefs.finish || 'bleed';
    flag('left', g.left);
    flag('up', !!g.up);
    flag('queue-up', queueUpAnchor);
    flag('locked', prefs.locked);
    flag('still', still());
    if (!prefs.reveal || queueOpen) flag('art', false);
    root.style.width = g.w + 'px';
    root.style.height = (g.h + (g.drawer || 0)) + 'px';
    const right = g.edge && !g.left;
    const upAnchor = (type === 'square' && !!g.up) || queueUpAnchor;
    root.style.top = upAnchor ? 'auto' : -g.inset + 'px';
    root.style.bottom = upAnchor ? -g.inset + 'px' : 'auto';
    root.style.left = right ? 'auto' : g.edge ? '0px' : -g.inset + 'px';
    root.style.right = right ? '0px' : 'auto';
    root.style.transformOrigin = (right ? 'right ' : 'left ') + (upAnchor ? 'bottom' : 'top');
    root.style.transform = 'scale(' + g.scale + ')';
    for (const k of ['width', 'height', 'extra', 'radius']) set(k, g[k] + 'px');
    set('speed', prefs.speed + 's');
    controls();
    engrave();
    if (reset) {
      void sheet.offsetHeight;
      flag('setup', false);
    }
  }
  function receive(state) {
    const changed = state.key !== song.key;
    if (changed) {
      if (scrub) {
        scrub = null;
        rail.removeAttribute('data-seeking');
      }
      waiting = null;
      const match = (state.title || '').match(/^(.+?)\s*[(（\[]\s*(Live|Remix|Acoustic|现场版)\s*[)）\]]$/i);
      title.textContent = match ? match[1] : state.title || (state.key ? '未命名歌曲' : '留声卡');
      edition.hidden = !match;
      edition.textContent = match ? match[2] : '';
      artist.textContent = state.artist || state.album || (state.key ? '未知乐手' : '等待播放');
      $('.meta').title = state.title || '留声卡';
      artist.title = artist.textContent;
    }
    if (waiting && Math.abs(waiting.position - state.position) < 1.6) waiting = null;
    const paletteChanged = changed || !song.theme || song.theme.join() !== state.theme?.join();
    song = state;
    stamp = performance.now();
    const mode = loopOrder.includes(song.loopMode) ? song.loopMode : 'off';
    root.dataset.running = String(song.playing);
    root.dataset.liked = String(song.liked);
    root.dataset.loop = mode;
    if (paletteChanged) accent = art.track(song);
    if (changed) {
      engrave();
      if (type === 'edge' && !open && !still() && song.key)
        engraving.animate(
          [
            { opacity: 0.72, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 320, easing: 'ease-out' }
        );
    }
    for (const el of trackActions) el.disabled = !song.key;
    heart.disabled = !song.canLike || !song.key;
    heart.setAttribute('aria-pressed', String(song.liked));
    labels.like = !song.canLike ? '此音源暂不支持收藏' : song.liked ? '取消收藏' : '收藏';
    labels.toggle = song.playing ? '暂停' : '播放';
    for (const name of Object.keys(labels)) {
      const el = $('.' + name);
      el.setAttribute('aria-label', labels[name]);
      el.title = labels[name];
    }
    loopBtn.setAttribute('aria-label', loopNames[mode]);
    loopBtn.title = loopHints[mode];
    disc.setAttribute('aria-label', (song.title || '留声卡') + ' · ' + labels.toggle);
    seek.max = String(song.duration || 1);
    seek.disabled = !song.key || !song.duration;
    updateClock();
    wake();
  }

  function command(name, value) {
    if (name === 'loop' || name === 'shuffle' || name === 'playQueue') {
      host.play(name, song.key, value);
      return;
    }
    if (song.key) host.play(name, song.key, value);
  }

  // Unified click handler: check ancestor containment BEFORE any DOM mutation (prevents detached-node auto-close)
  document.addEventListener('click', (e) => {
    const insideInteractive = Boolean(e.target.closest('.sheet, .disc, .queue-surface'));
    if (!insideInteractive) {
      if (queueOpen) setQueueOpen(false);
      return;
    }
    const qRow = e.target.closest('.q-item');
    if (qRow) {
      const idx = Number(qRow.dataset.qindex);
      if (Number.isInteger(idx) && idx >= 0) {
        command('playQueue', { index: idx, version: queueData.version });
      }
      return;
    }
    const pageBtn = e.target.closest('.q-page');
    if (pageBtn) {
      const nextOffset = Number(pageBtn.dataset.pageOffset);
      if (Number.isInteger(nextOffset) && nextOffset >= 0) {
        resetScrollNext = true;
        host.queue(true, nextOffset);
      }
      return;
    }
    if (e.target.closest('.q-shuffle')) {
      resetScrollNext = true;
      command('shuffle');
      return;
    }
    if (e.target.closest('.q-close')) {
      setQueueOpen(false);
      return;
    }
    if (e.target.closest('.queue-btn')) {
      setQueueOpen(!queueOpen);
      return;
    }
    if (e.target.closest('.loop')) {
      const currentMode = loopOrder.includes(song.loopMode) ? song.loopMode : 'off';
      const nextMode = loopOrder[(loopOrder.indexOf(currentMode) + 1) % loopOrder.length];
      song = { ...song, loopMode: nextMode };
      root.dataset.loop = nextMode;
      loopBtn.setAttribute('aria-label', loopNames[nextMode]);
      loopBtn.title = loopHints[nextMode];
      showToast(loopNames[nextMode]);
      command('loop', nextMode);
      return;
    }
    for (const name of Object.keys(labels)) {
      if (e.target.closest('.' + name)) {
        command(name);
        return;
      }
    }
    if (e.target.closest('.disc')) {
      command('toggle');
      return;
    }
    if (e.target.closest('.tile')) {
      if (type === 'keys' || type === 'capsule') {
        if (queueOpen && open) {
          setQueueOpen(false);
        }
        expand(!open);
      } else if (type === 'square' || portrait()) expand(true);
      // Both clicks precede dblclick. Keep the edge sleeve for dragging and
      // liking, and the exposed disc for playback. Keyboard activation still works.
      else if (type !== 'edge' || e.detail === 0) command('toggle');
    }
  });

  // Double-clicking the cover in Edge Slipcase mode stamps / removes the physical FAV Hype Sticker
  tile.addEventListener('dblclick', () => {
    if (type === 'edge' && song.canLike) command('like');
  });
  rig.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible') && (portrait() || type === 'edge' || type === 'square'))
      expand(true);
    updateClock();
  });
  rig.addEventListener('focusout', () => queueMicrotask(hover));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.activeElement?.blur();
      clearTimeout(hoverTimer);
      if (queueOpen) setQueueOpen(false);
      else expand(false);
    } else if (e.code === 'Space' && !e.repeat && e.target === document.body) {
      e.preventDefault();
      command('toggle');
    }
  });

  rail.addEventListener('pointerenter', () => {
    reading = true;
    updateClock();
  });
  rail.addEventListener('pointermove', (e) => {
    if (!song.duration) return;
    const rect = rail.getBoundingClientRect();
    const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    hoverSec = ratio * song.duration;
    updateClock();
  });
  rail.addEventListener('pointerleave', () => {
    reading = false;
    hoverSec = null;
    updateClock();
  });
  seek.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !song.duration) return;
    clearTimeout(hoverTimer);
    scrub = { key: song.key, position: position() };
    rail.setAttribute('data-seeking', '');
    if (seek.hasPointerCapture(e.pointerId) === false && e.isTrusted) seek.setPointerCapture(e.pointerId);
  });
  function commitSeek(value) {
    waiting = { position: value, until: performance.now() + 950 };
    command('seek', value);
  }
  seek.addEventListener('input', () => {
    if (scrub) scrub.position = seek.valueAsNumber;
    else commitSeek(seek.valueAsNumber);
    updateClock();
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.action, .queue-surface')) {
      pressing = true;
      clearTimeout(hoverTimer);
      return;
    }
    if (!e.target.closest('.sheet,.disc') || e.target.closest('.action,.rail') || gesture || prefs.locked)
      return;
    clearTimeout(hoverTimer);
    clearTimeout(coverTimer);
    flag('art', false);
    gesture = { id: e.pointerId, x: e.screenX, y: e.screenY, moved: false };
    host.drag('start');
  });
  document.addEventListener('pointermove', (e) => {
    point(e);
    if (!gesture) return;
    if (gesture.id !== e.pointerId) return;
    if (!gesture.moved && Math.hypot(e.screenX - gesture.x, e.screenY - gesture.y) > 4) {
      gesture.moved = true;
      document.body.setPointerCapture(e.pointerId);
      flag('drag', true);
    }
    if (gesture.moved) host.drag('move');
  });
  function release(cancelled) {
    if (pressing) {
      pressing = false;
      hover();
    }
    if (scrub) {
      const pending = scrub;
      scrub = null;
      if (!cancelled && pending.key === song.key) commitSeek(pending.position);
      rail.removeAttribute('data-seeking');
      updateClock();
      hover();
    }
    if (!gesture) return;
    ignoreClick = gesture.moved;
    gesture = null;
    flag('drag', false);
    host.drag(cancelled ? 'cancel' : 'end');
    if (ignoreClick)
      setTimeout(() => {
        ignoreClick = false;
      }, 0);
    hover();
  }
  window.addEventListener('pointerup', () => release(false));
  window.addEventListener('pointercancel', () => release(true));
  window.addEventListener('blur', () => release(true));
  document.addEventListener(
    'click',
    (event) => {
      if (ignoreClick) {
        event.stopPropagation();
        event.preventDefault();
        ignoreClick = false;
      }
    },
    true
  );
  document.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    host.menu();
  });
  reduce.addEventListener('change', () => {
    flag('still', still());
    wake();
  });
  document.addEventListener('visibilitychange', () => {
    prevFrame = 0;
    if (!document.hidden) wake();
  });
  setInterval(() => {
    if (song.playing && prefs.visible && !document.hidden && !scrub) updateClock();
  }, 250);
  host.subscribe((name, payload) => {
    if (name === 'view') view(payload);
    else if (name === 'track') receive(payload);
    else if (name === 'queue' && payload && Array.isArray(payload.items)) {
      queueData = payload;
      renderQueueList();
    } else if (name === 'queue-toggle') {
      setQueueOpen(payload === true);
    } else if (name === 'notice' && payload?.text) {
      showToast(payload.text);
    } else if (name === 'artwork')
      void art.load(payload).then((color) => {
        if (color) {
          accent = color;
          wake();
        }
      });
  });
  host.ready();
})();

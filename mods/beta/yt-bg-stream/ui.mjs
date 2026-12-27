// Interface do YT-BG: uma pilula discreta que abre um painel.
// So desenha e avisa o que foi clicado; quem decide e o client.mjs.

export const CSS = `
.ytbg { position:absolute; left:18px; bottom:18px; z-index:60; pointer-events:none; opacity:0; transition:opacity .25s ease;
  font:500 12px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif; color:var(--fg);
  --fg:#f4f4f6; --muted:rgba(244,244,246,.66); --line:rgba(255,255,255,.12); --fill:rgba(255,255,255,.08); --fill2:rgba(255,255,255,.16);
  --bg:rgba(18,18,23,.9); --accent:#fff; --ok:#5fd38d; --warn:#f2b95c; --bad:#ff8080; }
.ytbg.day { --fg:#1b1b20; --muted:rgba(27,27,32,.68); --line:rgba(0,0,0,.12); --fill:rgba(0,0,0,.06); --fill2:rgba(0,0,0,.12);
  --bg:rgba(250,250,252,.94); --ok:#1d8a4e; --warn:#9a6200; --bad:#c23030; }
.ytbg.show { opacity:1; }
.ytbg.show .pill, .ytbg.open .panel { pointer-events:auto; }
.ytbg * { box-sizing:border-box; }
.ytbg button, .ytbg input, .ytbg select { font:inherit; color:inherit; }
.ytbg button { border:0; background:none; cursor:pointer; padding:0; }
.ytbg button:focus-visible, .ytbg input:focus-visible, .ytbg select:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.ytbg [hidden] { display:none !important; }

.pill { display:flex; align-items:center; gap:8px; height:32px; padding:0 12px !important; border-radius:16px;
  background:var(--bg) !important; border:1px solid var(--line) !important; box-shadow:0 4px 18px rgba(0,0,0,.28); font-weight:600 !important; }
.pill .off { color:var(--muted); font-variant-numeric:tabular-nums; font-weight:500; }
.dot { width:8px; height:8px; border-radius:50%; background:var(--muted); flex:none; }
.dot.ok { background:var(--ok); } .dot.warn { background:var(--warn); } .dot.bad { background:var(--bad); }
.dot.busy { background:none; border:2px solid var(--fill2); border-top-color:var(--fg); width:12px; height:12px; animation:ytbg-spin .8s linear infinite; }
@keyframes ytbg-spin { to { transform:rotate(360deg); } }

.panel { position:absolute; left:0; bottom:42px; width:340px; max-height:min(720px, calc(100vh - 110px)); overflow-y:auto; overscroll-behavior:contain;
  padding:14px; border-radius:16px; background:var(--bg); border:1px solid var(--line); box-shadow:0 14px 44px rgba(0,0,0,.4);
  display:flex; flex-direction:column; gap:14px; visibility:hidden; opacity:0; transform:translateY(6px); transition:opacity .16s ease, transform .16s ease, visibility .16s; }
.panel::-webkit-scrollbar { width:6px; } .panel::-webkit-scrollbar-thumb { background:var(--fill2); border-radius:3px; }
.open .panel { visibility:visible; opacity:1; transform:none; }

.now { display:flex; gap:10px; align-items:center; }
.thumb { width:88px; aspect-ratio:16/9; border-radius:8px; object-fit:cover; background:var(--fill); flex:none; }
.txt { min-width:0; flex:1; }
.ttl { font-weight:600; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }
.sub { color:var(--muted); font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

.modes { display:grid; grid-template-columns:repeat(3,1fr); gap:4px; }
.modes button { height:30px; border-radius:8px; background:var(--fill); font-weight:600; }
.modes button:hover, .btn:hover, .step:hover { background:var(--fill2); }
.modes button[aria-pressed=true] { background:var(--fg); color:var(--bg); }
.day .modes button[aria-pressed=true] { color:#fff; }

.row { display:flex; align-items:center; gap:8px; }
.row .grow { flex:1; min-width:0; }
.box { display:flex; flex-direction:column; gap:10px; padding:12px; border-radius:12px; background:var(--fill); }
.status { font-weight:600; }
.btn { height:28px; padding:0 10px !important; border-radius:8px; background:var(--fill) !important; font-weight:600; white-space:nowrap; }
.btn:hover { background:var(--fill2) !important; }
.step { width:30px; height:28px; border-radius:8px; background:var(--fill) !important; font-size:15px !important; }
.step:hover { background:var(--fill2) !important; }
.val { min-width:58px; height:28px; border-radius:8px; text-align:center; font-variant-numeric:tabular-nums; font-weight:600 !important; }
.val:hover { background:var(--fill2); }

.sw { position:relative; width:36px; height:20px; border-radius:10px; background:var(--fill2) !important; flex:none; transition:background .15s; }
.sw::after { content:""; position:absolute; top:3px; left:3px; width:14px; height:14px; border-radius:50%; background:#fff; transition:transform .15s; box-shadow:0 1px 3px rgba(0,0,0,.4); }
.sw[aria-checked=true] { background:var(--ok) !important; } .sw[aria-checked=true]::after { transform:translateX(16px); }

.h { font-weight:600; margin:0; }
.list { display:flex; flex-direction:column; gap:2px; margin:6px -6px 0; }
.item { display:flex; gap:10px; align-items:center; padding:5px 6px !important; border-radius:9px; text-align:left; width:100%; }
.item:hover { background:var(--fill); }
.item[aria-current=true] { background:var(--fill2); }
.item .thumb { width:58px; border-radius:6px; }
.item .ttl { -webkit-line-clamp:1; }
.link { flex:1; min-width:0; height:32px; padding:0 10px; border-radius:8px; border:1px solid var(--line); background:var(--fill); }
.link::placeholder { color:var(--muted); }
.link.bad { border-color:var(--bad); }
.select { height:28px; max-width:190px; padding:0 8px; border-radius:8px; border:1px solid var(--line); background:var(--fill); cursor:pointer; }
.select option { background:#1c1c22; color:#f4f4f6; } .day .select option { background:#fff; color:#1b1b20; }
.range { flex:1; accent-color:var(--accent); height:20px; cursor:pointer; min-width:0; }

.dotbtn { position:absolute; left:14px; bottom:14px; z-index:60; pointer-events:auto; border:0; cursor:pointer; padding:5px 9px; border-radius:12px;
  font:700 10px system-ui,sans-serif; color:#fff; background:rgba(15,15,20,.7); opacity:.14; transition:opacity .2s; }
.dotbtn:hover, .dotbtn:focus-visible { opacity:1; }
@media (prefers-reduced-motion:reduce) { .ytbg, .panel, .sw, .sw::after { transition:none; } .dot.busy { animation-duration:2.4s; } }
`;

export const formatSeconds = (sec, lang) => {
  const rounded = Number(sec.toFixed(1)) || 0;
  const number = Math.abs(rounded).toFixed(1);
  return (rounded > 0 ? '+' : rounded < 0 ? '\u2212' : '') + (lang === 'pt' ? number.replace('.', ',') : number) + ' s';
};

const formatLength = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k.startsWith('aria-') || k === 'role') node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...children);
  return node;
}

export function createUi(root, { modes, qualities, qualityLabel, actions, t, lang }) {
  const seconds = (sec) => formatSeconds(sec, lang);
  let open = false;
  let hover = false;
  let idleTimer = null;
  let lastWakeAt = 0;
  let last = null;
  let listKey = '';

  const thumb = () => {
    const img = el('img', { class: 'thumb', alt: '' });
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    img.addEventListener('load', () => { img.style.visibility = ''; });
    return img;
  };
  const setThumb = (img, url) => {
    const next = url || '';
    if (img.dataset.src === next) return;
    img.dataset.src = next;
    if (next) img.src = next;
    else { img.removeAttribute('src'); img.style.visibility = 'hidden'; }
  };

  // Pilula
  const dot = el('span', { class: 'dot' });
  const pillMode = el('span');
  const pillOffset = el('span', { class: 'off' });
  const pill = el('button', { class: 'pill', 'aria-expanded': 'false', title: t('panel'), onclick: () => setOpen(!open) }, [dot, pillMode, pillOffset]);

  // Video atual
  const nowThumb = thumb();
  const nowTitle = el('div', { class: 'ttl' });
  const nowSub = el('div', { class: 'sub' });
  const now = el('div', { class: 'now' }, [nowThumb, el('div', { class: 'txt' }, [nowTitle, nowSub])]);

  // Modos
  const modeButtons = new Map(modes.map((m) => [m, el('button', { textContent: t(m), title: t(m + 'Hint'), onclick: () => actions.setMode(m) })]));
  const modeGrid = el('div', { class: 'modes', role: 'group', 'aria-label': t('kind') }, [...modeButtons.values()]);

  // Sincronia
  const status = el('div', { class: 'status', role: 'status' });
  const statusSub = el('div', { class: 'sub' });
  const sw = el('button', { class: 'sw', role: 'switch', 'aria-label': t('sync'), title: t('sync'), onclick: actions.toggleSync });
  const nudgeBy = (dir) => (e) => actions.nudge(dir * (e.shiftKey ? 1 : 0.1));
  const minus = el('button', { class: 'step', textContent: '\u2212', 'aria-label': t('later'), title: t('laterHint'), onclick: nudgeBy(-1) });
  const plus = el('button', { class: 'step', textContent: '+', 'aria-label': t('sooner'), title: t('soonerHint'), onclick: nudgeBy(1) });
  const value = el('button', { class: 'val', title: t('zero'), onclick: () => actions.nudge(0) });
  const redo = el('button', { class: 'btn', textContent: t('redo'), title: t('redoHint'), onclick: actions.resync });
  const lock = el('button', { class: 'btn', textContent: t('lock'), title: t('lockHint'), onclick: actions.lockHere });
  const fine = el('div', { class: 'row' }, [el('span', { class: 'grow', textContent: t('fine') }), minus, value, plus]);
  const syncBox = el('div', { class: 'box' }, [
    el('div', { class: 'row' }, [el('div', { class: 'grow' }, [status, statusSub]), redo, sw]), fine, lock
  ]);

  // Outros videos
  const list = el('div', { class: 'list' });
  const auto = el('button', { class: 'btn', textContent: t('auto'), onclick: () => actions.pick('') });
  const listHead = el('div', { class: 'row' }, [el('p', { class: 'h grow', textContent: t('change') }), auto]);
  const link = el('input', {
    class: 'link', type: 'text', placeholder: t('paste'), 'aria-label': t('link'), spellcheck: false,
    oninput: () => link.classList.remove('bad')
  });
  const useLink = () => {
    const m = link.value.trim().match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/|^)([\w-]{11})(?:[?&#/]|$)/);
    if (!m) { link.classList.add('bad'); link.focus(); return; }
    link.value = '';
    actions.pick(m[1]);
  };
  // Impede que os atalhos do Folia disparem enquanto se digita.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    link.addEventListener(type, (e) => {
      if (e.key === 'Escape') return;
      e.stopPropagation();
      if (type === 'keydown' && e.key === 'Enter') useLink();
    });
  }
  const picker = el('div', {}, [listHead, list, el('div', { class: 'row' }, [link, el('button', { class: 'btn', textContent: t('use'), onclick: useLink })])]);
  picker.lastChild.style.marginTop = '8px';

  // Qualidade
  const quality = el('select', { class: 'select', 'aria-label': t('setQuality'), onchange: () => actions.setQuality(quality.value) },
    qualities.map((q) => el('option', { value: q, textContent: qualityLabel(q) })));
  const qualityRow = el('div', { class: 'row' }, [el('span', { class: 'grow', textContent: t('quality') }), quality]);

  // Rodape
  const range = el('input', { class: 'range', type: 'range', min: '10', max: '100', step: '1', 'aria-label': t('strengthHint'), oninput: () => actions.setOpacity(Number(range.value) / 100) });
  const foot = el('div', { class: 'row' }, [el('span', { textContent: t('strength') }), range, el('button', { class: 'btn', textContent: t('hide'), title: t('hideHint'), onclick: () => actions.setHidden(true) })]);

  const panel = el('div', { class: 'panel', role: 'dialog', 'aria-label': t('panel') }, [now, modeGrid, syncBox, picker, qualityRow, foot]);
  const dock = el('div', { class: 'ytbg' }, [panel, pill]);
  const restore = el('button', { class: 'dotbtn', textContent: 'YT', 'aria-label': t('show'), title: t('show') + ' (Alt+B)', onclick: () => actions.setHidden(false) });
  const style = el('style', { textContent: CSS });
  dock.lang = lang;
  root.append(style, dock, restore);

  // Cliques aqui nao devem chegar ao player.
  for (const type of ['click', 'dblclick', 'pointerdown', 'mousedown', 'wheel']) {
    dock.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    restore.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }

  function setOpen(next) {
    open = next;
    dock.classList.toggle('open', open);
    pill.setAttribute('aria-expanded', String(open));
    if (open && last) render(last);
    wake(true);
  }
  function wake(force) {
    if (last && last.hidden) return;
    const nowMs = performance.now();
    if (!force && dock.classList.contains('show') && nowMs - lastWakeAt < 250) return;
    lastWakeAt = nowMs;
    clearTimeout(idleTimer);
    dock.classList.add('show');
    if (!open && !hover) idleTimer = setTimeout(() => dock.classList.remove('show'), 2800);
  }
  const onMove = () => wake(false);
  const onOutside = (e) => { if (open && !e.composedPath().includes(dock)) setOpen(false); };
  const onKey = (e) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
  };
  dock.addEventListener('mouseenter', () => { hover = true; wake(true); });
  dock.addEventListener('mouseleave', () => { hover = false; wake(true); });
  dock.addEventListener('focusin', () => wake(true));
  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('keydown', onKey, true);

  function renderList(s) {
    const key = s.candidates.map((c) => c.id + ':' + (c.thumbUrl || '')).join() + '|' + (s.video ? s.video.id : '');
    if (key === listKey) return;
    listKey = key;
    list.replaceChildren(...s.candidates.slice(0, 5).map((c) => {
      const img = thumb();
      setThumb(img, c.thumbUrl);
      const item = el('button', { class: 'item', title: c.title, onclick: () => actions.pick(c.id) }, [
        img, el('div', { class: 'txt' }, [
          el('div', { class: 'ttl', textContent: c.title }),
          el('div', { class: 'sub', textContent: c.channel + (c.duration ? ' · ' + formatLength(c.duration) : '') })
        ])
      ]);
      if (s.video && s.video.id === c.id) item.setAttribute('aria-current', 'true');
      return item;
    }));
  }

  let prevDockHidden = null;
  let prevDay = null;
  let prevAccent = '';
  let prevDot = '';
  let prevPillMode = '';
  let prevPillOff = '';

  function render(s) {
    last = s;
    if (prevDockHidden !== s.hidden) {
      prevDockHidden = s.hidden;
      dock.style.display = s.hidden ? 'none' : '';
      restore.style.display = s.hidden ? '' : 'none';
    }
    if (prevDay !== s.daylight) {
      prevDay = s.daylight;
      dock.classList.toggle('day', s.daylight);
    }
    if (prevAccent !== s.accent) {
      prevAccent = s.accent;
      dock.style.setProperty('--accent', s.accent);
    }

    const off = s.mode === 'off';
    const nextDot = 'dot ' + s.tone;
    if (prevDot !== nextDot) { prevDot = nextDot; dot.className = nextDot; }
    const nextMode = off ? t('isOff') : t(s.mode);
    if (prevPillMode !== nextMode) { prevPillMode = nextMode; pillMode.textContent = nextMode; }
    if (prevPillOff !== s.pillText) { prevPillOff = s.pillText; pillOffset.textContent = s.pillText; }
    if (!open) return;

    modeButtons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === s.mode)));
    now.hidden = off;
    syncBox.hidden = off || !s.video;
    picker.hidden = off;
    qualityRow.hidden = off;
    quality.value = s.quality;
    nowTitle.textContent = s.video ? s.video.title : s.status;
    nowSub.textContent = s.video ? s.video.channel + ' · ' + formatLength(s.video.duration) + (s.resolution ? ' · ' + s.resolution + 'p' : '') : s.detail;
    setThumb(nowThumb, s.video && s.video.thumbUrl);
    status.textContent = s.status;
    statusSub.textContent = s.detail;
    statusSub.title = s.detail;
    sw.setAttribute('aria-checked', String(s.syncOn));
    value.textContent = seconds(s.nudge);
    redo.hidden = !s.syncOn;
    fine.hidden = !s.syncOn;
    lock.hidden = s.syncOn;
    auto.hidden = !s.picked;
    renderList(s);
    range.value = String(Math.round(s.opacity * 100));
  }

  return {
    render,
    wake: () => wake(true),
    destroy() {
      clearTimeout(idleTimer);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerdown', onOutside, true);
      window.removeEventListener('keydown', onKey, true);
      style.remove();
      dock.remove();
      restore.remove();
    }
  };
}

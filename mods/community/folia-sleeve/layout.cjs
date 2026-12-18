'use strict';

// Design pixels: [width, height, extra, radius, drawer].
// - Large-cover styles (square, edge, plain, depth, flat) render the queue in-place as a
//   frosted back-sleeve tracklist overlay (drawer = 0).
// - Flat/compact styles (strip, keys, capsule) expand native window height smoothly for a
//   sliding queue drawer, flipping upward automatically when parked near the bottom edge.
const styles = {
  square: [286, 286, 84, 21, 0],
  edge: [354, 248, 0, 18, 0],
  strip: [406, 82, 0, 18, 228],
  keys: [234, 64, 84, 18, 212],
  capsule: [282, 52, 91, 26, 212],
  plain: [230, 274, 0, 20, 0],
  depth: [292, 365, 0, 21, 0],
  flat: [292, 365, 0, 21, 0],
};
const variants = {
  square: '弹性海报',
  edge: '弧形贴边黑胶',
  strip: '横向卡片',
  remote: '常驻遥控器',
  portrait: '封面竖卡',
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const limit = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);

function preferences(raw = {}) {
  return {
    variant: Object.hasOwn(variants, raw.variant) ? raw.variant : 'square',
    side: raw.side === 'left' ? 'left' : 'right',
    deck: ['plain', 'flat'].includes(raw.deck) ? raw.deck : 'depth',
    compact: raw.compact === 'capsule' ? 'capsule' : 'keys',
    etch: ['orbit', 'none'].includes(raw.etch) ? raw.etch : 'fixed',
    finish: raw.finish === 'matte' ? 'matte' : 'bleed',
    scale: limit(raw.scale, 80, 140, 100),
    azimuth: limit(raw.azimuth, -42, 42, -22),
    elevation: limit(raw.elevation, 23, 65, 37),
    speed: limit(raw.speed, 3, 15, 5),
    visible: raw.visible !== false,
    top: raw.top !== false,
    locked: !!raw.locked,
    still: !!raw.still,
    reveal: raw.reveal !== false,
  };
}

function kind(p) {
  if (p.variant === 'remote') return p.compact;
  if (p.variant === 'portrait') return p.deck;
  return p.variant;
}

function geometry(p, area) {
  const type = kind(p);
  const [width, height, extra, radius, drawer] = styles[type];
  const edge = type === 'edge';
  const left = edge && p.side === 'left';
  const w = width + (edge ? 14 : 28);
  const h = height + extra + 28;
  const scale = Math.min(p.scale / 100, area.width / w, area.height / h);
  const inset = Math.floor(10 * scale);
  const pixelWidth = Math.min(area.width, Math.ceil(w * scale));
  const pixelHeight = Math.min(area.height, Math.ceil(h * scale));
  const restHeight = extra ? Math.min(area.height, Math.ceil((height + 28) * scale)) : pixelHeight;
  return {
    type,
    edge,
    left,
    width,
    height,
    extra,
    radius,
    drawer,
    scale,
    w,
    h,
    inset,
    pixelWidth,
    pixelHeight,
    restHeight,
  };
}

// Allow elastic square posters to rest right down to the bottom edge / Dock;
// if opening downward would clip off-screen, panelBounds flips expansion upward.
function fit(area, g, x, y) {
  const endX = area.x + area.width - g.pixelWidth;
  const maxYHeight = g.type === 'square' ? g.restHeight : g.pixelHeight;
  const endY = area.y + area.height - maxYHeight;
  return {
    x: Math.round(g.edge ? (g.left ? area.x : endX) : clamp(x, area.x, endX)),
    y: Math.round(clamp(y, area.y, endY)),
    width: g.pixelWidth,
    height: maxYHeight,
  };
}

function restorePosition(display, p, saved) {
  const a = display.workArea;
  const g = geometry(p, a);
  const right = a.width - g.pixelWidth;
  const maxYHeight = g.type === 'square' ? g.restHeight : g.pixelHeight;
  const low = a.height - maxYHeight;
  const x = Number.isFinite(saved?.u) ? a.x + right * saved.u : a.x + right - 12;
  const y = Number.isFinite(saved?.v) ? a.y + low * saved.v : a.y + (g.edge ? low * 0.46 : 12);
  return { g, bounds: fit(a, g, x, y) };
}

function remember(display, b) {
  const a = display.workArea;
  return {
    display: display.id,
    u: (b.x - a.x) / Math.max(1, a.width - b.width),
    v: (b.y - a.y) / Math.max(1, a.height - b.height),
  };
}

function expandsUpward(g, envelope, area) {
  if (g.type !== 'square' || !g.extra || !area) return false;
  const openHeight = g.pixelHeight - 2 * g.inset;
  return envelope.y + g.inset + openHeight > area.y + area.height + 1;
}

function queueExpandsUpward(g, envelope, area) {
  if (!g.drawer || !area) return false;
  const openHeight = Math.max(1, g.pixelHeight - 2 * g.inset);
  const drawerPx = Math.ceil(g.drawer * g.scale);
  return envelope.y + g.inset + openHeight + drawerPx > area.y + area.height + 1;
}

// Native content bounds. Cropping unused area on close keeps the desktop clickable.
// When an elastic square card or flat queue drawer sits near the bottom edge / Dock,
// expansion flips upward while keeping the resting card anchored pixel-for-pixel.
function panelBounds(g, envelope, open, area = null, queue = false) {
  const inset = g.inset;
  const w =
    g.edge && !open ? Math.ceil((81 + 14) * g.scale) - inset : g.pixelWidth - (g.edge ? inset : 2 * inset);
  const closedH = Math.max(1, (g.extra ? g.restHeight : g.pixelHeight) - 2 * inset);
  const openH = Math.max(1, g.pixelHeight - 2 * inset);
  const drawerPx = queue && g.drawer ? Math.ceil(g.drawer * g.scale) : 0;
  let h = (g.extra && !open && !drawerPx ? closedH : openH) + drawerPx;
  if (area) h = Math.min(area.height, h);
  const up = expandsUpward(g, envelope, area);
  const qUp = drawerPx > 0 && queueExpandsUpward(g, envelope, area);
  const deltaH = openH - closedH;
  let y = envelope.y + inset;
  if (open && up) {
    y = area ? Math.max(area.y, y - deltaH) : y - deltaH;
  }
  if (qUp) {
    y = area ? Math.max(area.y, y - drawerPx) : y - drawerPx;
  }
  return {
    x: envelope.x + (g.edge ? (g.left ? 0 : g.pixelWidth - w) : inset),
    y: Math.round(y),
    width: Math.max(1, w),
    height: Math.max(1, h),
  };
}

module.exports = {
  variants,
  preferences,
  geometry,
  kind,
  fit,
  restorePosition,
  remember,
  expandsUpward,
  queueExpandsUpward,
  panelBounds,
};

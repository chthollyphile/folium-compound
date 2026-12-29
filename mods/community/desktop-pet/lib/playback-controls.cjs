'use strict';

// 桌面宠物 · 悬浮播放控制条：常量、配置归一化与纯布局计算。
// 布局只做坐标计算，不依赖 Electron，方便单元测试与真机共用同一套规则。
// 0.9.3 升级为迷你播放器：歌名 / 歌手 / 氛围标签 / 收藏 / 进度跳转 + 原有四个播放按钮。
// 0.9.4 新增迷你播放器外观样式：暗色玻璃 / 轻透玻璃 / 透明。

const WIDTH = 360;
const HEIGHT = 90;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 90;
const MAX_WIDTH = 720;
const MAX_HEIGHT = 260;
const BEAT_BASE_HEIGHT = 5;
const BEAT_BOTTOM_INSET = 88;
const MAX_BEAT_HEIGHT = MAX_HEIGHT - BEAT_BOTTOM_INSET;
const BAR_MIN_COUNT = 64;
const BAR_MAX_COUNT = 192;
const BAR_TARGET_PITCH = (WIDTH - 38) / 96; // 默认 360 宽时底部频带 322px，恰好 96 根
const RESIZE_EDGES = Object.freeze(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);
const GAP = 4;
const EDGE_PAD = 4;
const PANEL_GAP = 4;
const PANEL_MAX_HEIGHT = 280;

const MODES = Object.freeze(['auto', 'hover', 'always']);
const POSITIONS = Object.freeze(['auto', 'left', 'right', 'bottom']);
const STYLES = Object.freeze(['glass', 'light', 'transparent']);
const SPECTRUMS = Object.freeze(['bars', 'mirror', 'wave']);
const PALETTES = Object.freeze(['auto', 'amber', 'mint', 'sky', 'rose', 'violet']);
const MODE_DEFAULT = 'auto';
const POSITION_DEFAULT = 'auto';
const STYLE_DEFAULT = 'glass';
const SPECTRUM_DEFAULT = 'bars';
const PALETTE_DEFAULT = 'auto';

function normalizeMode(value) {
  return MODES.includes(value) ? value : MODE_DEFAULT;
}

// 迷你播放器上的「常显」是一个二态开关：开 = 始终显示，关 = 自动隐藏。
// 关掉时统一回到 auto，避免残留 hover / always 状态导致行为不明确。
function modeForAlwaysVisible(enabled) {
  return enabled === true ? 'always' : 'auto';
}

function isAlwaysVisibleMode(mode) {
  return normalizeMode(mode) === 'always';
}

// 迷你播放器是否应显示。常显模式只决定不按悬浮/播放状态自动淡出，仍然跟随桌宠可见性：
// 用户隐藏桌宠时一起隐藏；Folia 关闭到托盘时桌宠仍可见，所以常显迷你播放器继续保留。
function isControlsAvailable({ enabled, fullscreen, petVisible, locked } = {}) {
  if (!enabled || fullscreen) return false;
  return Boolean(petVisible && !locked);
}

function normalizePosition(value) {
  return POSITIONS.includes(value) ? value : POSITION_DEFAULT;
}

function normalizeStyle(value) {
  return STYLES.includes(value) ? value : STYLE_DEFAULT;
}

function normalizeSpectrum(value) {
  return SPECTRUMS.includes(value) ? value : SPECTRUM_DEFAULT;
}

function normalizePalette(value) {
  return PALETTES.includes(value) ? value : PALETTE_DEFAULT;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeResizeEdge(value) {
  const edge = String(value || '').trim().toLowerCase();
  return RESIZE_EDGES.includes(edge) ? edge : '';
}

function clampPlaybackSize(width, height, area) {
  const areaWidth = area && Number.isFinite(Number(area.width)) ? Number(area.width) : MAX_WIDTH + EDGE_PAD * 2;
  const areaHeight = area && Number.isFinite(Number(area.height)) ? Number(area.height) : MAX_HEIGHT + EDGE_PAD * 2;
  const maxWidth = Math.max(1, Math.min(MAX_WIDTH, Math.floor(areaWidth - EDGE_PAD * 2)));
  const maxHeight = Math.max(1, Math.min(MAX_HEIGHT, Math.floor(areaHeight - EDGE_PAD * 2)));
  const minWidth = Math.min(MIN_WIDTH, maxWidth);
  const minHeight = Math.min(MIN_HEIGHT, maxHeight);
  return {
    width: Math.round(clamp(Number(width) || WIDTH, minWidth, maxWidth)),
    height: Math.round(clamp(Number(height) || HEIGHT, minHeight, maxHeight)),
  };
}

function normalizeCustomSize(value, area) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const width = Number(value.width);
  const height = Number(value.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  return clampPlaybackSize(width, height, area);
}

// 迷你播放器拉高时，顶部 90px 控制区保持不动，新增高度全部给底部节拍带。
function beatBandHeightForWindowHeight(height) {
  const number = Number(height);
  if (!Number.isFinite(number)) return BEAT_BASE_HEIGHT;
  return Math.round(clamp(number - BEAT_BOTTOM_INSET, BEAT_BASE_HEIGHT, MAX_BEAT_HEIGHT) * 100) / 100;
}

// 拉宽时保持密排：按频带宽度换算细柱数量，默认 360 宽仍约 96 根。
function beatBarCountForWidth(width) {
  const number = Number(width);
  if (!Number.isFinite(number) || number <= 0) return 96;
  return Math.round(clamp(Math.round(number / BAR_TARGET_PITCH), BAR_MIN_COUNT, BAR_MAX_COUNT));
}

// 按拖拽的边 / 角调整窗口，固定对侧边不动，再把结果夹取到屏幕工作区内。
function resizePlaybackBounds(start, edge, dx, dy, area) {
  const rect = start && typeof start === 'object' ? start : {};
  const startRect = {
    x: Math.round(Number(rect.x) || 0),
    y: Math.round(Number(rect.y) || 0),
    width: Math.max(1, Math.round(Number(rect.width) || WIDTH)),
    height: Math.max(1, Math.round(Number(rect.height) || HEIGHT)),
  };
  const safeEdge = normalizeResizeEdge(edge) || 'se';
  const areaRect =
    area && typeof area === 'object'
      ? {
          x: Math.round(Number(area.x) || 0),
          y: Math.round(Number(area.y) || 0),
          width: Math.max(1, Math.round(Number(area.width) || 1280)),
          height: Math.max(1, Math.round(Number(area.height) || 720)),
        }
      : { x: 0, y: 0, width: 1280, height: 720 };
  const minX = areaRect.x + EDGE_PAD;
  const maxRight = areaRect.x + areaRect.width - EDGE_PAD;
  const minY = areaRect.y + EDGE_PAD;
  const maxBottom = areaRect.y + areaRect.height - EDGE_PAD;
  const hasE = safeEdge.includes('e');
  const hasW = safeEdge.includes('w');
  const hasS = safeEdge.includes('s');
  const hasN = safeEdge.includes('n');
  const moveX = Number(dx) || 0;
  const moveY = Number(dy) || 0;

  let requestedWidth = startRect.width;
  let requestedHeight = startRect.height;
  if (hasE) {
    requestedWidth = startRect.width + moveX;
    requestedWidth = Math.min(requestedWidth, maxRight - startRect.x);
  } else if (hasW) {
    requestedWidth = startRect.width - moveX;
    requestedWidth = Math.min(requestedWidth, startRect.x + startRect.width - minX);
  }
  if (hasS) {
    requestedHeight = startRect.height + moveY;
    requestedHeight = Math.min(requestedHeight, maxBottom - startRect.y);
  } else if (hasN) {
    requestedHeight = startRect.height - moveY;
    requestedHeight = Math.min(requestedHeight, startRect.y + startRect.height - minY);
  }

  const size = clampPlaybackSize(requestedWidth, requestedHeight, areaRect);
  let x = startRect.x;
  let y = startRect.y;
  if (hasW) x = startRect.x + startRect.width - size.width;
  if (hasN) y = startRect.y + startRect.height - size.height;
  x = Math.round(clamp(x, minX, Math.max(minX, maxRight - size.width)));
  y = Math.round(clamp(y, minY, Math.max(minY, maxBottom - size.height)));
  return { x, y, width: size.width, height: size.height };
}

function rectsOverlap(a, b, padding = 0) {
  if (!a || !b) return false;
  return (
    a.x < b.x + b.width + padding &&
    a.x + a.width + padding > b.x &&
    a.y < b.y + b.height + padding &&
    a.y + a.height + padding > b.y
  );
}

function overlapArea(a, b) {
  if (!a || !b) return 0;
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

// 底部横向铺满规则：有可见歌词浮窗时，以桌宠窗口与歌词浮窗的联合外接矩形为准，
// 播放器左边界对齐桌宠最左侧、右边界对齐歌词最右侧（歌词在左时则反之）；无歌词时仍保持 360 宽并以桌宠居中。
function combinedHorizontalSpan(petBounds, bubbleBounds, baseWidth) {
  if (!bubbleBounds) {
    const center = petBounds.x + petBounds.width / 2;
    return { left: center - baseWidth / 2, right: center + baseWidth / 2, width: baseWidth };
  }
  const left = Math.min(petBounds.x, bubbleBounds.x);
  const right = Math.max(petBounds.x + petBounds.width, bubbleBounds.x + bubbleBounds.width);
  return { left, right, width: right - left };
}

// 计算控制条位置。preference: auto / left / right / bottom。
// auto：桌宠下方放得下就放正下方（有歌词时横向铺满「桌宠最左 ~ 歌词最右」的联合区域，无歌词时 360 宽居中）；贴屏幕底边时优先换到空间更充足的一侧（与桌宠下半身齐平），
//       两侧都放不下再贴屏幕底部，允许轻叠桌宠脚边透明区域，但不会遮住脸。
function positionPlaybackControls(options = {}) {
  const petBounds = options.petBounds || { x: 0, y: 0, width: 140, height: 140 };
  const area = options.area || { x: 0, y: 0, width: 1280, height: 720 };
  const bubbleBounds = options.bubbleBounds || null;
  const lockWidth = options.lockWidth === true;
  const maxAreaWidth = Math.max(1, Math.floor(Number(area.width) - EDGE_PAD * 2));
  const baseWidth = Math.min(Number(options.width) || WIDTH, maxAreaWidth);
  const height = Number(options.height) || HEIGHT;
  const gap = Number.isFinite(Number(options.gap)) ? Number(options.gap) : GAP;
  const preference = normalizePosition(options.preference);

  const minX = area.x + EDGE_PAD;
  const minY = area.y + EDGE_PAD;
  const maxY = area.y + area.height - EDGE_PAD - height;
  const maxBottomWidth = Math.max(1, area.width - EDGE_PAD * 2);
  const span = combinedHorizontalSpan(petBounds, bubbleBounds, baseWidth);
  // 自定义尺寸模式：用户手动拉过窗口后锁定宽高，歌词不再改写宽度；
  // 但底边定位仍遵循「联合区域外缘对齐」，不再以桌宠为中心：
  // 歌词在右时左缘对齐桌宠最左（联合区最左），歌词在左时右缘对齐桌宠最右（联合区最右）。
  const bottomWidth = lockWidth
    ? Math.min(baseWidth, maxBottomWidth)
    : bubbleBounds
      ? Math.min(Math.max(1, Math.round(span.width)), maxBottomWidth)
      : baseWidth;
  const petCenterX = petBounds.x + petBounds.width / 2;
  const bubbleCenterX = bubbleBounds ? bubbleBounds.x + bubbleBounds.width / 2 : petCenterX;
  const bubbleOnLeft = Boolean(bubbleBounds && bubbleCenterX < petCenterX);
  const bottomX = Math.round(
    lockWidth
      ? bubbleBounds
        ? bubbleOnLeft
          ? span.right - bottomWidth
          : span.left
        : petCenterX - bottomWidth / 2
      : span.left,
  );
  const sideMaxX = area.x + area.width - EDGE_PAD - baseWidth;
  const bottomMaxX = area.x + area.width - EDGE_PAD - bottomWidth;

  const leftX = petBounds.x - gap - baseWidth;
  const rightX = petBounds.x + petBounds.width + gap;
  const sideY = Math.round(petBounds.y + petBounds.height * 0.78 - height / 2);
  const bottomY = petBounds.y + petBounds.height + gap;

  const fitsLeft = leftX >= minX;
  const fitsRight = rightX <= sideMaxX;
  const fitsBottom = bottomY <= maxY;

  let choice = preference;
  if (choice === 'auto') {
    if (fitsBottom) {
      choice = 'bottom';
    } else if (fitsLeft || fitsRight) {
      if (fitsLeft && fitsRight) {
        // 两侧都放得下时放在离屏幕中心更远的一侧，尽量不挡桌面内容。
        const petCenter = petBounds.x + petBounds.width / 2;
        choice = petCenter > area.x + area.width / 2 ? 'left' : 'right';
      } else {
        choice = fitsLeft ? 'left' : 'right';
      }
    } else {
      choice = 'bottom';
    }
  }

  let side = choice;
  let width = baseWidth;
  let x = bottomX;
  let y = bottomY;
  if (choice === 'left') {
    x = leftX;
    y = sideY;
  } else if (choice === 'right') {
    x = rightX;
    y = sideY;
  } else {
    width = bottomWidth;
  }

  x = Math.round(clamp(x, minX, Math.max(minX, choice === 'bottom' ? bottomMaxX : sideMaxX)));
  y = Math.round(clamp(y, minY, Math.max(minY, maxY)));

  // 避开正在显示的歌词浮窗：优先挪到气泡下方，其次换到对面一侧，最后挪到上方；
  // 极端情况下（例如超大字号 + 贴边）都放不下时，选择与歌词重叠面积最小的候选，避免直接压住文字。
  if (bubbleBounds && rectsOverlap({ x, y, width, height }, bubbleBounds, 2)) {
    const candidates = [
      { x, y: bubbleBounds.y + bubbleBounds.height + gap, side: 'bottom', width },
      {
        x: side === 'left' ? rightX : leftX,
        y: sideY,
        side: side === 'left' ? 'right' : 'left',
        width: baseWidth,
      },
      { x, y: bubbleBounds.y - gap - height, side: 'top', width },
    ];
    let bestCandidate = null;
    let bestOverlap = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const candidateWidth = candidate.width;
      const candidateMinX = area.x + EDGE_PAD;
      const candidateMaxX = area.x + area.width - EDGE_PAD - candidateWidth;
      const cx = Math.round(clamp(candidate.x, candidateMinX, Math.max(candidateMinX, candidateMaxX)));
      const cy = Math.round(clamp(candidate.y, minY, Math.max(minY, maxY)));
      const candidateRect = { x: cx, y: cy, width: candidateWidth, height };
      if (!rectsOverlap(candidateRect, bubbleBounds, 2)) {
        x = cx;
        y = cy;
        width = candidateWidth;
        side = candidate.side;
        bestCandidate = null;
        break;
      }
      const overlap = overlapArea(candidateRect, bubbleBounds);
      if (overlap < bestOverlap) {
        bestOverlap = overlap;
        bestCandidate = { ...candidate, x: cx, y: cy, width: candidateWidth };
      }
    }
    if (bestCandidate) {
      x = bestCandidate.x;
      y = bestCandidate.y;
      width = bestCandidate.width;
      side = bestCandidate.side;
    }
  }

  return { x, y, width, height, side };
}

// 歌单面板打开时临时扩展迷你播放器透明窗口：
// 保持控制条本体仍在原来的屏幕坐标，面板优先向空间更大的一侧（上/下）展开，并限制在显示器工作区内。
function expandPlaybackControlsLayout(base, options = {}) {
  const pill = base && typeof base === 'object' ? base : { x: 0, y: 0, width: WIDTH, height: HEIGHT };
  const pillWidth = Number(pill.width) || WIDTH;
  const pillHeight = Number(pill.height) || HEIGHT;
  const area = options.area || { x: 0, y: 0, width: 1280, height: 720 };
  const desired = clamp(Number(options.panelHeight) || PANEL_MAX_HEIGHT, 96, PANEL_MAX_HEIGHT);
  const minY = area.y + EDGE_PAD;
  const bottomLimit = area.y + area.height - EDGE_PAD;
  const spaceAbove = Math.max(0, pill.y - minY);
  const spaceBelow = Math.max(0, bottomLimit - (pill.y + pillHeight));
  const placement = spaceAbove >= spaceBelow ? 'up' : 'down';
  const available = placement === 'up' ? spaceAbove : spaceBelow;
  const panelHeight = Math.round(Math.min(desired, Math.max(96, available - PANEL_GAP)));
  const totalHeight = Math.round(pillHeight + PANEL_GAP + panelHeight);
  const idealY = placement === 'up' ? pill.y - PANEL_GAP - panelHeight : pill.y;
  const maxY = Math.max(minY, bottomLimit - totalHeight);
  const y = Math.round(clamp(idealY, minY, maxY));
  return {
    x: Math.round(Number(pill.x) || 0),
    y,
    width: pillWidth,
    height: totalHeight,
    panelHeight,
    placement,
  };
}

module.exports = {
  WIDTH,
  HEIGHT,
  MIN_WIDTH,
  MIN_HEIGHT,
  MAX_WIDTH,
  MAX_HEIGHT,
  GAP,
  EDGE_PAD,
  PANEL_GAP,
  PANEL_MAX_HEIGHT,
  MODE_DEFAULT,
  POSITION_DEFAULT,
  STYLE_DEFAULT,
  SPECTRUM_DEFAULT,
  PALETTE_DEFAULT,
  SPECTRUMS,
  PALETTES,
  normalizeMode,
  modeForAlwaysVisible,
  isAlwaysVisibleMode,
  isControlsAvailable,
  normalizePosition,
  normalizeStyle,
  normalizeSpectrum,
  normalizePalette,
  normalizeResizeEdge,
  normalizeCustomSize,
  beatBandHeightForWindowHeight,
  beatBarCountForWidth,
  resizePlaybackBounds,
  rectsOverlap,
  positionPlaybackControls,
  expandPlaybackControlsLayout,
};
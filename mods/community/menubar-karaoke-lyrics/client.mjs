// client entry for menubar-karaoke-lyrics

const COLOR_PRESETS = [
  { id: 'emerald', label: '翡翠绿', color: '#10c96f' },
  { id: 'netease', label: '绯红', color: '#f04848' },
  { id: 'sky', label: '天青蓝', color: '#2ea8ff' },
  { id: 'amber', label: '琥珀金', color: '#f59e0b' },
  { id: 'violet', label: '星尘紫', color: '#a855f7' },
  { id: 'rose', label: '珊瑚粉', color: '#f45d8b' },
];

const SETTINGS_SCHEMA = [
  {
    key: 'enabled',
    type: 'boolean',
    label: { 'zh-CN': '启用菜单栏歌词', en: 'Enable menu bar lyrics' },
    defaultValue: true,
  },
  {
    key: 'displayMode',
    type: 'select',
    label: { 'zh-CN': '显示模式', en: 'Display mode' },
    defaultValue: 'single',
    options: [
      { value: 'single', label: { 'zh-CN': '单行歌词（经典清晰）', en: 'Single line' } },
      { value: 'dual', label: { 'zh-CN': '双行歌词（主歌词 + 副行）', en: 'Dual line' } },
    ],
  },
  {
    key: 'subLineSource',
    type: 'select',
    label: { 'zh-CN': '双行副行内容', en: 'Secondary line content' },
    defaultValue: 'translation-or-next',
    options: [
      { value: 'translation-or-next', label: { 'zh-CN': '翻译优先，无翻译显示下一句', en: 'Translation or next line' } },
      { value: 'translation', label: { 'zh-CN': '仅显示歌词翻译', en: 'Translation only' } },
      { value: 'romanization', label: { 'zh-CN': '仅显示音译 / 罗马音', en: 'Romanization only' } },
      { value: 'next-line', label: { 'zh-CN': '始终显示下一句歌词', en: 'Next line' } },
    ],
  },
  {
    key: 'appearance',
    type: 'select',
    label: { 'zh-CN': '菜单栏明暗适配', en: 'Menu bar appearance' },
    defaultValue: 'auto',
    options: [
      { value: 'auto', label: { 'zh-CN': '自动跟随系统外观', en: 'Auto' } },
      { value: 'light', label: { 'zh-CN': '浅色菜单栏（深色未唱文字）', en: 'Light menu bar' } },
      { value: 'dark', label: { 'zh-CN': '深色菜单栏（浅色未唱文字）', en: 'Dark menu bar' } },
    ],
  },
  {
    key: 'accentMode',
    type: 'select',
    label: { 'zh-CN': '高亮色来源', en: 'Highlight color source' },
    defaultValue: 'custom',
    options: [
      { value: 'custom', label: { 'zh-CN': '自定义颜色', en: 'Custom color' } },
      { value: 'theme', label: { 'zh-CN': '自动跟随当前歌曲主题色', en: 'Follow song theme' } },
    ],
  },
  {
    key: 'accentColor',
    type: 'color',
    label: { 'zh-CN': '自定义高亮颜色', en: 'Highlight color' },
    defaultValue: '#10c96f',
  },
  {
    key: 'unplayedLightColor',
    type: 'color',
    label: { 'zh-CN': '浅色菜单栏未唱文字色', en: 'Light unplayed text color' },
    defaultValue: '#1d1d1f',
  },
  {
    key: 'unplayedDarkColor',
    type: 'color',
    label: { 'zh-CN': '深色菜单栏未唱文字色', en: 'Dark unplayed text color' },
    defaultValue: '#f2f2f7',
  },
  {
    key: 'textOutline',
    type: 'boolean',
    label: { 'zh-CN': '文字微描边与高对比度阴影', en: 'Text outline & contrast halo' },
    defaultValue: true,
  },
  {
    key: 'fontSize',
    type: 'number',
    label: { 'zh-CN': '单行字号 (pt)', en: 'Font size (pt)' },
    min: 10,
    max: 16,
    step: 0.5,
    defaultValue: 13.5,
  },
  {
    key: 'fontWeight',
    type: 'select',
    label: { 'zh-CN': '字体粗细', en: 'Font weight' },
    defaultValue: 'medium',
    options: [
      { value: 'regular', label: { 'zh-CN': '常规', en: 'Regular' } },
      { value: 'medium', label: { 'zh-CN': '中等（推荐）', en: 'Medium' } },
      { value: 'semibold', label: { 'zh-CN': '半粗', en: 'Semibold' } },
    ],
  },
  {
    key: 'maxWidth',
    type: 'number',
    label: { 'zh-CN': '最大显示宽度 (pt)', en: 'Max width (pt)' },
    min: 100,
    max: 480,
    step: 10,
    defaultValue: 240,
  },
  {
    key: 'fixedWidth',
    type: 'boolean',
    label: { 'zh-CN': '固定占位宽度（防止旁边图标左右跳动）', en: 'Fixed width' },
    defaultValue: false,
  },
  {
    key: 'iconMode',
    type: 'select',
    label: { 'zh-CN': '菜单栏图标样式', en: 'Icon style' },
    defaultValue: 'auto',
    options: [
      { value: 'auto', label: { 'zh-CN': '自动（播歌词时简洁紧贴 Folia 图标）', en: 'Auto' } },
      { value: 'right-note', label: { 'zh-CN': '右侧显示音符图标', en: 'Right note icon' } },
      { value: 'left-note', label: { 'zh-CN': '左侧显示音符图标', en: 'Left note icon' } },
      { value: 'none', label: { 'zh-CN': '播放时不显示图标', en: 'None while playing' } },
    ],
  },
  {
    key: 'karaokeMode',
    type: 'select',
    label: { 'zh-CN': '逐字卡拉OK模式', en: 'Karaoke highlight mode' },
    defaultValue: 'word',
    options: [
      { value: 'word', label: { 'zh-CN': '逐字精准高亮（无逐字时按行平滑）', en: 'Word-by-word' } },
      { value: 'smooth-line', label: { 'zh-CN': '按整行时间平滑推进', en: 'Smooth line sweep' } },
      { value: 'solid', label: { 'zh-CN': '整句高亮（不扫过）', en: 'Solid highlight' } },
    ],
  },
  {
    key: 'showSongWhenIdle',
    type: 'boolean',
    label: { 'zh-CN': '前奏 / 长间奏 / 纯音乐时显示歌名与歌手', en: 'Show song title during instrumental gaps' },
    defaultValue: true,
  },
  {
    key: 'whenPaused',
    type: 'select',
    label: { 'zh-CN': '暂停播放时', en: 'When paused' },
    defaultValue: 'dim',
    options: [
      { value: 'dim', label: { 'zh-CN': '保留当前句并柔和淡化', en: 'Dim current line' } },
      { value: 'keep', label: { 'zh-CN': '保持当前歌词原样', en: 'Keep as-is' } },
      { value: 'icon', label: { 'zh-CN': '收起为极简音符图标', en: 'Collapse to icon' } },
    ],
  },
  {
    key: 'leftClickAction',
    type: 'select',
    label: { 'zh-CN': '左键点击菜单栏歌词', en: 'Left-click action' },
    defaultValue: 'menu',
    options: [
      { value: 'menu', label: { 'zh-CN': '弹出快捷控制菜单', en: 'Open control menu' } },
      { value: 'toggle', label: { 'zh-CN': '播放 / 暂停', en: 'Play / Pause' } },
      { value: 'focus', label: { 'zh-CN': '显示并聚焦 Folia 主窗口', en: 'Show Folia window' } },
    ],
  },
  {
    key: 'offsetMs',
    type: 'number',
    label: { 'zh-CN': '歌词时间偏移微调 (ms)', en: 'Lyric timing offset (ms)' },
    min: -5000,
    max: 5000,
    step: 50,
    defaultValue: 0,
  },
  {
    key: 'fps',
    type: 'number',
    label: { 'zh-CN': '动画刷新上限 (FPS)', en: 'Max render FPS' },
    min: 10,
    max: 30,
    step: 2,
    defaultValue: 20,
  },
];

function supportsRpcEvents(folium) {
  const ver = folium && folium.host && folium.host.folium;
  if (!ver) return false;
  return ver.major >= 2 || ver.minor >= 7;
}

function serializeSong(song) {
  if (!song || typeof song !== 'object') return null;
  return {
    id: song.id != null ? String(song.id) : null,
    source: typeof song.source === 'string' ? song.source : null,
    title: typeof song.title === 'string' ? song.title : '',
    artist: typeof song.artist === 'string' ? song.artist : '',
    album: typeof song.album === 'string' ? song.album : '',
  };
}

function serializeLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  return lines.map((line) => {
    const words = Array.isArray(line.words)
      ? line.words.map((w) => {
          const item = {
            text: w.text,
            startTime: w.startTime,
            endTime: w.endTime,
          };
          if (Array.isArray(w.syllables) && w.syllables.length > 0) {
            item.syllables = w.syllables.map((s) => ({
              text: s.text,
              startTime: s.startTime,
              endTime: s.endTime,
              endsWithSpace: Boolean(s.endsWithSpace),
            }));
          }
          return item;
        })
      : [];
    const alt = Array.isArray(line.alternateTexts)
      ? line.alternateTexts
          .filter((a) => a && (a.role === 'translation' || a.role === 'romanization'))
          .map((a) => ({ role: a.role, text: a.text }))
      : undefined;
    return {
      startTime: line.startTime,
      endTime: line.endTime,
      renderHints: {
        renderEndTime:
          line.renderHints && Number.isFinite(line.renderHints.renderEndTime)
            ? line.renderHints.renderEndTime
            : line.endTime,
      },
      fullText: line.fullText,
      translation: line.translation,
      romanization: line.romanization,
      alternateTexts: alt,
      words,
    };
  });
}

function readThemeAccent(folium) {
  try {
    if (folium.theme && typeof folium.theme.getCurrent === 'function') {
      const t = folium.theme.getCurrent();
      if (t && typeof t.accentColor === 'string') return t.accentColor;
    }
  } catch (_) {}
  return null;
}

const PANEL_STYLES = `
  .ml-root {
    font-family: var(--folium-font, -apple-system, "PingFang SC", sans-serif);
    color: var(--folium-primary, #f3f4f6);
    display: flex;
    flex-direction: column;
    gap: 12px;
    font-size: 13px;
    line-height: 1.5;
  }
  .ml-card {
    background: rgba(127, 127, 127, 0.11);
    border: 1px solid rgba(127, 127, 127, 0.18);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .ml-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .ml-card-title {
    font-weight: 600;
    font-size: 13px;
  }
  .ml-preview-bar {
    height: 32px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding: 0 12px;
    gap: 8px;
    overflow: hidden;
    position: relative;
    transition: background 0.2s ease;
    border: 1px solid rgba(127, 127, 127, 0.22);
  }
  .ml-preview-bar.is-light {
    background: linear-gradient(90deg, #dbeafe 0%, #eff6ff 38%, #7b8089 48%, #e2e8f0 56%, #f8fafc 100%);
  }
  .ml-preview-bar.is-dark {
    background: linear-gradient(90deg, #111827 0%, #1e293b 45%, #334155 62%, #0f172a 100%);
  }
  .ml-preview-folia-icon {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    opacity: 0.9;
  }
  .ml-preview-canvas {
    display: block;
    height: 22px;
  }
  .ml-pill-group {
    display: inline-flex;
    gap: 4px;
    background: rgba(127, 127, 127, 0.14);
    border-radius: 7px;
    padding: 2px;
  }
  .ml-pill-btn {
    appearance: none;
    border: 0;
    background: transparent;
    color: inherit;
    opacity: 0.72;
    font-size: 11px;
    padding: 3px 8px;
    border-radius: 5px;
    cursor: pointer;
  }
  .ml-pill-btn.is-active {
    background: rgba(127, 127, 127, 0.28);
    opacity: 1;
    font-weight: 600;
  }
  .ml-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 28px;
  }
  .ml-row-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .ml-row-sub {
    font-size: 11px;
    opacity: 0.68;
  }
  .ml-select {
    background: rgba(127, 127, 127, 0.16);
    border: 1px solid rgba(127, 127, 127, 0.28);
    color: inherit;
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 12px;
    max-width: 230px;
  }
  .ml-slider-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .ml-slider-val {
    font-variant-numeric: tabular-nums;
    font-size: 12px;
    min-width: 48px;
    text-align: right;
    opacity: 0.88;
  }
  .ml-swatches {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .ml-swatch {
    width: 20px;
    height: 20px;
    border-radius: 999px;
    border: 2px solid transparent;
    cursor: pointer;
    padding: 0;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.22);
  }
  .ml-swatch.is-active {
    border-color: #fff;
    box-shadow: 0 0 0 1.5px var(--folium-accent, #10c96f);
  }
  .ml-color-input {
    width: 26px;
    height: 22px;
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
  }
  .ml-btn {
    appearance: none;
    border: 1px solid rgba(127, 127, 127, 0.26);
    background: rgba(127, 127, 127, 0.14);
    color: inherit;
    border-radius: 7px;
    padding: 4px 10px;
    font-size: 12px;
    cursor: pointer;
  }
  .ml-btn:hover {
    background: rgba(127, 127, 127, 0.24);
  }
  .ml-offset-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .ml-hint {
    font-size: 11px;
    opacity: 0.72;
    line-height: 1.55;
  }
  .ml-warn {
    font-size: 12px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.3);
    color: #fbbf24;
  }
`;

function hexToRgb(hex) {
  const clean = String(hex || '#10c96f').replace('#', '');
  if (clean.length !== 6) return { r: 16, g: 201, b: 111 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function drawPreviewCanvas(canvas, vals, { previewDark, themeAccent, phase }) {
  const scale = 2;
  const h = 22;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDual = vals.displayMode === 'dual';
  const fontSize = isDual
    ? Math.min(11, Math.max(9.5, (Number(vals.fontSize) || 13.5) - 2.6))
    : Math.min(16, Math.max(10, Number(vals.fontSize) || 13.5));
  const weight =
    vals.fontWeight === 'regular' ? '400' : vals.fontWeight === 'semibold' ? '600' : '500';
  const family = '-apple-system, "PingFang SC", "SF Pro Text", sans-serif';
  const mainFont = `${weight} ${fontSize}px ${family}`;
  const subFont = `400 ${Math.max(8, Math.min(9.2, fontSize - 2.0))}px ${family}`;

  const sampleMain = '远方的烟囱冒着烟';
  const sampleSub = 'Smoke rises from distant chimneys';

  const isDark =
    vals.appearance === 'dark' || (vals.appearance === 'auto' && previewDark);
  const unplayed = isDark
    ? vals.unplayedDarkColor || '#f2f2f7'
    : vals.unplayedLightColor || '#1d1d1f';
  const accent =
    vals.accentMode === 'theme' && themeAccent
      ? themeAccent
      : vals.accentColor || '#10c96f';

  ctx.font = mainFont;
  const m = ctx.measureText(sampleMain);
  const textW = m.width;
  const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 10;
  const descent = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 3;

  const showRight = vals.iconMode === 'right-note';
  const showLeft = vals.iconMode === 'left-note';
  const iconSlot = showRight || showLeft ? 21 : 0;
  const maxW = Math.min(260, Math.max(100, Number(vals.maxWidth) || 240));
  const viewportW = vals.fixedWidth
    ? Math.max(60, maxW - 12 - iconSlot)
    : Math.max(40, Math.min(maxW - 12 - iconSlot, Math.ceil(textW) + (isDual ? 28 : 0)));
  const logicalW = Math.ceil(viewportW + 12 + iconSlot);

  canvas.width = logicalW * scale;
  canvas.height = h * scale;
  canvas.style.width = `${logicalW}px`;
  canvas.style.height = `${h}px`;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, logicalW, h);

  const textBoxX = 6 + (showLeft ? iconSlot : 0);
  const drawX =
    vals.fixedWidth && textW < viewportW ? textBoxX + (viewportW - textW) / 2 : textBoxX;
  const centerY = isDual ? 6.1 : h / 2;
  const baselineY = centerY + (ascent - descent) / 2;

  ctx.font = mainFont;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  if (vals.textOutline) {
    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.42)';
    ctx.shadowBlur = 1.6;
    ctx.shadowOffsetY = 0.4;
    ctx.fillStyle = unplayed;
    ctx.fillText(sampleMain, drawX, baselineY);
    ctx.restore();
  } else {
    ctx.fillStyle = unplayed;
    ctx.fillText(sampleMain, drawX, baselineY);
  }

  const ratio = vals.karaokeMode === 'solid' ? 1 : phase;
  const revealW = textW * ratio;
  if (revealW > 0.5) {
    const maskW = Math.min(viewportW, drawX - textBoxX + revealW);
    ctx.save();
    ctx.beginPath();
    ctx.rect(textBoxX, 0, maskW, isDual ? 12.8 : h);
    ctx.clip();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fillRect(textBoxX, 0, maskW, isDual ? 12.8 : h);
    ctx.globalCompositeOperation = 'source-over';

    if (vals.textOutline) {
      const { r, g, b } = hexToRgb(accent);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = isDark
        ? 'rgba(0,0,0,0.55)'
        : `rgba(${Math.round(r * 0.35)},${Math.round(g * 0.35)},${Math.round(b * 0.35)},0.52)`;
      ctx.strokeText(sampleMain, drawX, baselineY);
    }
    ctx.fillStyle = accent;
    ctx.fillText(sampleMain, drawX, baselineY);
    ctx.restore();
  }

  if (isDual) {
    ctx.save();
    ctx.font = subFont;
    ctx.fillStyle = isDark ? 'rgba(242,242,247,0.72)' : 'rgba(29,29,31,0.68)';
    ctx.textBaseline = 'middle';
    ctx.beginPath();
    ctx.rect(textBoxX, 12.2, viewportW, 9.8);
    ctx.clip();
    ctx.fillText(sampleSub, textBoxX, 17.2);
    ctx.restore();
  }

  if (showLeft || showRight) {
    const cx = showLeft ? 6 + iconSlot / 2 - 1 : logicalW - 6 - iconSlot / 2 + 1;
    const cy = h / 2;
    const r = 7.4;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? 'rgba(242,242,247,0.92)' : 'rgba(29,29,31,0.88)';
    ctx.fill();
    ctx.clip();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.save();
    ctx.translate(cx - 1.1, cy + 2.3);
    ctx.rotate(-0.32);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.5, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 0.8, cy + 2.0);
    ctx.lineTo(cx + 0.8, cy - 4.0);
    ctx.bezierCurveTo(cx + 3.9, cy - 3.3, cx + 4.3, cy - 0.9, cx + 2.5, cy + 0.3);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export default function activate(folium) {
  if (folium.env.context !== 'main') return;

  const disposers = [];
  let linesVersion = 0;
  let suppressConfigPush = false;
  let themeAccentColor = readThemeAccent(folium);

  const syncPlayback = (reason, includeLines = false) => {
    let pb = null;
    try {
      pb = folium.playback.getState();
    } catch {
      return;
    }
    if (!pb) return;

    const payload = {
      reason,
      capturedAt: Date.now(),
      song: serializeSong(pb.song),
      state: pb.state,
      position: pb.position,
      duration: pb.duration,
      liked: Boolean(pb.liked),
      canLike: Boolean(pb.canLike),
      themeAccentColor,
    };

    if (includeLines) {
      linesVersion += 1;
      let rawLines = [];
      try {
        rawLines = folium.lyrics.getLines() || [];
      } catch {
        rawLines = [];
      }
      payload.lines = serializeLines(rawLines);
      payload.linesVersion = linesVersion;
    }

    folium.rpc.call('syncState', payload).catch((err) => {
      folium.log.warn('syncState failed', err && err.message);
    });
  };

  const section = folium.registries.settingsSections.register({
    id: 'menubar-karaoke-lyrics',
    label: { 'zh-CN': '任务栏实时歌词', en: 'Menu Bar Live Lyrics' },
    description: {
      'zh-CN': '在 macOS 顶部菜单栏实时显示同步歌词，支持单/双行翻译、深浅适配、主题色与快捷播控',
      en: 'Synced live karaoke lyrics in the macOS menu bar',
    },
    settings: SETTINGS_SCHEMA,
    settingsPanel(container, ctx) {
      const style = document.createElement('style');
      style.textContent = PANEL_STYLES;

      const root = document.createElement('div');
      root.className = 'ml-root';
      container.replaceChildren(style, root);

      let previewDark = false;
      let animRaf = null;
      const animStart = performance.now();

      const warnBox = document.createElement('div');
      warnBox.className = 'ml-warn';
      warnBox.style.display = 'none';
      warnBox.textContent = '任务栏实时歌词仅支持 macOS 桌面版。当前平台已自动停用。';
      root.appendChild(warnBox);

      const previewCard = document.createElement('div');
      previewCard.className = 'ml-card';
      const previewHead = document.createElement('div');
      previewHead.className = 'ml-card-head';
      const previewTitle = document.createElement('span');
      previewTitle.className = 'ml-card-title';
      previewTitle.textContent = '菜单栏实时预览';

      const bgToggle = document.createElement('div');
      bgToggle.className = 'ml-pill-group';
      const btnLightBg = document.createElement('button');
      btnLightBg.type = 'button';
      btnLightBg.className = 'ml-pill-btn is-active';
      btnLightBg.textContent = '浅色壁纸';
      const btnDarkBg = document.createElement('button');
      btnDarkBg.type = 'button';
      btnDarkBg.className = 'ml-pill-btn';
      btnDarkBg.textContent = '深色壁纸';
      bgToggle.append(btnLightBg, btnDarkBg);
      previewHead.append(previewTitle, bgToggle);

      const previewBar = document.createElement('div');
      previewBar.className = 'ml-preview-bar is-light';
      const previewCanvas = document.createElement('canvas');
      previewCanvas.className = 'ml-preview-canvas';

      const foliaIcon = document.createElement('span');
      foliaIcon.className = 'ml-preview-folia-icon';
      foliaIcon.title = 'Folia 托盘图标示意';
      foliaIcon.innerHTML =
        '<svg width="13" height="14" viewBox="0 0 13 14" fill="currentColor" aria-hidden="true">' +
        '<rect x="2" y="1" width="3" height="4.5"/>' +
        '<rect x="6" y="1" width="5" height="2.6"/>' +
        '<rect x="2" y="6.4" width="7" height="2.6"/>' +
        '<rect x="2" y="10" width="3" height="3"/>' +
        '</svg>';
      previewBar.append(previewCanvas, foliaIcon);

      const previewTip = document.createElement('div');
      previewTip.className = 'ml-hint';
      previewTip.textContent =
        '在 macOS 顶部菜单栏按住 ⌘ 键拖动歌词可调整位置；全局快捷键可在「设置 → 快捷操作 → 全局快捷键」中绑定。';

      previewCard.append(previewHead, previewBar, previewTip);
      root.appendChild(previewCard);

      const updatePreviewThemeClass = () => {
        previewBar.className = `ml-preview-bar ${previewDark ? 'is-dark' : 'is-light'}`;
        foliaIcon.style.color = previewDark ? '#f2f2f7' : '#1d1d1f';
        btnLightBg.classList.toggle('is-active', !previewDark);
        btnDarkBg.classList.toggle('is-active', previewDark);
      };

      btnLightBg.addEventListener('click', () => {
        previewDark = false;
        updatePreviewThemeClass();
      });
      btnDarkBg.addEventListener('click', () => {
        previewDark = true;
        updatePreviewThemeClass();
      });
      updatePreviewThemeClass();

      const makeCard = (titleText) => {
        const card = document.createElement('div');
        card.className = 'ml-card';
        const head = document.createElement('div');
        head.className = 'ml-card-head';
        const t = document.createElement('span');
        t.className = 'ml-card-title';
        t.textContent = titleText;
        head.appendChild(t);
        card.appendChild(head);
        root.appendChild(card);
        return card;
      };

      const bindings = [];

      const addToggle = (card, key, label, sub) => {
        const row = document.createElement('label');
        row.className = 'ml-row';
        const info = document.createElement('div');
        info.className = 'ml-row-info';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        info.appendChild(lbl);
        if (sub) {
          const s = document.createElement('span');
          s.className = 'ml-row-sub';
          s.textContent = sub;
          info.appendChild(s);
        }
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => {
          ctx.settings.set({ [key]: input.checked });
        });
        row.append(info, input);
        card.appendChild(row);
        bindings.push((vals) => {
          input.checked = Boolean(vals[key]);
        });
        return input;
      };

      const addSelect = (card, key, label, options, sub) => {
        const row = document.createElement('label');
        row.className = 'ml-row';
        const info = document.createElement('div');
        info.className = 'ml-row-info';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        info.appendChild(lbl);
        if (sub) {
          const s = document.createElement('span');
          s.className = 'ml-row-sub';
          s.textContent = sub;
          info.appendChild(s);
        }
        const sel = document.createElement('select');
        sel.className = 'ml-select';
        for (const opt of options) {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.label['zh-CN'] || opt.value;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => {
          ctx.settings.set({ [key]: sel.value });
        });
        row.append(info, sel);
        card.appendChild(row);
        bindings.push((vals) => {
          sel.value = String(vals[key] ?? options[0].value);
        });
        return { row, sel };
      };

      const addSlider = (card, key, label, { min, max, step, unit, sub }) => {
        const row = document.createElement('div');
        row.className = 'ml-row';
        const info = document.createElement('div');
        info.className = 'ml-row-info';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        info.appendChild(lbl);
        if (sub) {
          const s = document.createElement('span');
          s.className = 'ml-row-sub';
          s.textContent = sub;
          info.appendChild(s);
        }
        const wrap = document.createElement('div');
        wrap.className = 'ml-slider-wrap';
        const range = document.createElement('input');
        range.type = 'range';
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        const valEl = document.createElement('span');
        valEl.className = 'ml-slider-val';
        range.addEventListener('input', () => {
          const n = Number(range.value);
          valEl.textContent = `${n}${unit}`;
          ctx.settings.set({ [key]: n });
        });
        wrap.append(range, valEl);
        row.append(info, wrap);
        card.appendChild(row);
        bindings.push((vals) => {
          const n = Number(vals[key] ?? min);
          range.value = String(n);
          valEl.textContent = `${n}${unit}`;
        });
      };

      const layoutCard = makeCard('显示与排版');
      addToggle(layoutCard, 'enabled', '启用菜单栏歌词', '关闭后将收起为极简音符图标');
      addSelect(
        layoutCard,
        'displayMode',
        '显示模式',
        SETTINGS_SCHEMA.find((s) => s.key === 'displayMode').options
      );
      const subLineCtrl = addSelect(
        layoutCard,
        'subLineSource',
        '双行副行内容',
        SETTINGS_SCHEMA.find((s) => s.key === 'subLineSource').options
      );
      addSlider(layoutCard, 'fontSize', '单行字号', {
        min: 10,
        max: 16,
        step: 0.5,
        unit: ' pt',
      });
      addSelect(
        layoutCard,
        'fontWeight',
        '字体粗细',
        SETTINGS_SCHEMA.find((s) => s.key === 'fontWeight').options
      );
      addSlider(layoutCard, 'maxWidth', '最大显示宽度', {
        min: 100,
        max: 480,
        step: 10,
        unit: ' pt',
        sub: '超出长度时自动平滑跟随滚动并左右羽化',
      });
      addToggle(
        layoutCard,
        'fixedWidth',
        '固定占位宽度',
        '开启后始终占据设定宽度，避免旁边图标随歌词长短移动'
      );
      addSelect(
        layoutCard,
        'iconMode',
        '图标样式',
        SETTINGS_SCHEMA.find((s) => s.key === 'iconMode').options
      );

      bindings.push((vals) => {
        subLineCtrl.row.style.display = vals.displayMode === 'dual' ? 'flex' : 'none';
      });

      const styleCard = makeCard('颜色与逐字效果');
      addSelect(
        styleCard,
        'appearance',
        '菜单栏明暗适配',
        SETTINGS_SCHEMA.find((s) => s.key === 'appearance').options
      );
      addSelect(
        styleCard,
        'karaokeMode',
        '逐字高亮模式',
        SETTINGS_SCHEMA.find((s) => s.key === 'karaokeMode').options
      );
      addSelect(
        styleCard,
        'accentMode',
        '高亮颜色来源',
        SETTINGS_SCHEMA.find((s) => s.key === 'accentMode').options
      );

      const colorRow = document.createElement('div');
      colorRow.className = 'ml-row';
      const colorInfo = document.createElement('div');
      colorInfo.className = 'ml-row-info';
      const colorLbl = document.createElement('span');
      colorLbl.textContent = '已唱歌词高亮色';
      colorInfo.appendChild(colorLbl);
      const swatches = document.createElement('div');
      swatches.className = 'ml-swatches';
      const swatchBtns = COLOR_PRESETS.map((preset) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ml-swatch';
        b.style.background = preset.color;
        b.title = preset.label;
        b.addEventListener('click', () => {
          ctx.settings.set({ accentMode: 'custom', accentColor: preset.color });
        });
        swatches.appendChild(b);
        return { btn: b, color: preset.color };
      });
      const colorPicker = document.createElement('input');
      colorPicker.type = 'color';
      colorPicker.className = 'ml-color-input';
      colorPicker.title = '自定义高亮颜色';
      colorPicker.addEventListener('input', () => {
        ctx.settings.set({ accentMode: 'custom', accentColor: colorPicker.value.toLowerCase() });
      });
      swatches.appendChild(colorPicker);
      colorRow.append(colorInfo, swatches);
      styleCard.appendChild(colorRow);

      bindings.push((vals) => {
        const activeColor = String(vals.accentColor || '#10c96f').toLowerCase();
        colorPicker.value = activeColor;
        const isCustom = vals.accentMode !== 'theme';
        colorRow.style.opacity = isCustom ? '1' : '0.55';
        for (const item of swatchBtns) {
          item.btn.classList.toggle('is-active', isCustom && item.color === activeColor);
        }
      });

      addToggle(
        styleCard,
        'textOutline',
        '高对比微描边与阴影',
        '在浅色或深色菜单栏壁纸下增强字迹对比度'
      );

      const behaviorCard = makeCard('交互与时间同步');
      addSelect(
        behaviorCard,
        'leftClickAction',
        '左键点击歌词',
        SETTINGS_SCHEMA.find((s) => s.key === 'leftClickAction').options,
        '右键点击始终弹出完整快捷控制菜单'
      );
      addSelect(
        behaviorCard,
        'whenPaused',
        '暂停播放时',
        SETTINGS_SCHEMA.find((s) => s.key === 'whenPaused').options
      );
      addToggle(
        behaviorCard,
        'showSongWhenIdle',
        '前奏 / 长间奏 / 纯音乐显示歌名',
        '没有当前歌词句时显示「歌名 - 歌手」'
      );

      const offsetRow = document.createElement('div');
      offsetRow.className = 'ml-row';
      const offsetInfo = document.createElement('div');
      offsetInfo.className = 'ml-row-info';
      const offsetLbl = document.createElement('span');
      offsetLbl.textContent = '歌词时间微调';
      const offsetSub = document.createElement('span');
      offsetSub.className = 'ml-row-sub';
      offsetSub.textContent = '正值提前、负值延后（当前 0 ms）';
      offsetInfo.append(offsetLbl, offsetSub);

      const offsetBtns = document.createElement('div');
      offsetBtns.className = 'ml-offset-btns';
      const offsetSteps = [
        { label: '-0.5s', delta: -500 },
        { label: '-0.2s', delta: -200 },
        { label: '归零', reset: true },
        { label: '+0.2s', delta: 200 },
        { label: '+0.5s', delta: 500 },
      ];
      for (const st of offsetSteps) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ml-btn';
        b.textContent = st.label;
        b.addEventListener('click', () => {
          const cur = Number(ctx.settings.get().offsetMs) || 0;
          const next = st.reset ? 0 : Math.max(-5000, Math.min(5000, cur + st.delta));
          ctx.settings.set({ offsetMs: next });
        });
        offsetBtns.appendChild(b);
      }
      offsetRow.append(offsetInfo, offsetBtns);
      behaviorCard.appendChild(offsetRow);

      bindings.push((vals) => {
        const ms = Number(vals.offsetMs) || 0;
        const sign = ms > 0 ? '+' : '';
        offsetSub.textContent = `正值提前、负值延后（当前 ${sign}${ms} ms）`;
      });

      addSlider(behaviorCard, 'fps', '动画刷新上限', {
        min: 10,
        max: 30,
        step: 2,
        unit: ' fps',
        sub: '默认 20 fps 兼顾丝滑与极低功耗',
      });

      const footerRow = document.createElement('div');
      footerRow.className = 'ml-row';
      const footerHint = document.createElement('span');
      footerHint.className = 'ml-hint';
      footerHint.textContent = '修改会立即同步至 macOS 顶部菜单栏。';
      const btnReset = document.createElement('button');
      btnReset.type = 'button';
      btnReset.className = 'ml-btn';
      btnReset.textContent = '恢复默认设置';
      btnReset.addEventListener('click', () => {
        ctx.settings.reset();
        folium.ui.toast('已恢复任务栏实时歌词默认设置', { type: 'info' });
      });
      footerRow.append(footerHint, btnReset);
      root.appendChild(footerRow);

      const syncInputs = () => {
        const vals = ctx.settings.get();
        for (const fn of bindings) {
          fn(vals);
        }
      };

      syncInputs();
      const unsubSettings = ctx.settings.onChange(syncInputs);

      folium.rpc
        .call('getStatus')
        .then((st) => {
          if (st && st.supported === false) {
            warnBox.style.display = 'block';
          }
          if (st && st.systemDark !== undefined) {
            previewDark = Boolean(st.systemDark);
            updatePreviewThemeClass();
          }
        })
        .catch(() => {});

      const tickPreview = (now) => {
        const cycleMs = 3600;
        const t = ((now - animStart) % cycleMs) / cycleMs;
        const phase = t < 0.85 ? t / 0.85 : 1;
        drawPreviewCanvas(previewCanvas, ctx.settings.get(), {
          previewDark,
          themeAccent: themeAccentColor,
          phase,
        });
        animRaf = requestAnimationFrame(tickPreview);
      };
      animRaf = requestAnimationFrame(tickPreview);

      ctx.onDispose(() => {
        unsubSettings();
        if (animRaf !== null) {
          cancelAnimationFrame(animRaf);
          animRaf = null;
        }
      });

      return () => {};
    },
  });
  disposers.push(() => section.unregister());

  const pushConfig = () => {
    if (suppressConfigPush) return;
    folium.rpc.call('configure', section.settings.get()).catch((err) => {
      folium.log.warn('configure failed', err && err.message);
    });
  };
  pushConfig();
  disposers.push(section.settings.onChange(pushConfig));

  disposers.push(
    folium.events.on('playback.songChanged', () => {
      syncPlayback('song', true);
    })
  );
  disposers.push(
    folium.events.on('lyrics.loaded', () => {
      syncPlayback('lyrics', true);
    })
  );
  disposers.push(
    folium.events.on('playback.stateChanged', () => {
      syncPlayback('state', false);
    })
  );
  disposers.push(
    folium.events.on('playback.seeked', () => {
      syncPlayback('seek', false);
    })
  );
  disposers.push(
    folium.events.on('playback.likeChanged', () => {
      syncPlayback('like', false);
    })
  );
  disposers.push(
    folium.events.on('theme.changed', (ev) => {
      if (ev && ev.theme && typeof ev.theme.accentColor === 'string') {
        themeAccentColor = ev.theme.accentColor;
        syncPlayback('theme', false);
      }
    })
  );

  disposers.push(
    folium.every(2500, () => {
      try {
        const pb = folium.playback.getState();
        if (pb && pb.state === 'playing') {
          syncPlayback('heartbeat', false);
        }
      } catch (_) {}
    })
  );

  if (supportsRpcEvents(folium)) {
    disposers.push(
      folium.rpc.on('command', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        const action = payload.action;
        try {
          if (action === 'toggle') {
            folium.playback.toggle();
          } else if (action === 'next') {
            folium.playback.next();
          } else if (action === 'previous') {
            folium.playback.previous();
          } else if (action === 'toggleLike') {
            folium.playback.toggleLike();
          } else if (action === 'openSettings') {
            folium.ui.toast('请在「设置 → 模组 → 任务栏实时歌词」中调整外观与参数', {
              type: 'info',
              durationMs: 4000,
            });
          }
        } catch (err) {
          folium.log.warn(`command ${action} failed`, err && err.message);
        }
      })
    );

    disposers.push(
      folium.rpc.on('patchSettings', (patch) => {
        if (!patch || typeof patch !== 'object') return;
        suppressConfigPush = true;
        try {
          section.settings.set(patch);
        } catch (err) {
          folium.log.warn('apply patchSettings failed', err && err.message);
        } finally {
          suppressConfigPush = false;
        }
      })
    );
  }

  const toggleCmd = folium.registries.commands.register({
    id: 'toggle-menubar-lyrics',
    label: { 'zh-CN': '切换任务栏实时歌词显示', en: 'Toggle menu bar live lyrics' },
    description: {
      'zh-CN': '在 macOS 顶部菜单栏显示或收起同步歌词',
      en: 'Show or hide synced lyrics in the macOS menu bar',
    },
    keywords: ['lyrics', 'menubar', 'tray', 'karaoke', '歌词', '菜单栏', '任务栏'],
    globalShortcut: true,
    async run() {
      const res = await folium.rpc.call('toggleEnabled');
      const msg = res && res.enabled ? '已开启菜单栏歌词' : '已收起菜单栏歌词';
      folium.ui.toast(msg, { type: 'info', durationMs: 2000 });
      return { message: msg };
    },
  });
  disposers.push(() => toggleCmd.unregister());

  const dualCmd = folium.registries.commands.register({
    id: 'toggle-menubar-dual-line',
    label: { 'zh-CN': '切换任务栏实时歌词单/双行模式', en: 'Toggle single/dual-line menu bar lyrics' },
    description: {
      'zh-CN': '在单行大字模式与双行（歌词 + 翻译/下一句）模式之间切换',
      en: 'Switch between single-line and dual-line menu bar lyrics',
    },
    keywords: ['lyrics', 'dual', 'translation', '双行', '翻译', '菜单栏'],
    globalShortcut: true,
    async run() {
      const res = await folium.rpc.call('toggleDisplayMode');
      const msg =
        res && res.displayMode === 'dual'
          ? '菜单栏歌词已切换为双行模式'
          : '菜单栏歌词已切换为单行模式';
      folium.ui.toast(msg, { type: 'info', durationMs: 2000 });
      return { message: msg };
    },
  });
  disposers.push(() => dualCmd.unregister());

  syncPlayback('init', true);

  folium.onDispose(() => {
    while (disposers.length) {
      const fn = disposers.pop();
      try {
        fn();
      } catch (_) {}
    }
  });
}

// dev/folium/folium-rhyme-rap/flow/panel.mjs
// Flow 分析侧栏：visualizer 容器内自绘的右侧卡片（参考概念稿的 Flow 面板形态）。
// 只展示可解释指标——押韵率、节奏密度、押韵结构（角标 + 韵尾样例）、实时 BPM；
// 没有综合评分：没有听感依据的"92/100"是假精度。
// 统计每歌重算一次（歌词固定）；BPM 由 beatDetector 每 500ms 刷新；HiFi 等无
// 分析器的输出路线上 BPM 显示 "—"。showText 关闭或 panel 设置关掉时整体隐藏。

import { rhymeColorOf } from '../rhyme/analysis.mjs';

const PANEL_RIGHT_OFFSET_PX = 24;
const PANEL_TOP_RATIO = 0.14;
const PANEL_WIDTH_MIN_PX = 210;

const formatPercent = (ratio) => `${Math.round(ratio * 100)}%`;

export const mountFlowPanel = (container, ctx, { getStats, beatDetector }) => {
  const panel = document.createElement('div');
  panel.style.cssText = [
    'position:absolute', 'right:' + PANEL_RIGHT_OFFSET_PX + 'px', 'top:14%',
    'width:' + PANEL_WIDTH_MIN_PX + 'px', 'max-width:26%',
    'display:flex', 'flex-direction:column', 'gap:10px',
    'padding:14px 16px', 'box-sizing:border-box', 'border-radius:14px',
    'background:rgba(10,10,14,0.55)', 'backdrop-filter:blur(6px)',
    'border:1px solid rgba(255,255,255,0.08)',
    'pointer-events:none', 'z-index:5', 'transition:opacity 0.25s ease',
  ].join(';');
  container.appendChild(panel);

  const title = document.createElement('div');
  title.textContent = 'Flow 分析';
  title.style.cssText = 'font-size:13px;letter-spacing:0.12em;opacity:0.72;';
  panel.appendChild(title);

  const metricRow = (label) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;';
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    labelEl.style.cssText = 'font-size:12px;opacity:0.6;';
    const valueEl = document.createElement('span');
    valueEl.style.cssText = 'font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;';
    row.appendChild(labelEl);
    row.appendChild(valueEl);
    panel.appendChild(row);
    return valueEl;
  };

  const bpmValue = metricRow('BPM');
  const rateValue = metricRow('押韵率');
  const densityValue = metricRow('节奏密度');

  const structureTitle = document.createElement('div');
  structureTitle.textContent = '押韵结构';
  structureTitle.style.cssText = 'font-size:12px;opacity:0.6;margin-top:4px;';
  panel.appendChild(structureTitle);

  const structureList = document.createElement('div');
  structureList.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  panel.appendChild(structureList);

  const applyTheme = () => {
    const theme = ctx.getTheme();
    const ink = theme.isDaylight ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.9)';
    panel.style.color = ink;
  };

  const renderStructure = (stats) => {
    structureList.replaceChildren();
    if (stats.structure.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = '这首歌还没判到押韵链';
      empty.style.cssText = 'font-size:12px;opacity:0.55;';
      structureList.appendChild(empty);
      return;
    }
    stats.structure.forEach((entry) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;';
      const badge = document.createElement('span');
      badge.textContent = entry.letter;
      const color = rhymeColorOf(entry.group);
      badge.style.cssText = [
        'display:inline-flex', 'align-items:center', 'justify-content:center',
        'width:18px', 'height:18px', 'border-radius:5px', 'flex:none',
        'font-size:11px', 'font-weight:700', 'color:' + color,
        'border:1.5px solid ' + color, 'background:' + color + '22',
      ].join(';');
      const tails = document.createElement('span');
      tails.textContent = entry.samples.join(' / ');
      tails.style.cssText = 'font-size:13px;opacity:0.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const count = document.createElement('span');
      count.textContent = `×${entry.count}`;
      count.style.cssText = 'font-size:11px;opacity:0.5;margin-left:auto;flex:none;';
      row.appendChild(badge);
      row.appendChild(tails);
      row.appendChild(count);
      structureList.appendChild(row);
    });
  };

  let visible = true;
  const setVisible = (show) => {
    if (visible === show) return;
    visible = show;
    panel.style.opacity = show ? '1' : '0';
  };

  const setStats = (stats) => {
    rateValue.textContent = formatPercent(stats.rhymeRate);
    densityValue.textContent = `${stats.density.toFixed(1)}/s`;
    renderStructure(stats);
  };

  const setBpm = () => {
    if (!beatDetector) {
      bpmValue.textContent = '—';
      return;
    }
    // 三态：播放不足 6 秒 = 测量中；够了但没有稳定节拍（慢歌/纯音乐/无分析器）= —。
    if (beatDetector.played() < 6) {
      bpmValue.textContent = '测量中…';
      return;
    }
    const bpm = beatDetector.bpm();
    bpmValue.textContent = bpm === null ? '—' : String(bpm);
  };

  applyTheme();
  setStats(getStats());

  return {
    /** 每帧调：跟随 showText 显隐（隐藏只是淡出，不销毁统计）。 */
    tick(showText) {
      setVisible(showText);
    },
    /** 节流调用（约 500ms）：刷新 BPM。 */
    refreshBpm: setBpm,
    /** 每歌/设置变化时调：主题 + 统计重绘。 */
    refresh() {
      applyTheme();
      setStats(getStats());
      setBpm();
    },
    dispose() {
      panel.remove();
    },
  };
};

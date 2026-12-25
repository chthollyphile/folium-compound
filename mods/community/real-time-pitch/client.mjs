// real-time-pitch/client.mjs
//
// Folia「实时变调」模组（Folium 2，桌面端，零权限）
//
// 原理：Folia 的播放音频图固定是
//   decks → 分轨调音台 worklet → ReplayGain → 均衡器 → 音效链 → 淡入淡出 → 音量 → Analyser → destination
// 我们在模组启动时拦截 AudioNode.prototype.connect / disconnect：
//   · 只接管同时符合 Folia 播放图上游拓扑签名的 Analyser → 该 context 的 destination（不误抓其他模组的分析器）；
//   · 跟踪宿主连接的存续状态：宿主一旦断开某条路径，立即释放引用并拆除旁路，后续切档/卸载都不会把它接回；
//   · 按状态在两种路由间切换：
//     - 原调（0 半音）或关闭 → Analyser → destination 原生直连：零延迟、比特级原声直出，不经过 Worklet
//     - 变调（启用且半音 ≠ 0）→ Analyser → [变调 Worklet] → destination，切换时 120 ms 交叉淡化防爆音
// 宿主所有处理（分轨调音台去人声、均衡器、音效链、音量）都在上游先完成，最后整体被变调，互不冲突。
// 宿主升级若改了建图方式，签名匹配不到也不会影响播放（保持原声直连），面板里会显示“等待接入”。

import { WORKLET_SOURCE, PITCH_PROCESSOR_NAME } from './worklet-source.mjs';

const MIN_SEMITONE = -12;
const MAX_SEMITONE = 12;
const CHIP_VALUES = [-8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 8];
const MALE_PRESET_SEMITONE = -8;   // 转男调默认预设：降 8 个 key（可在设置/面板里自定义）
const FEMALE_PRESET_SEMITONE = 8;  // 转女调默认预设：升 8 个 key（可在设置/面板里自定义）
const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
// 按歌曲记住（v1.3）：localStorage 独立 key，每首歌记 { s: 半音, a: AI 伴奏, t: 更新时间 }
const SONG_MEM_KEY = 'folia_rtp_song_memory_v1';
const SONG_MEM_VERSION = 1;
const SONG_MEM_MAX = 800;
const SONG_MEM_DEBOUNCE_MS = 250;

const PANEL_CSS = `
.rtp-panel{
  --rtp-fg:#e9e9ec; --rtp-fg2:rgba(160,160,170,.95); --rtp-accent:#8ab4ff;
  --rtp-soft:color-mix(in srgb, var(--rtp-fg) 9%, transparent);
  --rtp-soft2:color-mix(in srgb, var(--rtp-fg) 15%, transparent);
  --rtp-line:color-mix(in srgb, var(--rtp-fg) 18%, transparent);
  --rtp-accent-soft:color-mix(in srgb, var(--rtp-accent) 22%, transparent);
  color:var(--rtp-fg);
  font:inherit;
  font-size:13px;
  line-height:1.4;
  display:flex;
  flex-direction:column;
  gap:14px;
  padding:4px 2px 8px;
  min-width:240px;
  max-width:520px;
  user-select:none;
  -webkit-user-select:none;
}
.rtp-panel *{box-sizing:border-box;}
.rtp-head{display:flex;align-items:center;justify-content:space-between;gap:12px;}
.rtp-title{font-size:15px;font-weight:600;letter-spacing:.02em;}
.rtp-toggle{
  appearance:none;border:1px solid var(--rtp-line);background:transparent;color:var(--rtp-fg2);
  font:inherit;font-size:12px;padding:5px 12px;border-radius:999px;cursor:pointer;
  transition:background .15s,color .15s,border-color .15s;
}
.rtp-toggle:hover{background:var(--rtp-soft);}
.rtp-toggle.on{background:var(--rtp-accent-soft);border-color:transparent;color:var(--rtp-fg);}
.rtp-readout{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;}
.rtp-semi{font-size:34px;font-weight:700;letter-spacing:.01em;font-variant-numeric:tabular-nums;line-height:1.1;}
.rtp-semi small{font-size:13px;font-weight:500;color:var(--rtp-fg2);margin-left:4px;}
.rtp-key{color:var(--rtp-fg2);font-size:13px;}
.rtp-steppers{display:flex;gap:8px;align-items:stretch;}
.rtp-btn{
  appearance:none;border:0;background:var(--rtp-soft);color:var(--rtp-fg);
  font:inherit;font-size:13px;padding:9px 12px;border-radius:10px;cursor:pointer;white-space:nowrap;
  transition:background .15s,transform .06s;
}
.rtp-btn:hover{background:var(--rtp-soft2);}
.rtp-btn:active{transform:scale(.97);}
.rtp-btn.grow{flex:1;}
.rtp-gender{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.rtp-gender-btn{
  padding:10px 12px;border:1px solid var(--rtp-line);font-weight:600;letter-spacing:.01em;
}
.rtp-gender-btn:hover{background:var(--rtp-soft2);}
.rtp-gender-btn.on{background:var(--rtp-accent-soft);border-color:transparent;}
.rtp-preset-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--rtp-fg2);}
.rtp-preset-label{white-space:nowrap;}
.rtp-preset-field{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;}
.rtp-preset-input{
  width:54px;padding:4px 6px;border:1px solid var(--rtp-line);border-radius:7px;
  background:var(--rtp-soft);color:var(--rtp-fg);font:inherit;font-variant-numeric:tabular-nums;
  text-align:center;
}
.rtp-preset-input:focus{outline:2px solid var(--rtp-accent-soft);outline-offset:1px;}
.rtp-preset-reset{padding:4px 9px;font-size:12px;}
.rtp-slider-row{display:flex;align-items:center;gap:10px;color:var(--rtp-fg2);font-size:12px;font-variant-numeric:tabular-nums;}
.rtp-slider{flex:1;min-width:0;accent-color:var(--rtp-accent);cursor:pointer;height:22px;}
.rtp-chips{display:flex;flex-wrap:wrap;gap:6px;}
.rtp-chip{
  appearance:none;border:1px solid var(--rtp-line);background:transparent;color:var(--rtp-fg2);
  font:inherit;font-size:12px;padding:4px 10px;border-radius:999px;cursor:pointer;
  font-variant-numeric:tabular-nums;transition:background .15s,color .15s,border-color .15s;
}
.rtp-chip:hover{background:var(--rtp-soft);color:var(--rtp-fg);}
.rtp-chip.active{background:var(--rtp-accent-soft);border-color:transparent;color:var(--rtp-fg);}
.rtp-hint{font-size:12px;color:var(--rtp-fg2);opacity:.75;line-height:1.5;margin-top:-8px;}
.rtp-ai{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--rtp-line);border-radius:10px;}
.rtp-ai-btn{width:100%;text-align:center;}
.rtp-ai-btn.on{background:var(--rtp-accent-soft);}
.rtp-ai .rtp-hint{margin-top:0;}
.rtp-mem{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:var(--rtp-fg2);min-height:22px;}
.rtp-mem-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.rtp-mem-btns{display:flex;gap:6px;flex:none;}
.rtp-mem-btn{
  appearance:none;border:1px solid var(--rtp-line);background:transparent;color:var(--rtp-fg2);
  font:inherit;font-size:12px;padding:3px 10px;border-radius:999px;cursor:pointer;flex:none;
  transition:background .15s,color .15s,border-color .15s;
}
.rtp-mem-btn:hover{background:var(--rtp-soft);color:var(--rtp-fg);}
.rtp-mem-btn[hidden]{display:none;}
.rtp-mem-btn.warn{color:#f5b942;border-color:rgba(245,185,66,.55);}
.rtp-ab-btn{width:100%;text-align:center;}
.rtp-ab-btn.on{background:var(--rtp-accent-soft);}
.rtp-lib{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--rtp-line);border-radius:10px;}
.rtp-lib-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}
.rtp-lib-title{font-size:12px;color:var(--rtp-fg2);}
.rtp-lib-body{display:flex;flex-direction:column;gap:8px;}
.rtp-lib-body[hidden]{display:none;}
.rtp-lib-actions{display:flex;flex-wrap:wrap;gap:6px;}
.rtp-lib-search{
  width:100%;background:var(--rtp-soft);border:1px solid var(--rtp-line);color:var(--rtp-fg);
  font:inherit;font-size:12px;padding:6px 10px;border-radius:8px;outline:none;
}
.rtp-lib-search::placeholder{color:var(--rtp-fg2);opacity:.7;}
.rtp-lib-list{display:flex;flex-direction:column;max-height:176px;overflow:auto;gap:2px;}
.rtp-lib-empty{font-size:12px;color:var(--rtp-fg2);opacity:.8;padding:6px 0;line-height:1.5;}
.rtp-lib-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid var(--rtp-line);}
.rtp-lib-item:last-child{border-bottom:0;}
.rtp-lib-main{min-width:0;flex:1;}
.rtp-lib-name{font-size:12px;color:var(--rtp-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.rtp-lib-sub{font-size:11px;color:var(--rtp-fg2);opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.rtp-lib-more{font-size:11px;color:var(--rtp-fg2);opacity:.75;padding-top:4px;}
.rtp-lib-queue{display:flex;flex-wrap:wrap;gap:6px;}
.rtp-status{display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--rtp-fg2);}
.rtp-dot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:4px;background:var(--rtp-fg2);opacity:.6;}
.rtp-dot.ok{background:#3ddc97;opacity:1;}
.rtp-dot.warn{background:#f5b942;opacity:1;}
.rtp-note{font-size:12px;color:var(--rtp-fg2);opacity:.85;line-height:1.55;}
`;

const CHIP_CSS = `
.rtp-chip-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:0;border-radius:999px;
  background:transparent;cursor:pointer;font:inherit;font-size:12px;line-height:1;white-space:nowrap;
  transition:background .15s,opacity .15s;opacity:.88;}
.rtp-chip-btn:hover{background:rgba(127,127,127,.16);opacity:1;}
.rtp-chip-btn svg{display:block;}
`;

export default async function activate(folium) {
  const log = folium.log;
  const isMain = folium.env?.context === 'main';

  // ---------------------------------------------------------------- 状态
  const state = { enabled: true, semitone: 0, accompaniment: false, songMemory: true, malePreset: MALE_PRESET_SEMITONE, femalePreset: FEMALE_PRESET_SEMITONE };
  // A/B 原调旁路（v1.4）：按住/命令临时切回「原声原调 + 不消人声」做对比；不持久化、不改设置与歌曲记忆
  const ab = { on: false };
  // 按歌曲记住（v1.3；v1.4 扩展记忆库与「撤销试调」）
  //   cur/curKey：当前歌曲及其身份 key；map：key → { s, a, t, n?, ar?, p? }；applying：正在按记忆恢复（防回环保存）
  //   lastS/lastA：上一次见到的状态值（用来判断"用户真的改了值"）；timer：防抖落盘
  //   n/ar：歌名 / 歌手（记忆库显示用）；p：上一次记住的值 { s, a }（撤销试调用，再按可在最近两档间切换）
  const songMem = { cur: null, curKey: null, map: {}, applying: false, lastS: 0, lastA: false, timer: 0 };
  // AI 伴奏（联动原生分轨调音台 folia-stem-mixer）
  //   ports：每个已确认分轨端口单独保存 { nativeGains, appliedGains }；
  //          nativeGains 是该端口自己最近一次下发的原始四轨强度 [鼓, 贝斯, 其他, 人声]，
  //          appliedGains 是最近一次实际送达该端口的值。两者均按端口隔离，绝不跨端口共用。
  const ai = { hooked: false, ports: new Map(), lastNativeGains: null, lastApplied: null };
  let applyStemGains = () => {};
  let settingsAccess = null;
  const uiListeners = new Set();
  const notifyUi = () => {
    for (const fn of [...uiListeners]) {
      try { fn(); } catch (_) { /* 忽略单个 UI 监听器错误 */ }
    }
  };
  const onUi = (fn) => {
    uiListeners.add(fn);
    return () => uiListeners.delete(fn);
  };

  const clampSemi = (v) => {
    const n = Math.round(Number(v) || 0);
    return Math.max(MIN_SEMITONE, Math.min(MAX_SEMITONE, n));
  };
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  const presetSigned = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
  const keyChangeLabel = () => {
    const idx = ((state.semitone % 12) + 12) % 12;
    if (state.semitone === 0) return '原调';
    const sharp = SHARP_NAMES[idx];
    const flat = FLAT_NAMES[idx];
    return sharp === flat ? `C → ${sharp}` : `C → ${sharp} / ${flat}`;
  };
  const keyShortLabel = () => keyChangeLabel().replace(/\s+/g, '');
  const memSummary = (rec) => `${rec.s === 0 ? '原调' : `${signed(rec.s)} 半音`}${rec.a ? ' · 伴奏' : ''}`;
  const statusText = () => {
    if (ab.on) return '实时变调：A/B 原调旁路中（临时听原声原调，不改设置与记忆）';
    let base;
    if (!state.enabled) base = '实时变调：已关闭（原声直出）';
    else if (state.semitone === 0) base = '实时变调：原调（原声直出，零延迟）';
    else base = `实时变调：${signed(state.semitone)} 半音（${keyChangeLabel()}）`;
    if (state.accompaniment) base += ai.ports.size ? ' · AI 伴奏已开（人声静音）' : ' · AI 伴奏等待原生分轨';
    return base;
  };
  const toast = (text) => {
    try { folium.ui.toast(text, { type: 'info', durationMs: 1600 }); } catch (_) { /* 忽略 */ }
  };

  // ---------------------------------------------------------------- 音频图注入
  // 路由策略（每个 AudioContext 一份记录 rec）：
  //   Dry（启用但 0 半音 / 已关闭）：Analyser → destination 原生直连，不经过 Worklet ⇒ 零延迟、比特级原声
  //   Wet（启用且半音 ≠ 0）：Analyser → 变调 Worklet → destination，进出 Wet 时做 120 ms 干湿交叉淡化防爆音
  const XFADE_S = 0.12;        // 干湿交叉淡化时长（秒）
  const DRY_SETTLE_MS = 140;   // 淡化结束后再等一点余量，才拆掉 Wet 支路
  const audio = { hooked: false, failed: false, nodes: 0, records: new Set(), ctxMap: new WeakMap() };
  let workletUrl = null;
  let disposed = false;
  let applyAudioRouting = () => {};

  /** 是否需要经过变调 Worklet：只有「启用 且 半音 ≠ 0 且未在 A/B 旁路」才处理；原调 / 关闭 / 旁路 = 原声直出 */
  const wetWanted = () => state.enabled && !ab.on && state.semitone !== 0;

  const getWorkletUrl = () => {
    if (!workletUrl) {
      workletUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }));
    }
    return workletUrl;
  };

  const graphStatus = () => {
    if (!isMain) return { tone: '', text: '当前窗口不参与音频处理' };
    if (audio.failed) return { tone: 'warn', text: '变调处理加载失败，已保持原声直通（可重载模组再试）' };
    if (!audio.hooked) return { tone: 'warn', text: '等待接入：开始播放后自动生效；若音乐已在播放，请重启 Folia 后生效' };
    if (ab.on) return { tone: 'ok', text: 'A/B 原调旁路中：临时听原声原调（松开/关闭后回到当前设置，不改记忆）' };
    if (!wetWanted()) return { tone: 'ok', text: '原声直出（零延迟，未经过变调处理）' };
    if (audio.nodes === 0) return { tone: 'warn', text: '已接入，正在准备变调处理…' };
    return { tone: 'ok', text: '已接入播放音频图（分轨调音台 / 均衡器 / 音效链均不受影响）' };
  };

  function pushStateToRecord(rec) {
    const node = rec && rec.node;
    if (!node) return;
    try {
      node.port.postMessage({ type: 'semitone', value: state.semitone });
      node.port.postMessage({ type: 'bypass', value: !state.enabled || ab.on });
    } catch (_) { /* 通道已关闭 */ }
  }
  const pushStateToAll = () => { audio.records.forEach(pushStateToRecord); };

  /** 状态（开关 / 半音 / 伴奏）变化后统一调用：同步变调 Worklet、重排 Dry/Wet 路由、同步 AI 伴奏到原生分轨、按歌曲记住 */
  const applyAudioState = () => {
    pushStateToAll();
    applyAudioRouting();
    applyStemGains();
    noteSongMemoryState();
  };

  function installAudioHook() {
    if (!isMain || typeof window === 'undefined' || typeof window.AudioNode !== 'function') {
      return () => {};
    }
    const proto = window.AudioNode.prototype;
    const nativeConnect = proto.connect;
    const nativeDisconnect = proto.disconnect;
    let nativeConnectRef = nativeConnect;

    // 只记录宿主的连接关系，用来识别 Folia 实际播放图（而不是按 fftSize 乱抓分析器）。
    // 同时记录反向边，便于 disconnect() 时更新连接存续状态。
    // 每个 src→dest 边按 { output, input } 去重记录，disconnect(...) 才能只删除真正断开的那些边。
    const incomingEdges = new WeakMap();
    const outgoingEdges = new WeakMap(); // src -> Map<dest, Array<{ output, input }>>

    // 与 Web Audio（WebIDL unsigned long）端口参数转换保持一致：
    // 小数向零取整，NaN / Infinity 取 0，负数与超大值按 2^32 取模；
    // 这样记录里的端口索引才和原生实际断开的端口一致。
    const toPortIndex = (v, fallback = 0) => {
      if (v === undefined) return fallback;
      const n = Number(v);
      if (!Number.isFinite(n) || n === 0) return 0;
      const t = Math.trunc(n);
      if (t >= 0 && t < 4294967296) return t;
      return ((t % 4294967296) + 4294967296) % 4294967296;
    };
    const isPortSelector = (v) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';

    function trackEdge(src, dest, output, input) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return;
      const out = toPortIndex(output, 0);
      const inp = toPortIndex(input, 0);
      let outs = outgoingEdges.get(src);
      if (!outs) { outs = new Map(); outgoingEdges.set(src, outs); }
      let edges = outs.get(dest);
      if (!edges) { edges = []; outs.set(dest, edges); }
      if (!edges.some((e) => e.output === out && e.input === inp)) edges.push({ output: out, input: inp });
      let ins = incomingEdges.get(dest);
      if (!ins) { ins = new Set(); incomingEdges.set(dest, ins); }
      ins.add(src);
    }

    function untrackEdge(src, dest, output, input) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return;
      const outs = outgoingEdges.get(src);
      if (!outs) return;
      const edges = outs.get(dest);
      if (!edges) return;
      const hasOutput = output !== undefined;
      const hasInput = input !== undefined;
      const out = hasOutput ? toPortIndex(output) : null;
      const inp = hasInput ? toPortIndex(input) : null;
      const left = edges.filter((e) => {
        if (hasOutput && e.output !== out) return true;
        if (hasInput && e.input !== inp) return true;
        return false;
      });
      if (left.length) {
        outs.set(dest, left);
      } else {
        outs.delete(dest);
        const ins = incomingEdges.get(dest);
        if (ins) ins.delete(src);
      }
    }

    function untrackOutput(src, output) {
      if (!src || typeof src !== 'object') return;
      const outs = outgoingEdges.get(src);
      if (!outs) return;
      const targetOut = toPortIndex(output);
      for (const [dest, edges] of [...outs]) {
        const left = edges.filter((e) => e.output !== targetOut);
        if (left.length) {
          outs.set(dest, left);
        } else {
          outs.delete(dest);
          const ins = incomingEdges.get(dest);
          if (ins) ins.delete(src);
        }
      }
    }

    function untrackAllOutgoing(src) {
      if (!src || typeof src !== 'object') return;
      const outs = outgoingEdges.get(src);
      if (!outs) return;
      for (const dest of [...outs.keys()]) {
        const ins = incomingEdges.get(dest);
        if (ins) ins.delete(src);
      }
      outs.clear();
    }

    function hasEdge(src, dest) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return false;
      const outs = outgoingEdges.get(src);
      const edges = outs && outs.get(dest);
      return !!(edges && edges.length);
    }

    // 指定输出口 / 输入口时，确认记录里确实存在对应的一条边（output/input 为 undefined 表示不限）
    function hasTrackedEdge(src, dest, output, input) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return false;
      const outs = outgoingEdges.get(src);
      const edges = outs && outs.get(dest);
      if (!edges || !edges.length) return false;
      return edges.some((e) =>
        (output === undefined || e.output === output) &&
        (input === undefined || e.input === input)
      );
    }

    const isBiquadFilter = (n) => !!(
      n && typeof n === 'object' && typeof n.type === 'string' &&
      /^(lowpass|highpass|bandpass|lowshelf|highshelf|peaking|notch|allpass)$/.test(n.type) &&
      n.frequency && n.Q && n.gain
    );
    const isWaveShaper = (n) => !!(n && typeof n === 'object' && 'oversample' in n && 'curve' in n);
    const isDynamicsCompressor = (n) => !!(
      n && typeof n === 'object' &&
      n.threshold && n.knee && n.ratio && n.attack && n.release
    );

    // Folia 播放图固定为：decks → 分轨 → ReplayGain → 均衡器 → 音效链 → 淡入淡出 → 音量 → Analyser → destination。
    // 真正播放链的 Analyser 上游必然包含均衡器（BiquadFilter）、音效链（WaveShaper）与动态压缩器；
    // 仅凭 fftSize=2048 会把其他模组创建的独立分析器也卷进来，所以必须同时核对上游拓扑签名。
    function isFoliaPlaybackAnalyser(analyser, ctx) {
      if (!analyser || analyser.context !== ctx) return false;
      if (typeof analyser.frequencyBinCount !== 'number') return false;
      if (analyser.fftSize !== 2048) return false;
      // Folia 建图时固定平滑系数 0.6；其他模组常用默认 0.8。
      if (typeof analyser.smoothingTimeConstant === 'number' &&
          Math.abs(analyser.smoothingTimeConstant - 0.6) > 0.02) return false;

      const first = incomingEdges.get(analyser);
      if (!first || !first.size) return false;
      const seen = new Set([analyser]);
      const queue = [];
      for (const src of first) {
        if (!seen.has(src)) { seen.add(src); queue.push(src); }
      }
      let hasFilter = false;
      let hasShaper = false;
      let hasCompressor = false;
      for (let scanned = 0; queue.length && scanned < 512; scanned += 1) {
        const node = queue.shift();
        if (isBiquadFilter(node)) hasFilter = true;
        if (isWaveShaper(node)) hasShaper = true;
        if (isDynamicsCompressor(node)) hasCompressor = true;
        if (hasFilter && hasShaper && hasCompressor) return true;
        const ins = incomingEdges.get(node);
        if (!ins) continue;
        for (const prev of ins) {
          if (!seen.has(prev)) { seen.add(prev); queue.push(prev); }
        }
      }
      return false;
    }

    function ensureRecord(ctx) {
      let rec = audio.ctxMap.get(ctx);
      if (!rec) {
        rec = {
          ctx, setupStarted: false, failed: false, node: null,
          dryGain: null, wetGain: null,
          dryLinked: false, wetGainLinked: false, wetLinked: false,
          analysers: new Set(), modes: new Map(), timer: null,
        };
        audio.ctxMap.set(ctx, rec);
        audio.records.add(rec);
      }
      return rec;
    }

    const ctxNow = (rec) => {
      try {
        const t = rec.ctx.currentTime;
        return typeof t === 'number' && isFinite(t) ? t : 0;
      } catch (_) { return 0; }
    };

    // 从当前值平滑过渡到 target（先停在当前值再线性渐变，快速来回切也不会跳变）
    function rampParam(param, target, t) {
      try { param.cancelScheduledValues(t); } catch (_) { /* 忽略 */ }
      try {
        const cur = typeof param.value === 'number' && isFinite(param.value) ? param.value : target;
        param.setValueAtTime(cur, t);
        param.linearRampToValueAtTime(target, t + XFADE_S);
      } catch (_) {
        try { param.value = target; } catch (_) { /* 忽略 */ }
      }
    }

    function ensureGains(rec) {
      if (rec.dryGain && rec.wetGain) return;
      const dry = rec.ctx.createGain();
      const wet = rec.ctx.createGain();
      try { dry.gain.value = 1; } catch (_) { /* 忽略 */ }
      try { wet.gain.value = 0; } catch (_) { /* 忽略 */ }
      rec.dryGain = dry;
      rec.wetGain = wet;
    }

    // 断掉模组自己的干/湿支路（不触碰宿主对 analyser→destination 的意图）
    function disconnectIdleBranches(rec) {
      if (rec.node && rec.wetGain) { try { nativeDisconnect.call(rec.node, rec.wetGain); } catch (_) { /* 忽略 */ } }
      if (rec.node) { try { nativeDisconnect.call(rec.node); } catch (_) { /* 忽略 */ } }
      if (rec.wetGain) {
        try { nativeDisconnect.call(rec.wetGain); } catch (_) { /* 忽略 */ }
        try { rec.wetGain.gain.value = 0; } catch (_) { /* 忽略 */ }
      }
      if (rec.dryGain) {
        try { nativeDisconnect.call(rec.dryGain); } catch (_) { /* 忽略 */ }
        try { rec.dryGain.gain.value = 1; } catch (_) { /* 忽略 */ }
      }
      rec.dryLinked = false;
      rec.wetGainLinked = false;
      rec.wetLinked = false;
    }

    // 宿主断开某个 analyser 后：释放引用、拆除模组旁路，绝不把它重新接回 destination
    function releaseAnalyser(analyser, rec) {
      rec.analysers.delete(analyser);
      rec.modes.delete(analyser);
      if (rec.node) { try { nativeDisconnect.call(analyser, rec.node); } catch (_) { /* 本来就没接 */ } }
      if (rec.dryGain) { try { nativeDisconnect.call(analyser, rec.dryGain); } catch (_) { /* 本来就没接 */ } }
      if (!rec.analysers.size) {
        if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
        disconnectIdleBranches(rec);
      }
      notifyUi();
    }

    // 把一个仍在接管中的 analyser 收回到原生直连：Analyser → destination（零延迟、不经过 Worklet）
    function connectDirect(analyser, rec) {
      if (rec.node) { try { nativeDisconnect.call(analyser, rec.node); } catch (_) { /* 本来就没接 */ } }
      if (rec.dryGain) { try { nativeDisconnect.call(analyser, rec.dryGain); } catch (_) { /* 本来就没接 */ } }
      if (!rec.analysers.has(analyser)) {
        rec.modes.delete(analyser);
        return;
      }
      try { nativeConnect.call(analyser, rec.ctx.destination); } catch (_) { /* 忽略 */ }
      rec.modes.set(analyser, 'direct');
    }

    // 切换到变调（Wet）：把 analyser 接到 dryGain（从当前原声淡出）并接入 Worklet 支路（淡入）
    function engageWet(rec, analyser) {
      if (!rec.analysers.has(analyser)) return false;
      const node = rec.node;
      if (!node || rec.failed) return false;
      const mode = rec.modes.get(analyser) || 'direct';
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      try {
        ensureGains(rec);
        if (mode !== 'wet') {
          // 原直连 → 改走 dryGain：先接后断，避免瞬时断音
          if (!rec.dryLinked) {
            nativeConnect.call(rec.dryGain, rec.ctx.destination);
            rec.dryLinked = true;
          }
          nativeConnect.call(analyser, rec.dryGain);
          try { nativeDisconnect.call(analyser, rec.ctx.destination); } catch (_) { /* 忽略 */ }
          rec.dryGain.gain.value = 1;
        }
        // Worklet 输出支路：node → wetGain → destination（只接一次）
        if (!rec.wetGainLinked) {
          nativeConnect.call(rec.wetGain, rec.ctx.destination);
          rec.wetGainLinked = true;
        }
        nativeConnect.call(node, rec.wetGain);
        rec.wetLinked = true;
        nativeConnect.call(analyser, node);
      } catch (err) {
        log.warn('接入变调支路失败，保持原声直出', err);
        connectDirect(analyser, rec);
        return false;
      }
      rec.modes.set(analyser, 'wet');
      if (mode !== 'wet') {
        // 从原声重新进入变调：清空 Worklet 旧缓冲，并同步当前半音
        try { node.port.postMessage({ type: 'flush' }); } catch (_) { /* 忽略 */ }
        pushStateToRecord(rec);
      }
      const t = ctxNow(rec);
      rampParam(rec.dryGain.gain, 0, t);
      rampParam(rec.wetGain.gain, 1, t);
      notifyUi();
      return true;
    }

    // 切回原声：先交叉淡化回干声，淡化结束后再拆掉 Wet 支路（避免爆音与空洞）
    function engageDry(rec, analyser) {
      const mode = rec.modes.get(analyser) || 'direct';
      if (mode !== 'wet') return;
      if (!rec.dryGain || !rec.wetGain) { connectDirect(analyser, rec); return; }
      const t = ctxNow(rec);
      rampParam(rec.wetGain.gain, 0, t);
      rampParam(rec.dryGain.gain, 1, t);
      if (!rec.timer) {
        rec.timer = setTimeout(() => {
          rec.timer = null;
          if (disposed || rec.failed) return;
          if (wetWanted()) return; // 期间又切回变调：交给 engageWet 处理
          finishDry(rec);
          notifyUi();
        }, XFADE_S * 1000 + DRY_SETTLE_MS);
      }
    }

    // 淡化结束：仅把仍在接管的 Analyser 恢复为原生直连，再断开 Worklet 输出（不再被音频线程拉取 ⇒ 0 CPU）
    function finishDry(rec) {
      for (const analyser of [...rec.analysers]) {
        if (!rec.analysers.has(analyser)) continue;
        if (rec.dryGain) { try { nativeDisconnect.call(analyser, rec.dryGain); } catch (_) { /* 忽略 */ } }
        if (rec.node) { try { nativeDisconnect.call(analyser, rec.node); } catch (_) { /* 忽略 */ } }
        try { nativeConnect.call(analyser, rec.ctx.destination); } catch (_) { /* 忽略 */ }
        rec.modes.set(analyser, 'direct');
      }
      disconnectIdleBranches(rec);
    }

    function teardownRecord(rec) {
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      for (const analyser of [...rec.analysers]) {
        if (rec.node) { try { nativeDisconnect.call(analyser, rec.node); } catch (_) { /* 忽略 */ } }
        if (rec.dryGain) { try { nativeDisconnect.call(analyser, rec.dryGain); } catch (_) { /* 忽略 */ } }
        try { nativeConnect.call(analyser, rec.ctx.destination); } catch (_) { /* 忽略 */ }
      }
      rec.analysers.clear();
      rec.modes.clear();
      if (rec.wetGain) { try { nativeDisconnect.call(rec.wetGain); } catch (_) { /* 忽略 */ } }
      if (rec.dryGain) { try { nativeDisconnect.call(rec.dryGain); } catch (_) { /* 忽略 */ } }
      rec.dryGain = null;
      rec.wetGain = null;
      rec.dryLinked = false;
      rec.wetGainLinked = false;
      rec.wetLinked = false;
      if (rec.node) {
        rec.node.onprocessorerror = null;
        try { nativeDisconnect.call(rec.node); } catch (_) { /* 忽略 */ }
        rec.node.port.onmessage = null;
        rec.node = null;
        audio.nodes = Math.max(0, audio.nodes - 1);
      }
    }

    async function ensureWorklet(rec) {
      if (rec.setupStarted) return;
      rec.setupStarted = true;
      try {
        if (!rec.ctx.audioWorklet) throw new Error('AudioWorklet 不可用');
        await rec.ctx.audioWorklet.addModule(getWorkletUrl());
        if (disposed || rec.failed) return;
        const node = new window.AudioWorkletNode(rec.ctx, PITCH_PROCESSOR_NAME, {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
          channelInterpretation: 'speakers',
        });
        node.onprocessorerror = (event) => {
          log.error('变调 Worklet 运行出错，已恢复原声直通', event);
          rec.failed = true;
          audio.failed = true;
          teardownRecord(rec);
          notifyUi();
        };
        rec.node = node;
        audio.nodes += 1;
        if (!wetWanted()) {
          // 模块加载期间用户已切回原调 / 关闭：保持原声直出，不接入（节点留待下次变调时复用）
          log.info('变调 Worklet 已就绪（原调原声直出，暂不接入）');
          notifyUi();
          return;
        }
        for (const analyser of [...rec.analysers]) engageWet(rec, analyser);
        log.info('已接入播放音频图（末级注入）');
        notifyUi();
      } catch (err) {
        rec.failed = true;
        audio.failed = true;
        log.error('变调 Worklet 加载失败，保持原声直通', err);
        notifyUi();
      }
    }

    // 状态变化时重排路由：wetWanted=false 一律回 Dry；true 则接入（必要时先按需创建 Worklet）
    function applyRouting() {
      if (disposed) return;
      const wet = wetWanted();
      for (const rec of [...audio.records]) {
        if (rec.failed) continue;
        if (wet) {
          if (!rec.analysers.size) continue;
          if (rec.node) {
            for (const a of [...rec.analysers]) engageWet(rec, a);
          } else if (!rec.setupStarted) {
            void ensureWorklet(rec);
          }
        } else {
          for (const a of [...rec.analysers]) engageDry(rec, a);
        }
      }
    }
    applyAudioRouting = applyRouting;

    const isValidOutputIndex = (node, value) => {
      const count = node && typeof node.numberOfOutputs === 'number' && Number.isFinite(node.numberOfOutputs) && node.numberOfOutputs >= 0
        ? node.numberOfOutputs : null;
      if (count === null) return null; // 无法预判时交给原生调用决定
      return toPortIndex(value) < count;
    };
    const isValidInputIndex = (node, value) => {
      const count = node && typeof node.numberOfInputs === 'number' && Number.isFinite(node.numberOfInputs) && node.numberOfInputs >= 0
        ? node.numberOfInputs : null;
      if (count === null) return null;
      return toPortIndex(value) < count;
    };

    const patchedConnect = function connect(dest, ...rest) {
      try {
        const ctx = this && this.context;
        const output = rest.length >= 1 ? rest[0] : 0;
        const input = rest.length >= 2 ? rest[1] : 0;
        // 只接管 Folia 实际播放图末级的 Analyser → 它自己 context 的 destination
        if (
          dest && ctx && dest === ctx.destination &&
          isFoliaPlaybackAnalyser(this, ctx)
        ) {
          const rec = ensureRecord(ctx);
          audio.hooked = true;
          if (rec.failed) {
            const ret = nativeConnect.call(this, dest, ...rest);
            trackEdge(this, dest, output, input);
            return ret;
          }
          if (rec.analysers.has(this)) {
            // 已经在接管中的 analyser 被宿主重复 connect：不重复叠加直连，按当前路由同步
            // 端口参数无效时仍交给原生抛错，且不写入错误的边记录
            if (
              isValidOutputIndex(this, output) === false ||
              (rest.length >= 2 && isValidInputIndex(dest, input) === false)
            ) {
              return nativeConnect.call(this, dest, ...rest);
            }
            trackEdge(this, dest, output, input);
            const mode = rec.modes.get(this) || 'direct';
            if (wetWanted()) {
              if (rec.node) engageWet(rec, this);
              else if (!rec.setupStarted) void ensureWorklet(rec);
            } else if (mode === 'wet') {
              engageDry(rec, this);
            }
            return dest;
          }
          // 先保持 / 建立原声直连（零延迟）；只有需要变调时才切到 Worklet 支路
          const ret = nativeConnect.call(this, dest, ...rest);
          trackEdge(this, dest, output, input);
          rec.analysers.add(this);
          rec.modes.set(this, 'direct');
          if (wetWanted()) {
            if (rec.node) engageWet(rec, this);
            else if (!rec.setupStarted) void ensureWorklet(rec);
          }
          notifyUi();
          return ret;
        }
        const ret = nativeConnect.call(this, dest, ...rest);
        trackEdge(this, dest, output, input);
        return ret;
      } catch (err) {
        try { log.warn('音频图钩子异常，按原样连接', err); } catch (_) { /* 忽略 */ }
      }
      return nativeConnectRef.call(this, dest, ...rest);
    };

    const patchedDisconnect = function disconnect(...args) {
      const src = this;
      let kind = 'other';
      let target = null;
      let output;
      let input;
      if (!args.length) {
        kind = 'all';
      } else if (isPortSelector(args[0])) {
        kind = 'port';
        output = toPortIndex(args[0]);
      } else if (args[0] && typeof args[0] === 'object') {
        kind = 'target';
        target = args[0];
        if (args.length >= 2) output = toPortIndex(args[1]);
        if (args.length >= 3) input = toPortIndex(args[2]);
      } else {
        return nativeDisconnect.apply(src, args);
      }

      // 按端口断开（含 disconnect(dest, output[, input])）先核对输出口是否有效：
      // 无效端口必须原样交给原生调用抛错，绝不能提前改记录或拆掉已有音频路径。
      const outputSpecified = kind === 'port' || (kind === 'target' && args.length >= 2);
      if (outputSpecified) {
        if (isValidOutputIndex(src, output) === false) {
          return nativeDisconnect.apply(src, args);
        }
        if (kind === 'target' && args.length >= 3 && isValidInputIndex(target, input) === false) {
          return nativeDisconnect.apply(src, args);
        }
      }

      const ctx = src && src.context;
      const rec = ctx && audio.ctxMap.get(ctx);
      if (rec && rec.analysers.has(src)) {
        const mode = rec.modes.get(src) || 'direct';
        if (kind === 'all' || kind === 'port') {
          // 无参 / 有效输出口断开：先让原生完成断开；失败则保持全部状态与记录不变
          const ret = nativeDisconnect.apply(src, args);
          if (kind === 'all') untrackAllOutgoing(src);
          else untrackOutput(src, output);
          if (!hasEdge(src, ctx.destination)) releaseAnalyser(src, rec);
          return ret;
        }
        if (target === ctx.destination) {
          if (mode === 'direct') {
            // Dry：宿主直连真实存在，按原生语义断开对应边
            const ret = nativeDisconnect.apply(src, args);
            untrackEdge(src, target, output, input);
            if (!hasEdge(src, ctx.destination)) releaseAnalyser(src, rec);
            return ret;
          }
          // Wet：宿主路径已被模组改接到 dryGain / Worklet，原生 destination 边不存在；
          // 先确认记录里确有宿主想断开的那条边（否则应交回原生抛 InvalidAccessError），
          // 再按宿主意图移除对应记录并释放接管、拆掉模组旁路（保留其它无关连接）。
          if (!hasTrackedEdge(src, target, output, input)) {
            return nativeDisconnect.apply(src, args);
          }
          untrackEdge(src, target, output, input);
          if (!hasEdge(src, ctx.destination)) {
            releaseAnalyser(src, rec);
          } else {
            applyRouting();
            notifyUi();
          }
          return undefined;
        }
        // 断开 analyser 到其它节点的边：与普通节点一致，原生成功后更新对应边
        const ret = nativeDisconnect.apply(src, args);
        untrackEdge(src, target, output, input);
        return ret;
      }

      // 普通节点：只在原生调用成功后更新对应的边；失败时异常原样上抛，记录不变
      const ret = nativeDisconnect.apply(src, args);
      if (kind === 'all') untrackAllOutgoing(src);
      else if (kind === 'port') untrackOutput(src, output);
      else if (kind === 'target') untrackEdge(src, target, output, input);
      return ret;
    };

    proto.connect = patchedConnect;
    proto.disconnect = patchedDisconnect;
    nativeConnectRef = nativeConnect;
    log.info('音频图钩子已安装');

    return () => {
      disposed = true;
      try { if (proto.connect === patchedConnect) proto.connect = nativeConnect; } catch (_) { /* 忽略 */ }
      try { if (proto.disconnect === patchedDisconnect) proto.disconnect = nativeDisconnect; } catch (_) { /* 忽略 */ }
      for (const rec of [...audio.records]) teardownRecord(rec);
      audio.records.clear();
      audio.hooked = false;
      audio.nodes = 0;
      if (workletUrl) {
        try { URL.revokeObjectURL(workletUrl); } catch (_) { /* 忽略 */ }
        workletUrl = null;
      }
    };
  }

  // ---------------------------------------------------------------- AI 伴奏：联动原生分轨调音台
  // 原理：Folia 原生分轨调音台用 folia-stem-mixer Worklet 混四轨（鼓、贝斯、其他、人声），主线程通过
  // node.port.postMessage({type:'gains', gains:[鼓,贝斯,其他,人声]}) 下发强度，人声设 0 即"去掉人声 = 伴奏"。
  // 模组不复制模型，只在 MessagePort.prototype.postMessage 上做一层旁路：
  //   · 结合原生分轨特有的 'chunk' / 'play' 流量与该端口自己发过的 'gains' 确认分轨端口；
  //   · 每个已确认端口单独保存自己的原始四轨强度；未取得原值前不调整、不写入猜测值；
  //   · 伴奏开启时，把该端口原生下发的 gains 第 4 项（人声）改成 0 再转发；关闭 / 卸载时逐端口还回各自原值；
  //   · 原生 UI 之后再怎么调滑块都会被同一层改写，不会冲掉伴奏状态。
  // 找不到原生分轨调音台（未打开过 / 没 GPU）时什么都不做，随时可退回原样。
  function installStemLink() {
    if (!isMain || typeof window === 'undefined' || typeof MessagePort !== 'function') {
      return () => {};
    }
    const portProto = MessagePort.prototype;
    const origPost = portProto.postMessage;
    if (typeof origPost !== 'function') return () => {};

    ai.hooked = true;
    const seenGains = new WeakMap(); // 端口确认前先记下它发过的四轨 gains
    const seenStem = new WeakSet();  // 端口确认前先记下它是否发过分轨 chunk / play 流量

    const sameGains = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && b.length === 4 && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    // A/B 旁路时临时还原原唱人声（听原曲原样），关闭后回到伴奏状态
    const effective = (g) => [g[0], g[1], g[2], state.accompaniment && !ab.on ? 0 : g[3]];
    const readGains = (msg) => {
      if (!msg || msg.type !== 'gains' || !Array.isArray(msg.gains) || msg.gains.length !== 4) return null;
      const g = msg.gains;
      if (!g.every((v) => typeof v === 'number' && isFinite(v))) return null;
      return g.slice(0, 4);
    };
    const isStemTraffic = (msg) => (
      (msg.type === 'chunk' && Array.isArray(msg.data) && msg.data.length === 8) ||
      (msg.type === 'play' && typeof msg.position === 'number' && typeof msg.at === 'number' &&
        typeof msg.speed === 'number' && typeof msg.seq === 'number')
    );

    // 把当前应有的强度同步给某个已确认端口；只使用该端口自己保存的原始增益，未取得原值前绝不下发猜测值
    const syncPort = (port) => {
      const entry = ai.ports.get(port);
      if (!entry || !entry.nativeGains) return;
      const eff = effective(entry.nativeGains);
      if (sameGains(entry.appliedGains, eff)) return;
      const copy = eff.slice(0, 4);
      origPost.call(port, { type: 'gains', gains: copy });
      entry.appliedGains = copy;
      ai.lastApplied = copy.slice(0, 4);
    };

    const patchedPost = function postMessage(message, ...rest) {
      let msg = message;
      try {
        if (msg && typeof msg === 'object') {
          if (isStemTraffic(msg)) {
            const known = ai.ports.get(this);
            if (!known) {
              seenStem.add(this);
              const remembered = seenGains.get(this);
              if (!remembered) {
                // 只有分轨消息形状、尚未取得该端口自己的原生 gains：仅记为候选，不调整也不额外下发
                return origPost.call(this, msg, ...rest);
              }
              // 先见过 gains、后见到 play/chunk：先成功转发分轨流量，再确认端口并同步伴奏增益
              const ret = origPost.call(this, msg, ...rest);
              const native = remembered.slice(0, 4);
              ai.ports.set(this, { nativeGains: native, appliedGains: native });
              ai.lastNativeGains = native;
              if (state.accompaniment) {
                try { syncPort(this); } catch (_) { /* 单个端口同步失败不影响转发 */ }
                try { log.info('已检测到原生分轨调音台，AI 伴奏已联动'); } catch (_) { /* 忽略 */ }
              } else {
                try { log.info('已检测到原生分轨调音台'); } catch (_) { /* 忽略 */ }
              }
              try { notifyUi(); } catch (_) { /* 忽略 */ }
              return ret;
            }
            const ret = origPost.call(this, msg, ...rest);
            if (state.accompaniment) {
              try { syncPort(this); } catch (_) { /* 单个端口同步失败不影响转发 */ }
            }
            return ret;
          }
          const g = readGains(msg);
          if (g) {
            const known = ai.ports.get(this);
            if (known) {
              // 已确认的分轨端口：先成功转发，再按端口保存原始增益与实际送达值
              const native = g.slice(0, 4);
              const eff = effective(native);
              const shouldRewrite = state.accompaniment && eff[3] !== native[3];
              const actual = shouldRewrite ? eff.slice(0, 4) : native;
              if (shouldRewrite) msg = { ...msg, gains: actual };
              const ret = origPost.call(this, msg, ...rest);
              known.nativeGains = native.slice(0, 4);
              known.appliedGains = actual.slice(0, 4);
              ai.lastNativeGains = native.slice(0, 4);
              ai.lastApplied = actual.slice(0, 4);
              return ret;
            }
            if (seenStem.has(this)) {
              // 先见过 chunk/play、后首次见到该端口自己的 gains：以此作为原始值确认端口
              const native = g.slice(0, 4);
              const eff = effective(native);
              const shouldRewrite = state.accompaniment && eff[3] !== native[3];
              const actual = shouldRewrite ? eff.slice(0, 4) : native;
              if (shouldRewrite) msg = { ...msg, gains: actual };
              const ret = origPost.call(this, msg, ...rest);
              seenGains.set(this, native.slice(0, 4));
              ai.ports.set(this, { nativeGains: native, appliedGains: actual.slice(0, 4) });
              ai.lastNativeGains = native;
              ai.lastApplied = actual.slice(0, 4);
              try { log.info(state.accompaniment ? '已检测到原生分轨调音台，AI 伴奏已联动' : '已检测到原生分轨调音台'); } catch (_) { /* 忽略 */ }
              try { notifyUi(); } catch (_) { /* 忽略 */ }
              return ret;
            }
            // 无关端口：先成功转发，再只记住它自己的 gains（不更新原生分轨状态、不接管、不额外回发）
            const remembered = g.slice(0, 4);
            const ret = origPost.call(this, msg, ...rest);
            seenGains.set(this, remembered);
            return ret;
          }
        }
      } catch (err) {
        try { log.warn('原生分轨联动拦截异常（按原样转发）', err); } catch (_) { /* 忽略 */ }
      }
      return origPost.call(this, message, ...rest);
    };

    try { portProto.postMessage = patchedPost; } catch (_) { /* 忽略 */ }
    log.info('原生分轨调音台联动钩子已安装');

    applyStemGains = () => {
      if (disposed) return;
      for (const port of [...ai.ports.keys()]) {
        try { syncPort(port); } catch (_) { /* 单个端口异常不影响其它 */ }
      }
    };

    return () => {
      try { if (portProto.postMessage === patchedPost) portProto.postMessage = origPost; } catch (_) { /* 忽略 */ }
      // 卸载 / 停用模组时：每个已确认端口分别还回它自己的原始强度；未取得原值 / 未确认的端口不发任何消息
      for (const [port, entry] of [...ai.ports]) {
        try {
          if (!entry.nativeGains || !entry.appliedGains) continue;
          if (!sameGains(entry.appliedGains, entry.nativeGains)) {
            origPost.call(port, { type: 'gains', gains: entry.nativeGains.slice(0, 4) });
          }
        } catch (_) { /* 忽略 */ }
      }
      ai.ports.clear();
      ai.lastNativeGains = null;
      ai.lastApplied = null;
      ai.hooked = false;
      applyStemGains = () => {};
    };
  }

  // ---------------------------------------------------------------- 设置区（宿主持久化）
  function readFromSettings() {
    if (!settingsAccess) return;
    try {
      const values = settingsAccess.get();
      if (typeof values.enabled === 'boolean') state.enabled = values.enabled;
      if (typeof values.semitone === 'number') state.semitone = clampSemi(values.semitone);
      if (typeof values.accompaniment === 'boolean') state.accompaniment = values.accompaniment;
      if (typeof values.songMemory === 'boolean') state.songMemory = values.songMemory;
      if (typeof values.malePreset === 'number') state.malePreset = clampSemi(values.malePreset);
      if (typeof values.femalePreset === 'number') state.femalePreset = clampSemi(values.femalePreset);
    } catch (err) {
      log.warn('读取设置失败', err);
    }
  }

  function writeSetting(patch) {
    if (patch.semitone !== undefined) patch = { ...patch, semitone: clampSemi(patch.semitone) };
    if (patch.malePreset !== undefined) patch = { ...patch, malePreset: clampSemi(patch.malePreset) };
    if (patch.femalePreset !== undefined) patch = { ...patch, femalePreset: clampSemi(patch.femalePreset) };
    if (ab.on) ab.on = false; // 用户主动改设置时退出 A/B 旁路，避免"改了没反应"
    try {
      if (settingsAccess) settingsAccess.set(patch);
    } catch (err) {
      log.warn('写入设置失败', err);
    }
    if (patch.enabled !== undefined) state.enabled = !!patch.enabled;
    if (patch.semitone !== undefined) state.semitone = clampSemi(patch.semitone);
    if (patch.accompaniment !== undefined) state.accompaniment = !!patch.accompaniment;
    if (patch.malePreset !== undefined) state.malePreset = clampSemi(patch.malePreset);
    if (patch.femalePreset !== undefined) state.femalePreset = clampSemi(patch.femalePreset);
    applyAudioState();
    notifyUi();
  }

  // ---------------------------------------------------------------- 按歌曲记住（v1.3）
  // 歌曲身份：优先 source + id（id 仅在其 source 内唯一）；没有 id 时用 source + 标题 + 歌手（归一化）。
  // ref 只在一个会话内有效，不能做 key（依据 FoliumSong 文档）。
  const normSongText = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const songKeyOf = (song) => {
    if (!song || typeof song !== 'object') return null;
    const src = song.source == null || song.source === '' ? '-' : String(song.source);
    const id = song.id == null ? '' : String(song.id).trim();
    let key;
    if (id) {
      key = `i|${src}|${id}`;
    } else {
      const title = normSongText(song.title);
      const artist = normSongText(song.artist);
      if (!title && !artist) return null;
      key = `t|${src}|${title}|${artist}`;
    }
    return key.length > 300 ? key.slice(0, 300) : key;
  };

  const songMemStore = () => {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; }
  };

  /** 规范化单条记忆（读取 / 导入共用）；坏条目返回 null；保留可选 n/ar/p */
  function normalizeMemRecord(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    if (typeof v.s !== 'number' || !isFinite(v.s)) return null;
    const rec = { s: clampSemi(v.s), a: v.a ? 1 : 0, t: Number.isFinite(Number(v.t)) ? Number(v.t) : 0 };
    if (typeof v.n === 'string' && v.n.trim()) rec.n = v.n.trim().slice(0, 120);
    if (typeof v.ar === 'string' && v.ar.trim()) rec.ar = v.ar.trim().slice(0, 80);
    if (v.p && typeof v.p === 'object' && !Array.isArray(v.p) && typeof v.p.s === 'number' && isFinite(v.p.s)) {
      const ps = clampSemi(v.p.s);
      const pa = v.p.a ? 1 : 0;
      if (ps !== rec.s || pa !== rec.a) rec.p = { s: ps, a: pa };
    }
    return rec;
  }

  /** 从 localStorage 读入记忆表；坏数据 / 坏条目直接丢弃，不抛错 */
  function loadSongMemory() {
    songMem.map = {};
    try {
      const raw = songMemStore() && songMemStore().getItem(SONG_MEM_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || data.v !== SONG_MEM_VERSION || !data.songs || typeof data.songs !== 'object' || Array.isArray(data.songs)) return;
      for (const [k, v] of Object.entries(data.songs)) {
        if (typeof k !== 'string' || !k || k.length > 300) continue;
        const rec = normalizeMemRecord(v);
        if (rec) songMem.map[k] = rec;
      }
    } catch (err) {
      log.warn('读取歌曲记忆失败（忽略，按无记忆处理）', err);
      songMem.map = {};
    }
  }

  /** 写回 localStorage；immediate=false 时 250 ms 防抖（拖滑块不会每像素写一次） */
  function persistSongMemory(immediate) {
    if (immediate) {
      if (songMem.timer) { try { clearTimeout(songMem.timer); } catch (_) { /* 忽略 */ } songMem.timer = 0; }
    } else if (songMem.timer) {
      return;
    }
    const write = () => {
      songMem.timer = 0;
      try {
        const store = songMemStore();
        if (!store) return;
        store.setItem(SONG_MEM_KEY, JSON.stringify({ v: SONG_MEM_VERSION, songs: songMem.map }));
      } catch (err) { log.warn('保存歌曲记忆失败（忽略）', err); }
    };
    if (immediate) write();
    else songMem.timer = setTimeout(write, SONG_MEM_DEBOUNCE_MS);
  }

  /** 超过 SONG_MEM_MAX 条时淘汰最久没动过的（t 最小） */
  function trimSongMemory() {
    const keys = Object.keys(songMem.map);
    if (keys.length <= SONG_MEM_MAX) return;
    keys.sort((a, b) => (songMem.map[a].t || 0) - (songMem.map[b].t || 0));
    for (const k of keys.slice(0, keys.length - SONG_MEM_MAX)) delete songMem.map[k];
  }

  /** 把当前半音 + 伴奏记给当前歌曲（只在用户真的改了值、且不是恢复流程时调用）；同时记下歌名/歌手与「上一次的值」供记忆库/撤销试调用 */
  function saveCurrentSongMemory() {
    if (!songMem.curKey) return;
    const prev = songMem.map[songMem.curKey];
    const cur = songMem.cur;
    const nextS = state.semitone;
    const nextA = state.accompaniment ? 1 : 0;
    const rec = { s: nextS, a: nextA, t: Date.now() };
    const title = cur && typeof cur.title === 'string' ? cur.title.trim().slice(0, 120) : '';
    const artist = cur && typeof cur.artist === 'string' ? cur.artist.trim().slice(0, 80) : '';
    if (title) rec.n = title; else if (prev && prev.n) rec.n = prev.n;
    if (artist) rec.ar = artist; else if (prev && prev.ar) rec.ar = prev.ar;
    if (prev) {
      if (prev.s !== nextS || prev.a !== nextA) rec.p = { s: prev.s, a: prev.a };
      else if (prev.p) rec.p = prev.p;
    }
    songMem.map[songMem.curKey] = rec;
    trimSongMemory();
    persistSongMemory(false);
  }

  /** 状态每次 apply 后调用：检测半音 / 伴奏是否真的变了 → 记给当前歌曲；恢复流程与切歌继承不算「改过」 */
  function noteSongMemoryState() {
    if (songMem.applying) {
      songMem.lastS = state.semitone;
      songMem.lastA = state.accompaniment;
      return;
    }
    const changed = state.semitone !== songMem.lastS || state.accompaniment !== songMem.lastA;
    songMem.lastS = state.semitone;
    songMem.lastA = state.accompaniment;
    if (changed && state.songMemory && songMem.curKey) saveCurrentSongMemory();
  }

  /** 删除当前歌曲的记忆（当前状态不动）；返回是否确实删了一条 */
  function forgetCurrentSong() {
    if (!songMem.curKey) {
      toast('当前没有正在播放的歌曲');
      return false;
    }
    const had = Object.prototype.hasOwnProperty.call(songMem.map, songMem.curKey);
    delete songMem.map[songMem.curKey];
    persistSongMemory(true);
    notifyUi();
    toast(had ? '已忘记本曲的变调记忆' : '本曲还没有记忆');
    return had;
  }

  /** 把当前状态设置成某条记忆（不写记忆、不刷新 t）；返回是否真的改了状态 */
  function applyRemembered(rec) {
    const nextS = clampSemi(rec.s);
    const nextA = !!rec.a;
    if (nextS === state.semitone && nextA === state.accompaniment) return false;
    songMem.applying = true;
    try {
      state.semitone = nextS;
      state.accompaniment = nextA;
      try { if (settingsAccess) settingsAccess.set({ semitone: nextS, accompaniment: nextA }); } catch (err) { log.warn('写入设置失败', err); }
      state.semitone = nextS;
      state.accompaniment = nextA;
      applyAudioState();
    } finally {
      songMem.applying = false;
      songMem.lastS = state.semitone;
      songMem.lastA = state.accompaniment;
    }
    return true;
  }

  /** 切歌（playback.songChanged）或启动补读（playback.getState）时调用：有记忆就恢复，没记忆沿用当前、不写入 */
  function handleSongChanged(song) {
    const next = song && typeof song === 'object' ? song : null;
    const key = songKeyOf(next);
    if (key && key === songMem.curKey && songMem.cur) {
      songMem.cur = next; // 同一首歌重复触发：只刷新歌曲对象，不重复恢复
      return;
    }
    const bypassCleared = ab.on;
    ab.on = false; // 切歌后退出 A/B 旁路，避免以为恢复没生效
    songMem.cur = next;
    songMem.curKey = key;
    songMem.lastS = state.semitone;
    songMem.lastA = state.accompaniment;
    let needRoute = bypassCleared;
    if (key && state.songMemory) {
      const rec = songMem.map[key];
      if (rec) {
        // 老记录没有歌名/歌手：顺手补上（不刷新 t）
        if (next) {
          let touched = false;
          if (!rec.n && typeof next.title === 'string' && next.title.trim()) { rec.n = next.title.trim().slice(0, 120); touched = true; }
          if (!rec.ar && typeof next.artist === 'string' && next.artist.trim()) { rec.ar = next.artist.trim().slice(0, 80); touched = true; }
          if (touched) persistSongMemory(false);
        }
        const nextS = clampSemi(rec.s);
        const nextA = !!rec.a;
        if (nextS !== state.semitone || nextA !== state.accompaniment) {
          applyRemembered(rec);
          needRoute = false; // applyRemembered 里已 applyAudioState
          toast(`已恢复本曲记忆：${memSummary(rec)}`);
        }
      }
    }
    if (needRoute) applyAudioState();
    notifyUi();
  }

  // ---------------------------------------------------------------- 一键回到本曲记忆 / 撤销试调（v1.4）
  // 规则：
  //   · 当前状态与该曲记忆不一致（例如被队列套用/导入改了记录、或正在 A/B 旁路）→ 回到记忆记录的值；
  //   · 否则若记着「上一次的值 p」（用户反复试调留下的前一档）→ 撤销刚才的试调，回到上一次的值（记录里的 p 与当前值互换，再按可切回）。
  function restoreCurrentSongMemory() {
    if (!songMem.curKey) { toast('当前没有正在播放的歌曲'); return false; }
    const rec = songMem.map[songMem.curKey];
    if (!rec) { toast('本曲还没有记忆'); return false; }
    if (ab.on) {
      ab.on = false;
      applyAudioState();
      notifyUi();
      toast(`已退出 A/B 旁路，回到本曲记忆：${memSummary(rec)}`);
      return true;
    }
    const curA = state.accompaniment ? 1 : 0;
    if (rec.s !== state.semitone || rec.a !== curA) {
      applyRemembered(rec);
      notifyUi();
      toast(`已回到本曲记忆：${memSummary(rec)}`);
      return true;
    }
    const p = rec.p;
    if (!p || (p.s === rec.s && !!p.a === !!rec.a)) {
      toast('本曲已是记住的设置，没有更早的试调可撤销');
      return false;
    }
    const prevRec = normalizeMemRecord({ ...rec, s: p.s, a: p.a, t: Date.now(), p: { s: rec.s, a: rec.a } });
    songMem.map[songMem.curKey] = prevRec;
    songMem.applying = true;
    try {
      state.semitone = prevRec.s;
      state.accompaniment = !!prevRec.a;
      try { if (settingsAccess) settingsAccess.set({ semitone: prevRec.s, accompaniment: !!prevRec.a }); } catch (err) { log.warn('写入设置失败', err); }
      state.semitone = prevRec.s;
      state.accompaniment = !!prevRec.a;
      applyAudioState();
    } finally {
      songMem.applying = false;
      songMem.lastS = state.semitone;
      songMem.lastA = state.accompaniment;
    }
    persistSongMemory(true);
    notifyUi();
    toast(`已撤销试调：回到上一次的 ${memSummary(prevRec)}（再按可切回）`);
    return true;
  }

  // ---------------------------------------------------------------- A/B 原调旁路（v1.4）
  function setBypass(on) {
    const next = !!on;
    if (ab.on === next) return;
    ab.on = next;
    applyAudioState();
    notifyUi();
  }
  const toggleBypass = () => {
    setBypass(!ab.on);
    toast(ab.on ? 'A/B 原调旁路：开（临时听原声原调，不改记忆与设置）' : 'A/B 原调旁路：关（回到当前设置）');
    return ab.on ? 'A/B 原调旁路' : statusText();
  };

  // ---------------------------------------------------------------- 记忆库：列表 / 搜索 / 删除 / 清空 / 导出 / 导入（v1.4）
  const SOURCE_LABELS = { netease: '网易云', qq: 'QQ音乐', qqmusic: 'QQ音乐', kugou: '酷狗', kuwo: '酷我', migu: '咪咕', local: '本地文件', navidrome: 'Navidrome', bilibili: '哔哩哔哩' };
  const sourceLabel = (src) => SOURCE_LABELS[String(src || '').toLowerCase()] || (src ? String(src) : '');
  const recordKeyParts = (key) => {
    const parts = String(key || '').split('|');
    if (parts[0] === 'i') return { kind: 'i', source: parts[1] || '', id: parts[2] || '' };
    if (parts[0] === 't') return { kind: 't', source: parts[1] || '', title: parts[2] || '', artist: parts[3] || '' };
    return { kind: '', source: '', id: '', title: '', artist: '' };
  };
  const recordDisplayName = (key, rec) => {
    if (rec && rec.n) return rec.n;
    const p = recordKeyParts(key);
    if (p.kind === 't' && p.title) return p.title;
    if (p.kind === 'i' && p.id) return `歌曲 ${p.id}`;
    return String(key || '未知歌曲');
  };
  const recordDisplaySub = (key, rec) => {
    const p = recordKeyParts(key);
    const bits = [];
    if (rec && rec.ar) bits.push(rec.ar);
    else if (p.kind === 't' && p.artist) bits.push(p.artist);
    if (p.source) bits.push(sourceLabel(p.source));
    return bits.join(' · ');
  };

  /** 记忆库：删除单条（不改变当前状态） */
  function deleteSongMemoryKey(key) {
    if (!Object.prototype.hasOwnProperty.call(songMem.map, key)) return false;
    const name = recordDisplayName(key, songMem.map[key]);
    delete songMem.map[key];
    persistSongMemory(true);
    notifyUi();
    toast(`已从记忆库删除：${name}`);
    return true;
  }

  /** 记忆库：清空全部（不改变当前状态；当前歌曲之后改值会重新记） */
  function clearAllSongMemory() {
    const n = Object.keys(songMem.map).length;
    songMem.map = {};
    persistSongMemory(true);
    notifyUi();
    toast(n ? `已清空全部歌曲记忆（${n} 首）` : '记忆库本来就是空的');
    return n;
  }

  /** 导出内容（JSON 文本；结构兼容 localStorage 的 { v:1, songs } 便于读写与备份） */
  function buildMemoryExport() {
    return JSON.stringify({ v: SONG_MEM_VERSION, app: 'real-time-pitch', exportedAt: new Date().toISOString(), songs: songMem.map }, null, 2);
  }

  /** 导入记忆 JSON 文本：与本地合并——没有的加入；同 key 以 t 较新的一份为准；返回统计 */
  function importSongMemoryText(text) {
    let data;
    try { data = JSON.parse(String(text)); } catch (_) { toast('导入失败：不是有效的 JSON 文件'); return { ok: false, reason: 'json' }; }
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.v !== SONG_MEM_VERSION || !data.songs || typeof data.songs !== 'object' || Array.isArray(data.songs)) {
      toast('导入失败：不是「实时变调」导出的歌曲记忆文件');
      return { ok: false, reason: 'format' };
    }
    const entries = Object.entries(data.songs);
    if (entries.length > 20000) entries.length = 20000;
    let added = 0, updated = 0, kept = 0, skipped = 0;
    for (const [k, v] of entries) {
      if (typeof k !== 'string' || !k || k.length > 300) { skipped += 1; continue; }
      const rec = normalizeMemRecord(v);
      if (!rec) { skipped += 1; continue; }
      const prev = songMem.map[k];
      if (!prev) { songMem.map[k] = rec; added += 1; }
      else if ((rec.t || 0) > (prev.t || 0)) { songMem.map[k] = rec; updated += 1; }
      else { kept += 1; }
    }
    trimSongMemory();
    persistSongMemory(true);
    notifyUi();
    toast(`导入完成：新增 ${added} · 更新 ${updated} · 保留本地 ${kept}${skipped ? ` · 忽略无效 ${skipped}` : ''}`);
    return { ok: true, added, updated, kept, skipped };
  }

  /** 触发浏览器/Electron 下载一份记忆 JSON（文件名带日期时间） */
  function exportSongMemoryFile(doc) {
    try {
      const json = buildMemoryExport();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const name = `folia-rtp-song-memory-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
      const a = doc.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) { /* 忽略 */ } }, 10000);
      toast(`已导出 ${Object.keys(songMem.map).length} 首歌曲的记忆：${name}`);
      return name;
    } catch (err) {
      log.warn('导出歌曲记忆失败', err);
      toast('导出失败：无法生成文件');
      return null;
    }
  }

  /** 读取当前播放队列的全部歌曲（分页读，版本变化自动重来；最多读 5000 首） */
  function readQueueAll() {
    try {
      const pb = folium.playback;
      if (!pb || typeof pb.getQueue !== 'function') return { ok: false, reason: 'unsupported', songs: [] };
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const head = pb.getQueue({ offset: 0, limit: 1 });
        if (!head || typeof head !== 'object') return { ok: false, reason: 'unsupported', songs: [] };
        const length = Math.max(0, Math.min(5000, Number(head.length) || 0));
        if (!length) return { ok: true, songs: [], length: 0, kind: head.kind || 'queue' };
        const version = head.version;
        const songs = [];
        let stale = false;
        let offset = 0;
        while (offset < length) {
          const page = pb.getQueue({ offset, limit: Math.min(500, length - offset) });
          if (!page || page.version !== version) { stale = true; break; }
          const items = Array.isArray(page.items) ? page.items : [];
          if (!items.length) break;
          for (const it of items) { if (it && it.song) songs.push(it.song); }
          offset += items.length;
        }
        if (!stale) return { ok: true, songs, length, kind: head.kind || 'queue' };
      }
      return { ok: false, reason: 'changed', songs: [] };
    } catch (err) {
      log.warn('读取播放队列失败', err);
      return { ok: false, reason: 'error', songs: [] };
    }
  }

  /** 把当前「半音 + AI 伴奏」写入播放队列里所有歌曲的记忆 */
  function applyCurrentToQueue() {
    const q = readQueueAll();
    if (!q.ok) {
      toast(q.reason === 'changed' ? '播放队列刚变化，请再执行一次' : q.reason === 'unsupported' ? '当前 Folia 不支持读取播放队列' : '读取播放队列失败');
      return null;
    }
    const byKey = new Map();
    for (const song of q.songs) {
      const k = songKeyOf(song);
      if (k && !byKey.has(k)) byKey.set(k, song);
    }
    if (!byKey.size) { toast('当前播放队列是空的'); return null; }
    const now = Date.now();
    const nextS = state.semitone;
    const nextA = state.accompaniment ? 1 : 0;
    let added = 0, updated = 0;
    for (const [k, song] of byKey) {
      const prev = songMem.map[k];
      const rec = { s: nextS, a: nextA, t: now };
      const title = song && typeof song.title === 'string' ? song.title.trim().slice(0, 120) : '';
      const artist = song && typeof song.artist === 'string' ? song.artist.trim().slice(0, 80) : '';
      if (title) rec.n = title; else if (prev && prev.n) rec.n = prev.n;
      if (artist) rec.ar = artist; else if (prev && prev.ar) rec.ar = prev.ar;
      if (prev) {
        if (prev.s !== nextS || prev.a !== nextA) rec.p = { s: prev.s, a: prev.a };
        else if (prev.p) rec.p = prev.p;
        updated += 1;
      } else {
        added += 1;
      }
      songMem.map[k] = rec;
    }
    trimSongMemory();
    persistSongMemory(true);
    notifyUi();
    toast(`已把「${memSummary({ s: nextS, a: nextA })}」套用到队列 ${byKey.size} 首歌（新增 ${added} · 更新 ${updated}）`);
    return { total: byKey.size, added, updated };
  }

  /** 删除播放队列里所有歌曲的记忆（其他歌曲不受影响） */
  function clearQueueMemory() {
    const q = readQueueAll();
    if (!q.ok) {
      toast(q.reason === 'changed' ? '播放队列刚变化，请再执行一次' : q.reason === 'unsupported' ? '当前 Folia 不支持读取播放队列' : '读取播放队列失败');
      return null;
    }
    const keys = new Set();
    for (const song of q.songs) { const k = songKeyOf(song); if (k) keys.add(k); }
    if (!keys.size) { toast('当前播放队列是空的'); return null; }
    let removed = 0;
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(songMem.map, k)) { delete songMem.map[k]; removed += 1; }
    }
    persistSongMemory(true);
    notifyUi();
    toast(removed ? `已清除队列中 ${removed} 首歌的记忆（队列共 ${keys.size} 首）` : '队列里的歌还没有记忆');
    return { total: keys.size, removed };
  }

  if (isMain) {
    loadSongMemory();
  }

  if (isMain) {
    try {
      const section = folium.registries.settingsSections.register({
        id: 'general',
        label: { 'zh-CN': '实时变调', en: 'Real-time Pitch' },
        description: { 'zh-CN': '实时升降调（±12 半音，不变速），原调时原声直出（零延迟）；「AI 伴奏」可一键联动原生分轨调音台把人声静音；「按歌曲记住」为每首歌记住上次的半音与伴奏，并带记忆库（搜索 / 删除 / 清空 / 导出 / 导入）、撤销试调、A/B 原调旁路、队列统调与进度条滚轮调半音；「转男调 / 转女调」预设值与对应快捷键命令可自定义。与均衡器、音效链、分轨调音台同时使用互不冲突，无需任何权限。', en: 'Real-time pitch shifting (±12 semitones, no speed change) with zero-latency dry passthrough at 0. AI Accompaniment links the native stem mixer to mute vocals; per-song memory; gender presets and global-shortcut commands are customizable. Compatible with EQ, effects chain and stem mixer; requires no permissions.' },
        settings: [
          {
            key: 'enabled',
            type: 'boolean',
            label: { 'zh-CN': '启用实时变调', en: 'Enable real-time pitch' },
            description: { 'zh-CN': '关闭后原声直出（零延迟，不经过变调处理）', en: 'When off, audio passes through dry (zero latency).' },
            defaultValue: true,
          },
          {
            key: 'semitone',
            type: 'number',
            label: { 'zh-CN': '变调（半音）', en: 'Pitch (semitones)' },
            description: { 'zh-CN': '−12 ~ +12 半音，0 = 原声直出（零延迟）；步进 1 半音', en: '−12 to +12 semitones; 0 = dry passthrough (zero latency); step 1' },
            min: MIN_SEMITONE,
            max: MAX_SEMITONE,
            step: 1,
            defaultValue: 0,
          },
          {
            key: 'accompaniment',
            type: 'boolean',
            label: { 'zh-CN': 'AI 伴奏（联动原生分轨调音台）', en: 'AI Accompaniment (native stem mixer)' },
            description: { 'zh-CN': '开启后自动把原生分轨调音台的人声轨（第 4 轨）拉到 0，鼓 / 贝斯 / 其他保持原生设置；需 WebGPU 可用，并先在音效器打开「分轨调音台」播放', en: 'Mutes the vocal stem (track 4) in the native stem mixer while keeping drums/bass/other at their native levels; requires WebGPU and the Stem Mixer enabled in Effects.' },
            defaultValue: false,
          },
          {
            key: 'songMemory',
            type: 'boolean',
            label: { 'zh-CN': '按歌曲记住', en: 'Remember per song' },
            description: { 'zh-CN': '每首歌自动记住上次为它调的变调与 AI 伴奏，下次播放自动恢复；没记录的歌沿用当前设置', en: 'Remembers the pitch and AI Accompaniment for each song and restores them next time; songs without a record use the current settings.' },
            defaultValue: true,
          },
          {
            key: 'malePreset',
            type: 'number',
            label: { 'zh-CN': '转男调预设（半音）', en: 'Male preset (semitones)' },
            description: { 'zh-CN': '面板「转男调」按钮与命令「变调：转男调（预设）」使用的半音值，默认 −8；一般填负数，可在面板上直接微调', en: 'Semitone value used by the “To Male” button and the “Pitch: To Male (preset)” command; default −8. Usually negative; can also be adjusted in the panel.' },
            min: MIN_SEMITONE,
            max: MAX_SEMITONE,
            step: 1,
            defaultValue: MALE_PRESET_SEMITONE,
          },
          {
            key: 'femalePreset',
            type: 'number',
            label: { 'zh-CN': '转女调预设（半音）', en: 'Female preset (semitones)' },
            description: { 'zh-CN': '面板「转女调」按钮与命令「变调：转女调（预设）」使用的半音值，默认 +8；一般填正数，可在面板上直接微调', en: 'Semitone value used by the “To Female” button and the “Pitch: To Female (preset)” command; default +8. Usually positive; can also be adjusted in the panel.' },
            min: MIN_SEMITONE,
            max: MAX_SEMITONE,
            step: 1,
            defaultValue: FEMALE_PRESET_SEMITONE,
          },
        ],
      });
      settingsAccess = section.settings;
      readFromSettings();
      songMem.lastS = state.semitone;
      songMem.lastA = state.accompaniment;
      const offSettings = settingsAccess.onChange(() => {
        readFromSettings();
        if (ab.on) ab.on = false; // 设置页改了值也退出 A/B 旁路
        applyAudioState();
        notifyUi();
      });
      if (typeof offSettings === 'function') {
        try { folium.onDispose(offSettings); } catch (_) { /* 忽略 */ }
      }
    } catch (err) {
      log.warn('注册设置区失败', err);
    }
  }

  // ---------------------------------------------------------------- 音频钩子 + 事件
  if (isMain) {
    const disposeHook = installAudioHook();
    try { folium.onDispose(disposeHook); } catch (_) { /* 忽略 */ }
    const disposeStem = installStemLink();
    try { folium.onDispose(disposeStem); } catch (_) { /* 忽略 */ }
    try {
      const flushAll = () => {
        for (const rec of audio.records) {
          try {
            if (!rec.node) continue;
            // 仅在变调支路正在工作时清空缓冲；原声直出或当前没有接管的 Analyser 时无需触碰 Worklet
            if (![...rec.modes.values()].includes('wet')) continue;
            rec.node.port.postMessage({ type: 'flush' });
          } catch (_) { /* 忽略 */ }
        }
      };
      const onSongChanged = (ev) => {
        try { flushAll(); } catch (_) { /* 忽略 */ }
        try { handleSongChanged(ev && ev.song ? ev.song : null); } catch (err) { log.warn('按歌曲记忆恢复失败（不影响变调）', err); }
      };
      const offSong = folium.events.on('playback.songChanged', onSongChanged);
      const offSeek = folium.events.on('playback.seeked', flushAll);
      if (typeof offSong === 'function') folium.onDispose(offSong);
      if (typeof offSeek === 'function') folium.onDispose(offSeek);
      // 启动补读：Folia 重启后可能正在播上次那首歌（playback.getState 无需权限）
      try {
        const cur = folium.playback && typeof folium.playback.getState === 'function' ? folium.playback.getState() : null;
        if (cur && cur.song) handleSongChanged(cur.song);
      } catch (_) { /* 旧宿主可能没有 playback.getState，忽略 */ }
      // 退出 / 卸载前把防抖中的记忆强制落盘
      const flushMemory = () => { try { persistSongMemory(true); } catch (_) { /* 忽略 */ } };
      try {
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('pagehide', flushMemory);
          window.addEventListener('beforeunload', flushMemory);
        }
      } catch (_) { /* 忽略 */ }
      try {
        folium.onDispose(() => {
          flushMemory();
          try {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
              window.removeEventListener('pagehide', flushMemory);
              window.removeEventListener('beforeunload', flushMemory);
            }
          } catch (_) { /* 忽略 */ }
        });
      } catch (_) { /* 忽略 */ }
    } catch (err) {
      log.warn('订阅播放事件失败（不影响变调）', err);
    }
  }

  // ---------------------------------------------------------------- 命令（可绑全局快捷键）
  const stepSemitone = (delta) => {
    const next = clampSemi(state.semitone + delta);
    writeSetting(state.enabled ? { semitone: next } : { enabled: true, semitone: next });
    toast(statusText());
    return statusText();
  };
  const resetSemitone = () => {
    writeSetting(state.enabled ? { semitone: 0 } : { enabled: true, semitone: 0 });
    toast(statusText());
    return statusText();
  };
  const toggleEnabled = () => {
    writeSetting({ enabled: !state.enabled });
    toast(statusText());
    return statusText();
  };
  const toggleAccompaniment = () => {
    writeSetting({ accompaniment: !state.accompaniment });
    toast(statusText());
    return statusText();
  };
  const applyPresetSemitone = (value) => {
    const next = clampSemi(value);
    writeSetting(state.enabled ? { semitone: next } : { enabled: true, semitone: next });
    return next;
  };
  const applyGenderPreset = (kind) => {
    const label = kind === 'male' ? '转男调' : '转女调';
    const next = applyPresetSemitone(kind === 'male' ? state.malePreset : state.femalePreset);
    toast(`${label}（${presetSigned(next)}）· ${statusText()}`);
    return statusText();
  };

  if (isMain) {
    try {
      const commandDefs = [
        { id: 'pitch-up', label: { 'zh-CN': '变调：升 1 个半音', en: 'Pitch: Up 1 semitone' }, description: { 'zh-CN': '实时变调 +1 半音（不变速）', en: 'Real-time pitch +1 semitone without changing speed' }, keywords: ['变调', '升调', 'pitch', 'up', '升key'], run: () => stepSemitone(1) },
        { id: 'pitch-down', label: { 'zh-CN': '变调：降 1 个半音', en: 'Pitch: Down 1 semitone' }, description: { 'zh-CN': '实时变调 −1 半音（不变速）', en: 'Real-time pitch −1 semitone without changing speed' }, keywords: ['变调', '降调', 'pitch', 'down', '降key'], run: () => stepSemitone(-1) },
        { id: 'pitch-reset', label: { 'zh-CN': '变调：恢复原调（0 半音）', en: 'Pitch: Reset to original (0 semitones)' }, description: { 'zh-CN': '把实时变调归零', en: 'Reset pitch shift to 0' }, keywords: ['变调', '原调', '重置', 'reset', 'pitch'], run: () => resetSemitone() },
        { id: 'pitch-to-male', label: { 'zh-CN': '变调：转男调（预设）', en: 'Pitch: To Male (preset)' }, description: { 'zh-CN': '一键设为「转男调」预设值（默认 −8 半音；可在 设置 → 模组 → 实时变调 或面板里自定义）', en: 'Jump to the “To Male” preset (default −8 semitones; customizable in Settings → Mods → Real-time Pitch or the panel)' }, keywords: ['变调', '男调', '男声', '转男调', 'male', 'preset', 'pitch'], run: () => applyGenderPreset('male') },
        { id: 'pitch-to-female', label: { 'zh-CN': '变调：转女调（预设）', en: 'Pitch: To Female (preset)' }, description: { 'zh-CN': '一键设为「转女调」预设值（默认 +8 半音；可在 设置 → 模组 → 实时变调 或面板里自定义）', en: 'Jump to the “To Female” preset (default +8 semitones; customizable in Settings → Mods → Real-time Pitch or the panel)' }, keywords: ['变调', '女调', '女声', '转女调', 'female', 'preset', 'pitch'], run: () => applyGenderPreset('female') },
        { id: 'pitch-toggle', label: { 'zh-CN': '变调：开 / 关', en: 'Pitch: On / Off' }, description: { 'zh-CN': '开启或关闭实时变调（关闭 = 原声直出，零延迟）', en: 'Enable or disable real-time pitch (off = dry passthrough, zero latency)' }, keywords: ['变调', '旁路', 'bypass', 'pitch', 'toggle'], run: () => toggleEnabled() },
        { id: 'accompaniment-toggle', label: { 'zh-CN': '伴奏（AI）：开 / 关', en: 'AI Accompaniment: On / Off' }, description: { 'zh-CN': '联动原生分轨调音台：开启后自动静音人声（保留鼓 / 贝斯 / 其他），需先在音效器打开「分轨调音台」', en: 'Link the native stem mixer: mutes vocals (keeping drums/bass/other); the Stem Mixer must be on in Effects' }, keywords: ['伴奏', '消人声', '人声', 'karaoke', 'vocal', 'stem', 'accompaniment'], run: () => toggleAccompaniment() },
        { id: 'forget-song-memory', label: { 'zh-CN': '变调：忘记本曲的变调记忆', en: 'Pitch: Forget memory for this song' }, description: { 'zh-CN': '删除当前歌曲记住的半音与 AI 伴奏，下次播放不再自动恢复（当前状态不变）', en: 'Delete the saved pitch and AI Accompaniment for the current song (current state unchanged)' }, keywords: ['变调', '记忆', '忘记', '清除', 'song', 'memory', 'forget'], run: () => { forgetCurrentSong(); return statusText(); } },
        { id: 'restore-song-memory', label: { 'zh-CN': '变调：回到本曲记忆 / 撤销试调', en: 'Pitch: Restore song memory / undo trial' }, description: { 'zh-CN': '回到这首歌记住的半音与 AI 伴奏；若已是记住的设置，则撤销刚才的试调回到上一次的值（再执行可切回）', en: 'Restore the saved pitch and AI Accompaniment for this song, or undo the last trial adjustment' }, keywords: ['变调', '记忆', '恢复', '撤销', '试调', 'restore', 'undo', 'memory'], run: () => restoreCurrentSongMemory() },
        { id: 'pitch-ab-bypass', label: { 'zh-CN': '变调：A/B 原调旁路（开 / 关）', en: 'Pitch: A/B dry bypass (On / Off)' }, description: { 'zh-CN': '临时切回原声原调（同时恢复原唱人声）做对比，不改设置与歌曲记忆；再执行一次恢复', en: 'Temporarily bypass to the original dry audio (also restores vocals) for A/B comparison without changing settings or song memory' }, keywords: ['变调', '旁路', '对比', '原调', 'bypass', 'ab', 'compare'], run: () => toggleBypass() },
        { id: 'apply-pitch-to-queue', label: { 'zh-CN': '变调：把当前半音 / 伴奏套用到播放队列全部歌曲', en: 'Pitch: Apply current pitch / accompaniment to queue' }, description: { 'zh-CN': '把当前变调半音与 AI 伴奏开关写入当前播放队列里每首歌的记忆', en: 'Write the current pitch and AI Accompaniment into the memory of every song in the current queue' }, keywords: ['变调', '队列', '歌单', '批量', '套用', 'queue', 'batch'], run: () => { applyCurrentToQueue(); return statusText(); } },
        { id: 'clear-queue-memory', label: { 'zh-CN': '变调：清除播放队列歌曲的记忆', en: 'Pitch: Clear queue song memory' }, description: { 'zh-CN': '删除当前播放队列里每首歌的变调记忆（其他歌曲不受影响，当前状态不变）', en: 'Delete pitch memory for every song in the current queue (other songs unaffected)' }, keywords: ['变调', '队列', '歌单', '批量', '清除', '记忆', 'queue'], run: () => { clearQueueMemory(); return statusText(); } },
      ];
      for (const def of commandDefs) {
        folium.registries.commands.register({ ...def, globalShortcut: true });
      }
    } catch (err) {
      log.warn('注册命令失败', err);
    }
  }

  // ---------------------------------------------------------------- 进度条按钮
  function mountProgressButton(container, ctx) {
    const doc = container.ownerDocument || document;
    const styleEl = doc.createElement('style');
    styleEl.textContent = CHIP_CSS;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'rtp-chip-btn';
    btn.setAttribute('aria-label', '实时变调');
    let colors = {};
    try { colors = ctx.getColors?.() ?? {}; } catch (_) { /* 忽略 */ }
    btn.style.color = colors.text || 'currentColor';
    const iconSlot = doc.createElement('span');
    iconSlot.style.display = 'inline-flex';
    const textSpan = doc.createElement('span');
    btn.append(iconSlot, textSpan);
    btn.addEventListener('click', () => {
      try { folium.ui.openPlayerPanel('pitch'); } catch (err) { log.warn('打开变调面板失败', err); }
    });
    // 在进度条按钮上滚轮：上滚升半音、下滚降半音（不打开面板，安静生效；仍会记给当前歌曲）
    btn.addEventListener('wheel', (e) => {
      try { e.preventDefault(); } catch (_) { /* 忽略 */ }
      const dir = (Number(e.deltaY) || 0) < 0 ? 1 : -1;
      const next = clampSemi(state.semitone + dir);
      if (next === state.semitone) return;
      writeSetting(state.enabled ? { semitone: next } : { enabled: true, semitone: next });
    }, { passive: false });
    try {
      const iconPromise = folium.ui.icon?.('music', { size: 14 });
      if (iconPromise && typeof iconPromise.then === 'function') {
        iconPromise.then((svg) => { if (svg) { svg.style.display = 'block'; iconSlot.appendChild(svg); } }).catch(() => {});
      }
    } catch (_) { /* 无图标也能用 */ }
    const render = () => {
      let label;
      if (ab.on) {
        label = '变调 A/B原调';
      } else if (!state.enabled) {
        label = `变调 关${state.accompaniment ? ' · 伴奏' : ''}`;
      } else if (state.semitone === 0) {
        label = `变调 原调${state.accompaniment ? ' · 伴奏' : ''}`;
      } else {
        label = `变调 ${signed(state.semitone)} · ${keyShortLabel()}${state.accompaniment ? ' · 伴奏' : ''}`;
      }
      textSpan.textContent = label;
      btn.title = `${statusText()}（点击打开变调面板；在按钮上滚轮可 ±1 半音）`;
      btn.style.opacity = ab.on || (state.enabled && state.semitone !== 0) || state.accompaniment ? '1' : '0.85';
    };
    render();
    const offUi = onUi(render);
    container.append(styleEl, btn);
    return () => {
      offUi();
      btn.remove();
      styleEl.remove();
    };
  }

  // ---------------------------------------------------------------- 播放器面板标签页
  function mountPanelTab(container, ctx) {
    const doc = container.ownerDocument || document;
    const root = doc.createElement('div');
    root.className = 'rtp-panel';
    const styleEl = doc.createElement('style');
    styleEl.textContent = PANEL_CSS;

    const el = (tag, cls, text) => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    // 头部
    const head = el('div', 'rtp-head');
    const title = el('div', 'rtp-title', '实时变调');
    const toggleBtn = el('button', 'rtp-toggle', '已启用');
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('role', 'switch');
    head.append(title, toggleBtn);

    // 读数
    const readout = el('div', 'rtp-readout');
    const semiBig = el('div', 'rtp-semi');
    const semiNum = el('span', '', '0');
    const semiUnit = el('small', '', '半音');
    semiBig.append(semiNum, semiUnit);
    const keyLabel = el('div', 'rtp-key', '原调');
    readout.append(semiBig, keyLabel);

    // 男女调预设（一键直接设为当前预设值，默认 −8 / +8；可在下方输入框或设置里自定义）
    const genderRow = el('div', 'rtp-gender');
    const toMaleBtn = el('button', 'rtp-btn rtp-gender-btn', '转男调（−8）');
    const toFemaleBtn = el('button', 'rtp-btn rtp-gender-btn', '转女调（+8）');
    toMaleBtn.type = 'button';
    toFemaleBtn.type = 'button';
    toMaleBtn.title = '转男调：直接降到当前男调预设（默认 −8 半音），适合女声歌曲转男调演唱，可再微调';
    toFemaleBtn.title = '转女调：直接升到当前女调预设（默认 +8 半音），适合男声歌曲转女调演唱，可再微调';
    genderRow.append(toMaleBtn, toFemaleBtn);

    // 预设值自定义（男调 / 女调 / 恢复默认）
    const presetRow = el('div', 'rtp-preset-row');
    const presetLabel = el('span', 'rtp-preset-label', '预设值');
    const malePresetField = el('label', 'rtp-preset-field');
    const malePresetFieldLabel = el('span', '', '男调');
    const malePresetInput = el('input', 'rtp-preset-input');
    malePresetInput.type = 'number';
    malePresetInput.min = String(MIN_SEMITONE);
    malePresetInput.max = String(MAX_SEMITONE);
    malePresetInput.step = '1';
    malePresetInput.setAttribute('aria-label', '转男调预设半音');
    malePresetInput.title = '「转男调」按钮与命令使用的半音值（−12 ~ +12），默认 −8';
    malePresetField.append(malePresetFieldLabel, malePresetInput);
    const femalePresetField = el('label', 'rtp-preset-field');
    const femalePresetFieldLabel = el('span', '', '女调');
    const femalePresetInput = el('input', 'rtp-preset-input');
    femalePresetInput.type = 'number';
    femalePresetInput.min = String(MIN_SEMITONE);
    femalePresetInput.max = String(MAX_SEMITONE);
    femalePresetInput.step = '1';
    femalePresetInput.setAttribute('aria-label', '转女调预设半音');
    femalePresetInput.title = '「转女调」按钮与命令使用的半音值（−12 ~ +12），默认 +8';
    femalePresetField.append(femalePresetFieldLabel, femalePresetInput);
    const presetResetBtn = el('button', 'rtp-mem-btn rtp-preset-reset', '默认');
    presetResetBtn.type = 'button';
    presetResetBtn.title = '恢复默认预设：转男调 −8 / 转女调 +8（不会改变当前半音）';
    presetRow.append(presetLabel, malePresetField, femalePresetField, presetResetBtn);

    // 步进按钮
    const steppers = el('div', 'rtp-steppers');
    const downBtn = el('button', 'rtp-btn grow', '− 降半音');
    const resetBtn = el('button', 'rtp-btn', '回到原调');
    const upBtn = el('button', 'rtp-btn grow', '升半音 +');
    for (const b of [downBtn, resetBtn, upBtn]) b.type = 'button';
    steppers.append(downBtn, resetBtn, upBtn);

    // A/B 原调对比（按住临时听原声原调；也对应命令「A/B 原调旁路 开/关」）
    const abBtn = el('button', 'rtp-btn rtp-ab-btn', '按住听原调（A/B 对比）');
    abBtn.type = 'button';
    abBtn.title = '按住时临时切回原声原调（同时恢复原唱人声），松开回到当前设置；不改变设置与歌曲记忆';

    // 滑块
    const sliderRow = el('div', 'rtp-slider-row');
    const minLab = el('span', '', `${MIN_SEMITONE}`);
    const slider = el('input', 'rtp-slider');
    slider.type = 'range';
    slider.min = String(MIN_SEMITONE);
    slider.max = String(MAX_SEMITONE);
    slider.step = '1';
    slider.setAttribute('aria-label', '变调半音数');
    const maxLab = el('span', '', `+${MAX_SEMITONE}`);
    sliderRow.append(minLab, slider, maxLab);

    // 快捷档位
    const chips = el('div', 'rtp-chips');
    const chipButtons = [];
    for (const v of CHIP_VALUES) {
      const b = el('button', 'rtp-chip', v === 0 ? '原调' : signed(v));
      b.type = 'button';
      b.dataset.value = String(v);
      b.addEventListener('click', () => {
        writeSetting(state.enabled ? { semitone: v } : { enabled: true, semitone: v });
      });
      chips.append(b);
      chipButtons.push(b);
    }
    const chipsHint = el('div', 'rtp-hint', '常用微调：女声→男声 −5 ~ −3 · 男声→女声 +3 ~ +5；转男调 = −8 · 转女调 = +8，可一键切换后再微调');

    // AI 伴奏（联动原生分轨调音台）
    const aiBox = el('div', 'rtp-ai');
    const aiBtn = el('button', 'rtp-btn rtp-ai-btn', 'AI 伴奏：关');
    aiBtn.type = 'button';
    aiBtn.setAttribute('aria-pressed', 'false');
    const aiHint = el('div', 'rtp-hint rtp-ai-hint', '');
    aiBox.append(aiBtn, aiHint);

    // 本曲记忆（按歌曲记住）
    const memRow = el('div', 'rtp-mem');
    const memText = el('span', 'rtp-mem-text', '');
    const memBtns = el('div', 'rtp-mem-btns');
    const restoreBtn = el('button', 'rtp-mem-btn', '回到记忆');
    restoreBtn.type = 'button';
    restoreBtn.title = '回到这首歌记住的半音与 AI 伴奏（若已是记住的设置，则撤销刚才的试调、回到上一次的值）';
    restoreBtn.addEventListener('click', () => { restoreCurrentSongMemory(); });
    const memBtn = el('button', 'rtp-mem-btn', '忘记本曲');
    memBtn.type = 'button';
    memBtn.title = '删除这首歌记住的半音与伴奏（当前状态不变）';
    memBtn.addEventListener('click', () => { forgetCurrentSong(); });
    memBtns.append(restoreBtn, memBtn);
    memRow.append(memText, memBtns);

    // 记忆库（列表 / 搜索 / 删除 / 清空 / 导出 / 导入 / 队列统调）
    const lib = el('div', 'rtp-lib');
    const libHead = el('div', 'rtp-lib-head');
    const libTitle = el('span', 'rtp-lib-title', '记忆库 · 0 首');
    const libToggle = el('button', 'rtp-mem-btn', '展开');
    libToggle.type = 'button';
    libHead.append(libTitle, libToggle);
    const libBody = el('div', 'rtp-lib-body');
    libBody.hidden = true;
    const libActions = el('div', 'rtp-lib-actions');
    const exportBtn = el('button', 'rtp-mem-btn', '导出');
    const importBtn = el('button', 'rtp-mem-btn', '导入');
    const clearBtn = el('button', 'rtp-mem-btn', '清空全部');
    for (const b of [exportBtn, importBtn, clearBtn]) b.type = 'button';
    exportBtn.title = '把全部歌曲记忆导出为 JSON 文件（备份 / 带到另一台电脑）';
    importBtn.title = '从之前导出的 JSON 文件导入记忆（与本地合并，同歌较新的为准）';
    clearBtn.title = '清空全部歌曲记忆（当前状态不变）';
    libActions.append(exportBtn, importBtn, clearBtn);
    const libSearch = el('input', 'rtp-lib-search');
    libSearch.type = 'search';
    libSearch.placeholder = '搜索歌名 / 歌手 / 来源';
    libSearch.setAttribute('aria-label', '搜索歌曲记忆');
    const libList = el('div', 'rtp-lib-list');
    const libQueue = el('div', 'rtp-lib-queue');
    const applyQueueBtn = el('button', 'rtp-mem-btn', '当前设置套用到队列');
    const clearQueueBtn = el('button', 'rtp-mem-btn', '清除队列记忆');
    for (const b of [applyQueueBtn, clearQueueBtn]) b.type = 'button';
    applyQueueBtn.title = '把当前半音与 AI 伴奏开关写入当前播放队列里每首歌的记忆';
    clearQueueBtn.title = '删除当前播放队列里每首歌的记忆（其他歌曲不受影响）';
    libQueue.append(applyQueueBtn, clearQueueBtn);
    const fileInput = el('input', 'rtp-lib-file');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.hidden = true;
    libBody.append(libActions, libSearch, libList, libQueue, fileInput);
    lib.append(libHead, libBody);

    // 状态与说明
    const statusRow = el('div', 'rtp-status');
    const statusDot = el('span', 'rtp-dot');
    const statusTextEl = el('span', '', '');
    statusRow.append(statusDot, statusTextEl);
    const note = el('div', 'rtp-note', '原调（0 半音）或关闭时 = 原声直出（零延迟，不经过变调处理）；选择其他半音才启用变调，保持速度不变。分轨调音台去人声、均衡器与音效链照常工作，最后整体升降调；变调时算法延迟约 30–60 ms。');

    // AI 伴奏按钮的说明文字随检测状态变化
    const aiHintText = () => {
      const detected = ai.ports.size > 0;
      if (state.accompaniment) {
        return detected
          ? '已联动原生分轨调音台：人声已静音，鼓 / 贝斯 / 其他保持你在原生分轨里的设置'
          : '等待原生分轨调音台：请先在音效器打开「分轨调音台」并播放，检测到后会立即把人声拉到 0（需要 WebGPU）';
      }
      return detected
        ? '已检测到原生分轨调音台，打开「AI 伴奏」开关即可一键消人声（变调照常可用）'
        : '联动原生分轨调音台（htdemucs）：需先在音效器打开「分轨调音台」并播放，WebGPU 可用时生效';
    };

    root.append(styleEl, head, readout, genderRow, presetRow, steppers, abBtn, sliderRow, chips, chipsHint, aiBox, memRow, lib, statusRow, note);

    // 交互
    toggleBtn.addEventListener('click', () => writeSetting({ enabled: !state.enabled }));
    aiBtn.addEventListener('click', () => writeSetting({ accompaniment: !state.accompaniment }));
    downBtn.addEventListener('click', () => writeSetting(state.enabled ? { semitone: state.semitone - 1 } : { enabled: true, semitone: state.semitone - 1 }));
    upBtn.addEventListener('click', () => writeSetting(state.enabled ? { semitone: state.semitone + 1 } : { enabled: true, semitone: state.semitone + 1 }));
    resetBtn.addEventListener('click', () => writeSetting(state.enabled ? { semitone: 0 } : { enabled: true, semitone: 0 }));
    toMaleBtn.addEventListener('click', () => applyPresetSemitone(state.malePreset));
    toFemaleBtn.addEventListener('click', () => applyPresetSemitone(state.femalePreset));
    const parsePresetInput = (input, fallback) => {
      const raw = String(input.value ?? '').trim();
      if (!raw) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? clampSemi(n) : fallback;
    };
    const commitPresetInputs = () => {
      const male = parsePresetInput(malePresetInput, state.malePreset);
      const female = parsePresetInput(femalePresetInput, state.femalePreset);
      if (male === state.malePreset && female === state.femalePreset) { render(); return; }
      writeSetting({ malePreset: male, femalePreset: female });
    };
    malePresetInput.addEventListener('change', commitPresetInputs);
    femalePresetInput.addEventListener('change', commitPresetInputs);
    presetResetBtn.addEventListener('click', () => {
      writeSetting({ malePreset: MALE_PRESET_SEMITONE, femalePreset: FEMALE_PRESET_SEMITONE });
      toast(`已恢复默认预设：转男调 ${presetSigned(MALE_PRESET_SEMITONE)} · 转女调 ${presetSigned(FEMALE_PRESET_SEMITONE)}`);
    });
    slider.addEventListener('input', () => writeSetting({ semitone: Number(slider.value) }));

    // A/B 按住对比（鼠标/触摸按住生效，松开恢复；键盘回车/空格走命令式开/关）
    let abHeld = false;
    const abDown = (e) => {
      if (e && typeof e.button === 'number' && e.button !== 0) return;
      abHeld = true;
      setBypass(true);
    };
    const abUp = () => {
      if (!abHeld) return;
      abHeld = false;
      setBypass(false);
    };
    abBtn.addEventListener('pointerdown', abDown);
    abBtn.addEventListener('pointerup', abUp);
    abBtn.addEventListener('pointercancel', abUp);
    abBtn.addEventListener('pointerleave', abUp);
    abBtn.addEventListener('blur', abUp);
    abBtn.addEventListener('click', (e) => { if (e && e.detail === 0) toggleBypass(); });

    // 记忆库交互
    let libExpanded = false;
    let libQuery = '';
    let clearArmed = false;
    let clearTimer = 0;

    const renderLibList = () => {
      const allKeys = Object.keys(songMem.map);
      const q = libQuery.trim().toLowerCase();
      const filtered = allKeys.filter((k) => {
        if (!q) return true;
        const rec = songMem.map[k];
        return [rec.n || '', rec.ar || '', k].some((x) => String(x).toLowerCase().includes(q));
      }).sort((a, b) => (songMem.map[b].t || 0) - (songMem.map[a].t || 0));
      libList.textContent = '';
      if (!allKeys.length) {
        libList.append(el('div', 'rtp-lib-empty', '还没有歌曲记忆：在某首歌里调过半音或 AI 伴奏后会自动记住。'));
        return;
      }
      if (!filtered.length) {
        libList.append(el('div', 'rtp-lib-empty', '没有匹配的歌曲。'));
        return;
      }
      for (const k of filtered.slice(0, 100)) {
        const rec = songMem.map[k];
        const item = el('div', 'rtp-lib-item');
        const main = el('div', 'rtp-lib-main');
        const nm = el('div', 'rtp-lib-name', recordDisplayName(k, rec));
        const subBits = [recordDisplaySub(k, rec), memSummary(rec)].filter(Boolean);
        const sub = el('div', 'rtp-lib-sub', subBits.join(' · '));
        main.append(nm, sub);
        const delBtn = el('button', 'rtp-mem-btn rtp-lib-del', '删除');
        delBtn.type = 'button';
        delBtn.title = '从记忆库删除这首歌的记忆（当前状态不变）';
        delBtn.addEventListener('click', () => { deleteSongMemoryKey(k); });
        item.append(main, delBtn);
        libList.append(item);
      }
      if (filtered.length > 100) {
        libList.append(el('div', 'rtp-lib-more', `仅显示最近 100 条（共 ${filtered.length} 条），可用搜索缩小范围`));
      }
    };

    libToggle.addEventListener('click', () => { libExpanded = !libExpanded; render(); });
    libSearch.addEventListener('input', () => { libQuery = String(libSearch.value || ''); renderLibList(); });
    exportBtn.addEventListener('click', () => { exportSongMemoryFile(doc); });
    importBtn.addEventListener('click', () => { try { fileInput.click(); } catch (err) { log.warn('打开导入文件选择失败', err); } });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      try { fileInput.value = ''; } catch (_) { /* 忽略 */ }
      if (!file) return;
      if (typeof file.size === 'number' && file.size > 2 * 1024 * 1024) { toast('导入失败：文件太大（上限 2 MB）'); return; }
      let read;
      try {
        read = typeof file.text === 'function'
          ? file.text()
          : new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(String(fr.result || ''));
            fr.onerror = () => rej(fr.error);
            fr.readAsText(file);
          });
      } catch (err) {
        read = Promise.reject(err);
      }
      Promise.resolve(read)
        .then((txt) => { importSongMemoryText(txt); })
        .catch((err) => { log.warn('读取导入文件失败', err); toast('导入失败：无法读取文件'); });
    });
    clearBtn.addEventListener('click', () => {
      if (!Object.keys(songMem.map).length) { toast('记忆库本来就是空的'); return; }
      if (!clearArmed) {
        clearArmed = true;
        clearBtn.textContent = '再点一次确认清空';
        clearBtn.classList.add('warn');
        clearTimer = setTimeout(() => {
          clearArmed = false;
          clearTimer = 0;
          clearBtn.textContent = '清空全部';
          clearBtn.classList.remove('warn');
        }, 3000);
      } else {
        if (clearTimer) { clearTimeout(clearTimer); clearTimer = 0; }
        clearArmed = false;
        clearBtn.textContent = '清空全部';
        clearBtn.classList.remove('warn');
        clearAllSongMemory();
      }
    });
    applyQueueBtn.addEventListener('click', () => { applyCurrentToQueue(); });
    clearQueueBtn.addEventListener('click', () => { clearQueueMemory(); });

    const applyTheme = () => {
      let theme = null;
      try { theme = ctx.getTheme?.() ?? null; } catch (_) { /* 忽略 */ }
      if (!theme) return;
      if (theme.primaryColor) root.style.setProperty('--rtp-fg', theme.primaryColor);
      if (theme.secondaryColor) root.style.setProperty('--rtp-fg2', theme.secondaryColor);
      if (theme.accentColor) root.style.setProperty('--rtp-accent', theme.accentColor);
    };
    applyTheme();
    try { ctx.onChange?.(applyTheme); } catch (_) { /* 忽略 */ }

    const render = () => {
      const s = state.semitone;
      const active = state.enabled;
      root.style.opacity = active ? '1' : '0.72';
      semiNum.textContent = s === 0 ? '0' : signed(s);
      keyLabel.textContent = active ? keyChangeLabel() : '已关闭 · 原声直出';
      toggleBtn.textContent = active ? '已启用' : '已关闭';
      toggleBtn.classList.toggle('on', active);
      toggleBtn.setAttribute('aria-checked', String(active));
      slider.value = String(s);
      slider.disabled = false;
      for (const b of chipButtons) {
        b.classList.toggle('active', active && Number(b.dataset.value) === s);
      }
      const malePresetOn = active && s === state.malePreset;
      const femalePresetOn = active && s === state.femalePreset;
      malePresetInput.value = String(state.malePreset);
      femalePresetInput.value = String(state.femalePreset);
      toMaleBtn.textContent = `转男调（${presetSigned(state.malePreset)}）`;
      toFemaleBtn.textContent = `转女调（${presetSigned(state.femalePreset)}）`;
      toMaleBtn.title = `转男调：直接设为 ${presetSigned(state.malePreset)} 半音（可在预设值里改），适合女声歌曲转男调演唱，可再微调`;
      toFemaleBtn.title = `转女调：直接设为 ${presetSigned(state.femalePreset)} 半音（可在预设值里改），适合男声歌曲转女调演唱，可再微调`;
      toMaleBtn.classList.toggle('on', malePresetOn);
      toFemaleBtn.classList.toggle('on', femalePresetOn);
      toMaleBtn.setAttribute('aria-pressed', String(malePresetOn));
      toFemaleBtn.setAttribute('aria-pressed', String(femalePresetOn));
      chipsHint.textContent = `常用微调：女声→男声 −5 ~ −3 · 男声→女声 +3 ~ +5；当前预设：转男调 ${presetSigned(state.malePreset)} · 转女调 ${presetSigned(state.femalePreset)}。两条「预设」命令可在 设置 → 全局快捷键 绑定。`;
      downBtn.textContent = `− 降半音`;
      upBtn.textContent = `升半音 +`;
      abBtn.classList.toggle('on', ab.on);
      abBtn.textContent = ab.on ? 'A/B 原调中…松开恢复' : '按住听原调（A/B 对比）';
      const st = graphStatus();
      statusDot.className = `rtp-dot ${st.tone}`;
      statusTextEl.textContent = st.text;
      aiBtn.textContent = state.accompaniment ? 'AI 伴奏：开（人声静音）' : 'AI 伴奏：关';
      aiBtn.classList.toggle('on', state.accompaniment);
      aiBtn.setAttribute('aria-pressed', String(state.accompaniment));
      aiHint.textContent = aiHintText();
      const mem = songMem.curKey ? songMem.map[songMem.curKey] : null;
      if (!state.songMemory) {
        memText.textContent = '本曲记忆：未开启（可在设置里打开「按歌曲记住」）';
        memBtn.hidden = true;
        restoreBtn.hidden = true;
      } else if (!songMem.curKey) {
        memText.textContent = '本曲记忆：未在播放歌曲';
        memBtn.hidden = true;
        restoreBtn.hidden = true;
      } else if (mem) {
        memText.textContent = `本曲记忆：${memSummary(mem)}`;
        memBtn.hidden = false;
        const differs = mem.s !== s || !!mem.a !== state.accompaniment || ab.on;
        const hasPrev = !!(mem.p && (mem.p.s !== mem.s || !!mem.p.a !== !!mem.a));
        restoreBtn.hidden = !(differs || hasPrev);
        restoreBtn.textContent = differs ? '回到记忆' : '撤销试调';
      } else {
        memText.textContent = '本曲记忆：未记录（调半音 / 伴奏后自动记住）';
        memBtn.hidden = true;
        restoreBtn.hidden = true;
      }
      libTitle.textContent = `记忆库 · ${Object.keys(songMem.map).length} 首`;
      libToggle.textContent = libExpanded ? '收起' : '展开';
      libBody.hidden = !libExpanded;
      if (libExpanded) renderLibList();
    };
    render();
    const offUi = onUi(render);
    // 每 2 秒刷新一次（等待接入 → 已接入；等待原生分轨 → 已检测到；本曲记忆 / 旁路 / 记忆条数变化）
    let lastStatus = '';
    const timer = setInterval(() => {
      const mrec = songMem.curKey ? songMem.map[songMem.curKey] : null;
      const now = `${graphStatus().tone}|${graphStatus().text}|${ai.ports.size > 0}|${state.accompaniment}|${songMem.curKey || ''}|${mrec ? `${mrec.s}/${mrec.a}/${mrec.p ? `${mrec.p.s}/${mrec.p.a}` : ''}` : ''}|${state.songMemory}|${ab.on}|${Object.keys(songMem.map).length}|${state.malePreset}/${state.femalePreset}`;
      if (now !== lastStatus) { lastStatus = now; render(); }
    }, 2000);
    if (typeof ctx.onDispose === 'function') {
      try { ctx.onDispose(() => clearInterval(timer)); } catch (_) { /* 忽略 */ }
    }

    container.appendChild(root);
    return () => {
      offUi();
      clearInterval(timer);
      if (clearTimer) { try { clearTimeout(clearTimer); } catch (_) { /* 忽略 */ } clearTimer = 0; }
      root.remove();
    };
  }

  if (isMain) {
    try {
      folium.registries.playerPanelTabs.register({
        id: 'pitch',
        label: '变调',
        icon: 'music',
        order: 120,
        mount: mountPanelTab,
      });
    } catch (err) {
      log.warn('注册播放器面板标签页失败', err);
    }
    try {
      folium.registries.progressButtons.register({
        id: 'pitch-chip',
        slot: 'progress.trailing',
        order: 430,
        mount: mountProgressButton,
      });
    } catch (err) {
      log.warn('注册进度条按钮失败', err);
    }
  }

  if (isMain) {
    try {
      folium.onDispose(() => {
        try { if (window.__foliaRtPitch) window.__foliaRtPitch = null; } catch (_) { /* 忽略 */ }
      });
    } catch (_) { /* 忽略 */ }
  }

  // 只读诊断接口：读取变调状态（供排障 / 自动化验证），不修改任何行为
  try {
    if (isMain && typeof window !== 'undefined') {
      window.__foliaRtPitch = Object.freeze({
        getStatus: () => ({
          enabled: state.enabled,
          semitone: state.semitone,
          accompaniment: state.accompaniment,
          bypass: ab.on,
          mode: wetWanted() ? 'wet' : 'dry',
          genderPresets: { male: state.malePreset, female: state.femalePreset },
          songMemory: {
            enabled: state.songMemory,
            key: songMem.curKey,
            current: songMem.curKey && songMem.map[songMem.curKey] ? { ...songMem.map[songMem.curKey] } : null,
            count: Object.keys(songMem.map).length,
          },
          hooked: audio.hooked,
          failed: audio.failed,
          nodes: audio.nodes,
          ai: {
            hooked: ai.hooked,
            detected: ai.ports.size > 0,
            ports: ai.ports.size,
            nativeGains: (ai.lastNativeGains || [1, 1, 1, 1]).slice(0, 4),
            appliedGains: ai.lastApplied ? ai.lastApplied.slice(0, 4) : null,
          },
          contexts: [...audio.records].map((r) => ({
            analysers: r.analysers.size,
            modes: [...r.modes.values()],
            hasDryGain: !!r.dryGain,
            hasWetGain: !!r.wetGain,
            dryGain: r.dryGain ? r.dryGain.gain.value : null,
            wetGain: r.wetGain ? r.wetGain.gain.value : null,
            dryLinked: !!r.dryLinked,
            wetGainLinked: !!r.wetGainLinked,
            wetLinked: !!r.wetLinked,
            pendingDry: !!r.timer,
            hasNode: !!r.node,
            setupStarted: !!r.setupStarted,
            failed: !!r.failed,
            state: r.ctx ? r.ctx.state : null,
            sampleRate: r.ctx ? r.ctx.sampleRate : null,
          })),
        }),
      });
    }
  } catch (_) { /* 忽略 */ }

  log.info(`已启动（Folium ${folium.host?.folium?.major}.${folium.host?.folium?.minor}，Folia ${folium.host?.folia ?? ''}）`);
}
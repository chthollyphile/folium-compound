// dev/folium/folium-rhyme-rap/flow/beatDetector.mjs
// 低频 onset（"节拍"）检测，从 visualizer52hz 的同名模块移植（零依赖）：
// onset 信号是谱通量——低频 FFT bin 相对上一帧的上升量（只算上升）。一个通量值
// 明显高过它自己近一秒的水平（指数均值+方差）且距上个节拍 ≥ 0.28s 判为节拍。
// 拿不到谱的宿主回退到 bass 频段的上升沿；长静默补一个填充节拍，避免空窗。
// Flow 侧栏只用它折算 BPM：节拍时刻间隔的中值 → 60/间隔，折进 60–180 BPM。

const LOW_BIN_START = 1;       // 宿主 FFT 尺寸下每 bin 约 21 Hz
const LOW_BIN_END = 12;        // 到 ~260 Hz：kick 与 bass
const TRACK_SEC = 1.2;         // 自适应阈值跟随音乐的速度
const MIN_GAP_SEC = 0.28;      // 最快节拍间隔（~214 BPM）
const MAX_GAP_SEC = 2;         // 最长无节拍间隔（补填充节拍）
const FLOOR = 0.012;           // 通量低于此永不判节拍（噪声/静音）
const BPM_WINDOW_SEC = 8;      // BPM 用最近 8 秒的节拍间隔
const BPM_MIN = 60;
const BPM_MAX = 180;

export const createBeatDetector = () => {
  let previousBins = null;
  let previousLow = 0;
  let mean = 0;
  let variance = 0;
  let lastBeat = -Infinity;
  let lastStepTime = null;
  let playedSeconds = 0;
  const beatTimes = [];

  const resetStats = () => {
    previousBins = null;
    previousLow = 0;
    mean = 0;
    variance = 0;
    lastBeat = -Infinity;
    beatTimes.length = 0;
  };

  const lowFlux = (audio) => {
    // 谱数组宿主每帧复用，读 bin 时立即归一落盘，不持有引用。
    const spectrum = audio.getSpectrum();
    if (spectrum && spectrum.length > LOW_BIN_END) {
      const count = LOW_BIN_END - LOW_BIN_START + 1;
      if (!previousBins) previousBins = new Float32Array(count);
      let flux = 0;
      for (let i = 0; i < count; i += 1) {
        const value = spectrum[LOW_BIN_START + i] / 255;
        flux += Math.max(0, value - previousBins[i]);
        previousBins[i] = value;
      }
      return flux / count;
    }
    const bands = audio.getBands();
    const low = 0.7 * bands.bass + 0.3 * bands.lowMid;
    const flux = Math.max(0, low - previousLow);
    previousLow = low;
    return flux;
  };

  return {
    reset() {
      resetStats();
      lastStepTime = null;
      playedSeconds = 0;
    },

    /**
     * 按歌词时钟喂一帧（`time` 为歌曲秒，`dt` 距上一帧秒）。sensitivity > 1 降低阈值。
     * 返回 true 表示这一帧出现了节拍。拖进度（时间跳变）会清空旧样本重学。
     */
    step(audio, time, dt, sensitivity) {
      if (lastStepTime !== null && Math.abs(time - lastStepTime) > 0.5) {
        resetStats();
      }
      lastStepTime = time;
      if (dt > 0) playedSeconds += dt;
      const flux = audio ? lowFlux(audio) : 0;
      const alpha = 1 - Math.exp(-Math.max(dt, 0) / TRACK_SEC);
      const deviation = Math.sqrt(Math.max(variance, 0));
      const threshold = Math.max(FLOOR, mean + (1.8 / Math.max(sensitivity, 0.1)) * deviation);
      const sinceLast = time - lastBeat;
      const onset = flux > threshold && sinceLast >= MIN_GAP_SEC;
      mean += alpha * (flux - mean);
      variance += alpha * ((flux - mean) ** 2 - variance);
      if (onset || sinceLast >= MAX_GAP_SEC) {
        lastBeat = time;
        // 只有真实 onset 进 BPM 样本：填充节拍是 52hz 给年轮补空窗用的，
        // 静默段的 2 秒假节拍折算出 60 BPM 是假数据。
        if (onset) {
          beatTimes.push(time);
          while (beatTimes.length > 0 && time - beatTimes[0] > BPM_WINDOW_SEC) beatTimes.shift();
        }
        return true;
      }
      return false;
    },

    /** 最近窗口的 BPM 估计：间隔中值折算并夹进 60–180；样本不足返回 null。 */
    bpm() {
      if (beatTimes.length < 4) return null;
      const intervals = [];
      for (let i = 1; i < beatTimes.length; i += 1) {
        const gap = beatTimes[i] - beatTimes[i - 1];
        if (gap >= MIN_GAP_SEC) intervals.push(gap);
      }
      if (intervals.length < 3) return null;
      intervals.sort((a, b) => a - b);
      const median = intervals[Math.floor(intervals.length / 2)];
      let bpm = 60 / median;
      // 折半/倍频归位：检测偏快会把 90 BPM 报成 180，偏慢会把 140 报成 70。
      while (bpm < BPM_MIN) bpm *= 2;
      while (bpm > BPM_MAX) bpm /= 2;
      return Math.round(bpm);
    },

    /** 已分析的播放时长（秒，暂停不计）。侧栏用它区分「测量中」和「检测不到」。 */
    played() {
      return playedSeconds;
    },
  };
};

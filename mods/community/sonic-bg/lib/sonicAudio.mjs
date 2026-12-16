// 音频分析：把宿主给的三/五段频段或原始频谱拆成参考实现同款的 8 个累积频段，
// 并做逐帧平滑与低频通量节拍检测（用于涟漪触发）。
//
// 参考实现（Wallpaper Engine 版 Sonic Topography v15）拿到的是 512 点频谱，
// 8 个频段都是从低频开始的累积平均值（subBass 取 0..4，bass 取 0..12，……），
// 这样低音自然会带着一部分高一点的频段一起抬。宿主 analyser 的频谱约定为
// 1024 bin（44100Hz / 2048 FFT ≈ 21.5Hz/bin），所以这里按 1024 为基准换算。

/** 参考实现的频段终点（512 点频谱里的 0..255，换算回 1024 bin）。 */
const SPECTRUM_EDGES = [5, 13, 25, 46, 82, 121, 181, 256];
/** 上述终点对应的频谱长度基准。 */
const SPECTRUM_BASE_BINS = 1024;
/** 参考实现每帧（60fps）的指数平滑系数。 */
const SMOOTHING_PER_FRAME = 0.15;
/** 节拍检测的滑动窗口（帧）。 */
const FLUX_HISTORY = 40;
/**
 * 节拍检测灵敏度：阈值 = 均值 + 标准差 * (5 - 灵敏度 * 4)。
 * 参考实现默认 0.22（阈值约 4.1 个标准差），但宿主 analyser 自带
 * smoothingTimeConstant=0.6 的时间平滑，通量峰更宽、标准差更大，照搬会
 * 几乎打不出节拍。这里用 0.45（约 3.2 个标准差），实测 120BPM 每拍都能触发。
 */
const FLUX_SENSITIVITY = 0.45;
/** 两次节拍触发之间至少隔多少帧（60fps），防止一个鼓点抖出连发涟漪。 */
const BEAT_HOLD_FRAMES = 24;

const BAND_KEYS = [
    'subBass', 'bass', 'lowMid', 'mid', 'highMid',
    'presence', 'brilliance', 'air', 'warmth', 'brightness', 'energy',
];

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const finiteNumber = (value) => (
    typeof value === 'number' && Number.isFinite(value) ? value : undefined
);

const emptyBands = () => {
    const bands = {};
    for (const key of BAND_KEYS) bands[key] = 0;
    return bands;
};

/**
 * 原始频谱 → 8 个频段 + 能量/冷暖。
 * 结果直接写进 target，避免每帧分配对象。
 * @returns {number} 参与低频通量统计的 bin 数（0 表示该频谱不能用）
 */
const measureSpectrum = (spectrum, target) => {
    const length = spectrum.length;
    if (length < 8) return 0;
    const scale = length / SPECTRUM_BASE_BINS;
    const ends = [];
    let previous = 0;
    for (const edge of SPECTRUM_EDGES) {
        const end = Math.max(previous + 1, Math.min(length, Math.round(edge * scale)));
        ends.push(end);
        previous = end;
    }
    if (previous > length) return 0;

    const sums = new Float64Array(ends.length);
    let accumulator = 0;
    let total = 0;
    let boundary = 0;
    for (let index = 0; index < length; index += 1) {
        const value = spectrum[index] || 0;
        accumulator += value;
        total += value;
        while (boundary < ends.length && index + 1 === ends[boundary]) {
            sums[boundary] = accumulator;
            boundary += 1;
        }
    }
    if (total <= 0) {
        const empty = emptyBands();
        for (const key of BAND_KEYS) target[key] = empty[key];
        return ends[2];
    }

    const mean = (sum, count) => clamp01(sum / (count * 255));
    target.subBass = mean(sums[0], ends[0]);
    target.bass = mean(sums[0] + sums[1] + sums[2], ends[0] + ends[1] + ends[2]);
    target.lowMid = mean(sums[2], ends[2]);
    target.mid = mean(sums[3] + sums[4], ends[3] + ends[4]);
    target.highMid = mean(sums[4], ends[4]);
    target.presence = mean(sums[5], ends[5]);
    target.brilliance = mean(sums[6], ends[6]);
    target.air = mean(sums[7], ends[7]);
    target.warmth = clamp01((sums[0] + sums[1] + sums[2] + sums[3]) / total);
    target.brightness = clamp01((sums[5] + sums[6] + sums[7]) / total);
    target.energy = clamp01(total / (length * 255));
    return ends[2];
};

/**
 * 没有频谱时的退路：把宿主的分段频段（bass/lowMid/mid/vocal/treble，旧宿主只有
 * bass/mid/treble）映射到同一套 uniform 上。宿主的分段频段已经按 Hz 切开并做过
 * 幂次归一化，这里不再二次放大。
 * @returns {boolean} 是否有用到任何有效频段
 */
const measureBands = (bands, target) => {
    if (!bands || typeof bands !== 'object') return false;
    const bass = finiteNumber(bands.bass);
    const lowMid = finiteNumber(bands.lowMid);
    const mid = finiteNumber(bands.mid);
    const vocal = finiteNumber(bands.vocal);
    const treble = finiteNumber(bands.treble);
    if (bass === undefined && lowMid === undefined && mid === undefined
        && vocal === undefined && treble === undefined) {
        return false;
    }

    const b = clamp01(bass ?? 0);
    const t = clamp01(treble ?? 0);
    if (lowMid !== undefined || vocal !== undefined) {
        const l = clamp01(lowMid ?? (b * 0.5 + clamp01(mid ?? 0) * 0.5));
        const m = clamp01(mid ?? 0);
        const v = clamp01(vocal ?? m);
        target.subBass = clamp01(b * 0.92);
        target.bass = b;
        target.lowMid = l;
        target.mid = m;
        target.highMid = clamp01((m + v) * 0.5);
        target.presence = v;
        target.brilliance = clamp01((v + t) * 0.5);
        target.air = t;
        const total = b * 1.2 + l + m + v + t + 1e-6;
        target.warmth = clamp01((b + l) / total);
        target.brightness = clamp01((m + v + t * 0.8) / total);
        target.energy = clamp01((b * 1.2 + l + m + v + t) / 5.8);
        return true;
    }

    // 旧宿主的三段频段：和旧版实现同一套近似，至少保证 8 个 uniform 都有驱动。
    const m = clamp01(mid ?? 0);
    target.subBass = clamp01(b * 0.85);
    target.bass = b;
    target.lowMid = clamp01(b * 0.5 + m * 0.5);
    target.mid = m;
    target.highMid = clamp01(m * 0.5 + t * 0.5);
    target.presence = clamp01(t * 0.85);
    target.brilliance = clamp01(t * 0.7);
    target.air = clamp01(t * 0.55);
    target.warmth = clamp01(b * 0.6);
    target.brightness = t;
    target.energy = clamp01(b * 0.5 + m * 0.3 + t * 0.2);
    return true;
};

/** 一次读取的结果；bands 复用同一个对象，调用方不要保留引用。 */
export const createSonicAudio = ({ sensitivity = FLUX_SENSITIVITY } = {}) => {
    const smoothed = emptyBands();
    const raw = emptyBands();
    const fluxHistory = new Float32Array(FLUX_HISTORY);
    let fluxCursor = 0;
    let fluxSmoothed = 0;
    let fluxPrevious = 0;
    let beatHold = 0;
    let previousSpectrum = new Uint8Array(0);
    let fluxBins = 0;
    let spectrumPrimed = false;
    let previousFallbackLow = 0;
    let previousFallbackHigh = 0;
    let fallbackPrimed = false;

    const lowerThresholdMultiplier = Math.max(0.1, 5 - sensitivity * 4);

    /**
     * @param {{ getSpectrum?: () => Uint8Array | null, getBands?: () => object }} source
     * @param {number} dt 秒
     * @param {boolean} enabled false 时（暂停）目标归零，不触发节拍
     */
    const read = (source, dt, enabled) => {
        const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
        let live = false;
        let pulseFlux = 0;

        if (enabled && source) {
            const spectrum = typeof source.getSpectrum === 'function' ? source.getSpectrum() : null;
            if (spectrum && spectrum.length > 0) {
                fluxBins = measureSpectrum(spectrum, raw);
                live = fluxBins > 0;
                if (live) {
                    fallbackPrimed = false;
                    if (!spectrumPrimed || previousSpectrum.length !== fluxBins) {
                        // 第一帧 / 恢复播放 / 频谱长度变了：先记基准，不把整段上升算成一次鼓点。
                        previousSpectrum = new Uint8Array(fluxBins);
                        spectrumPrimed = true;
                        for (let index = 0; index < fluxBins; index += 1) {
                            previousSpectrum[index] = spectrum[index] || 0;
                        }
                    } else {
                        for (let index = 0; index < fluxBins; index += 1) {
                            const delta = (spectrum[index] || 0) - previousSpectrum[index];
                            if (delta > 0) pulseFlux += delta / 255;
                            previousSpectrum[index] = spectrum[index] || 0;
                        }
                    }
                }
            } else if (typeof source.getBands === 'function') {
                live = measureBands(source.getBands(), raw);
                if (live) {
                    spectrumPrimed = false;
                    const low = (raw.bass + raw.lowMid) * 0.5;
                    const high = (raw.mid + raw.highMid) * 0.5;
                    if (fallbackPrimed) {
                        pulseFlux = Math.max(0, low - previousFallbackLow)
                            + Math.max(0, high - previousFallbackHigh);
                    }
                    fallbackPrimed = true;
                    previousFallbackLow = low;
                    previousFallbackHigh = high;
                }
            }
        }

        const alpha = 1 - Math.pow(1 - SMOOTHING_PER_FRAME, step * 60);
        for (const key of BAND_KEYS) {
            smoothed[key] += ((live ? raw[key] : 0) - smoothed[key]) * alpha;
        }

        let pulse = null;
        if (live && step > 0) {
            const fluxAlpha = 1 - Math.pow(0.6, step * 60);
            fluxSmoothed += (pulseFlux - fluxSmoothed) * fluxAlpha;
            fluxHistory[fluxCursor] = fluxSmoothed;
            fluxCursor = (fluxCursor + 1) % FLUX_HISTORY;

            let sum = 0;
            for (let index = 0; index < FLUX_HISTORY; index += 1) sum += fluxHistory[index];
            const mean = sum / FLUX_HISTORY;
            let variance = 0;
            for (let index = 0; index < FLUX_HISTORY; index += 1) {
                const diff = fluxHistory[index] - mean;
                variance += diff * diff;
            }
            const threshold = Math.max(0.1, mean + Math.sqrt(variance / FLUX_HISTORY) * lowerThresholdMultiplier);

            beatHold = Math.max(0, beatHold - step * 60);
            if (fluxPrevious > threshold && fluxPrevious >= fluxSmoothed && beatHold <= 0) {
                pulse = { flux: fluxPrevious };
                beatHold = BEAT_HOLD_FRAMES;
            }
            fluxPrevious = fluxSmoothed;
        } else if (!live) {
            /*
             * 暂停/无信号：把通量节拍状态整个清掉。否则恢复播放的第一帧，
             * 上一首歌的峰值还会被当成「正在回落」的峰，补触发一个旧鼓点。
             */
            fluxSmoothed = 0;
            fluxPrevious = 0;
            beatHold = 0;
            fluxHistory.fill(0);
            fluxCursor = 0;
            spectrumPrimed = false;
            fallbackPrimed = false;
            previousSpectrum = new Uint8Array(0);
            previousFallbackLow = 0;
            previousFallbackHigh = 0;
        } else {
            fluxPrevious = fluxSmoothed;
        }

        return { bands: smoothed, live, pulse };
    };

    return { read };
};

// Audio-reactive envelopes shared by the city camera, hall stage and LED/dot spectrum displays.

import { clamp, hashInts, mulberry32 } from './util.mjs';

export class LiveAudio {
    constructor(seed) {
        this.seed = hashInts(seed);
        this.lastTimestamp = null;
        this.lastBeatAt = -1e9;
        this.bassAverage = 0.12;
        this.pulse = 0;
        this.level = 0.25;
        this.columns = null;
    }

    /**
     * Call once per frame before sampling. Onsets are detected from the host's bass band so the
     * visuals also work on hosts without stored beat analysis. Static previews use a seeded pose.
     */
    update(ctx, timestamp, time, staticMode) {
        let bands = { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 };
        try {
            const value = ctx.audio?.getBands?.();
            if (value) bands = value;
        } catch {
            // Keep silence if a host cannot expose analyser bands; the seeded preview pattern still draws.
        }
        const dt = this.lastTimestamp === null ? 0 : Math.max(0, Math.min(0.1, (timestamp - this.lastTimestamp) / 1000));
        this.lastTimestamp = timestamp;
        const bass = clamp(Number(bands.bass) || 0);
        const lowMid = clamp(Number(bands.lowMid) || 0);
        const mid = clamp(Number(bands.mid) || 0);
        const vocal = clamp(Number(bands.vocal) || 0);
        const treble = clamp(Number(bands.treble) || 0);
        this.bands = { bass, lowMid, mid, vocal, treble };
        const live = bass + lowMid + mid + vocal + treble;
        this.level = clamp(live / 5);
        if (!staticMode && this.level > 0.0001) {
            this.bassAverage = this.bassAverage * 0.94 + bass * 0.06;
            const hit = bass > Math.max(0.16, this.bassAverage * 1.2);
            if (hit && timestamp - this.lastBeatAt > 145) {
                this.lastBeatAt = timestamp;
                this.pulse = 1;
            }
        }
        if (staticMode) this.pulse = 0;
        else if (dt > 0) this.pulse = Math.max(0, this.pulse * Math.exp(-dt / 0.15));
    }

    /** Return a normalized, gently moving per-column energy array (no mutations leak to callers). */
    energies(ctx, time, count) {
        const n = Math.max(1, count | 0);
        const target = new Float32Array(n);
        const b = this.bands ?? { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 };
        const liveEnergy = b.bass + b.lowMid + b.mid + b.vocal + b.treble;
        let spectrum = null;
        try {
            spectrum = liveEnergy > 0.002 ? ctx.audio?.getSpectrum?.() : null;
        } catch {
            spectrum = null;
        }
        const rng = mulberry32(this.seed ^ 0x51ed270b);
        const phases = Array.from({ length: 5 }, () => rng() * Math.PI * 2);
        for (let j = 0; j < n; j += 1) {
            const u = n === 1 ? 0 : j / (n - 1);
            let value;
            if (spectrum && spectrum.length > 8) {
                // Log-frequency mapping: bass columns are wider, treble gets a fair share of columns.
                const lo = Math.log(1.15);
                const hi = Math.log(Math.max(16, Math.min(spectrum.length - 1, spectrum.length * 0.72)));
                const at = Math.exp(lo + (hi - lo) * u);
                const i0 = Math.min(spectrum.length - 1, Math.floor(at));
                const raw = (spectrum[i0] / 255) * (0.72 + 0.25 * Math.sin(time * 5.7 + phases[j % 5]));
                value = Math.pow(clamp(raw), 0.68) * 1.35 + 0.06;
            } else {
                const band = u < 0.22 ? b.bass : u < 0.47 ? b.lowMid : u < 0.7 ? b.mid : u < 0.88 ? b.vocal : b.treble;
                // A quiet seeded undulation keeps the display alive in intros, silence and previews.
                const breath = 0.5 + 0.5 * Math.sin(time * (1.25 + 1.9 * u) + phases[j % 5] + u * 7.2);
                const synthetic = 0.12 + 0.5 * breath * (0.55 + 0.45 * Math.sin(time * 0.63 + j * 1.83) ** 2);
                value = liveEnergy > 0.002 ? (0.12 + band * 1.45) * (0.55 + 0.45 * breath) : synthetic;
            }
            target[j] = clamp(value, 0.04, 1);
        }
        if (!this.columns || this.columns.length !== n) this.columns = target;
        else {
            const damping = liveEnergy > 0.002 ? 0.72 : 1;
            for (let j = 0; j < n; j += 1) this.columns[j] = this.columns[j] * (1 - damping) + target[j] * damping;
        }
        return this.columns;
    }
}

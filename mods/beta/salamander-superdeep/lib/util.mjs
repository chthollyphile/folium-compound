// Shared math, colour and deterministic-random helpers for the SuperDeep renderers.

export const TAU = Math.PI * 2;

export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const fract = (x) => x - Math.floor(x);

export const smoothstep = (edge0, edge1, x) => {
    if (edge0 === edge1) return x < edge0 ? 0 : 1;
    const t = clamp((x - edge0) / (edge1 - edge0));
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * (3 - 2 * t);
};

export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInCubic = (t) => Math.pow(clamp(t), 3);
export const easeInQuad = (t) => Math.pow(clamp(t), 2);
export const easeOutQuint = (t) => 1 - Math.pow(1 - clamp(t), 5);
export const easeInOutCubic = (t) => {
    const u = clamp(t);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
export const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;

/** FNV-1a over a string, returned unsigned. */
export const hashString = (value) => {
    let h = 0x811c9dc5;
    const text = String(value ?? '');
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
};

/** Avalanche a list of integers into one unsigned 32-bit seed. */
export const hashInts = (...values) => {
    let h = 0x9e3779b9;
    for (const value of values) {
        let k = (Number(value) | 0) + 0x7f4a7c15;
        k = Math.imul(k ^ (k >>> 16), 0x85ebca6b);
        k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35);
        h ^= k ^ (k >>> 16);
        h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
        h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
        h ^= h >>> 15;
    }
    return h >>> 0;
};

/** Small, fast deterministic PRNG with the usual [0, 1) float and range helpers. */
export const mulberry32 = (seed) => {
    let a = seed >>> 0;
    const next = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.range = (lo, hi) => lo + (hi - lo) * next();
    next.int = (lo, hi) => Math.floor(next.range(lo, hi + 1));
    next.pick = (items) => items[Math.floor(next() * items.length)];
    next.chance = (probability) => next() < probability;
    next.sign = () => (next() < 0.5 ? -1 : 1);
    return next;
};

export const rgba = (rgb, alpha) => {
    const a = Math.round(clamp(alpha) * 10000) / 10000;
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
};

export const rgb = (rgbValue, alpha = 1) => rgba(rgbValue, alpha);

export const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Parse the CSS colours the host puts in a theme. Unknown forms fall back to dark. */
export const cssColorLuminance = (value) => {
    const text = String(value ?? '').trim();
    let m = /^#([0-9a-f]{6})$/i.exec(text);
    if (m) {
        return luminance(parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16));
    }
    m = /^#([0-9a-f]{3})$/i.exec(text);
    if (m) {
        return luminance(parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16));
    }
    m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text);
    if (m) return luminance(Number(m[1]), Number(m[2]), Number(m[3]));
    return 0;
};

/** Read the CSS colours themes and wordColors actually use; null when the form is unknown. */
export const parseCssColor = (value) => {
    const text = String(value ?? '').trim();
    let m = /^#([0-9a-f]{6})$/i.exec(text);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
    m = /^#([0-9a-f]{3})$/i.exec(text);
    if (m) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
    m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text);
    if (m) return [Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))];
    return null;
};

/** Turn a host CSS colour into an rgba() string with the given alpha; unknown forms pass through. */
export const withAlpha = (value, alpha) => {
    const color = parseCssColor(value);
    return color ? rgba(color, alpha) : String(value ?? '');
};

/**
 * Keep a host keyword colour recognisable on our paper or ink slab. If the supplied colour is too
 * close in luminance to the background, move it just far enough toward black/white to stay readable.
 * Colours with enough contrast are returned as rgb(r,g,b).
 */
export const readableOn = (value, backgroundRgb, minimumDelta = 0.24) => {
    const color = parseCssColor(value);
    if (!color) return String(value ?? '');
    const background = luminance(backgroundRgb[0], backgroundRgb[1], backgroundRgb[2]);
    const current = luminance(color[0], color[1], color[2]);
    if (Math.abs(current - background) >= minimumDelta) return `rgb(${color[0]},${color[1]},${color[2]})`;
    const target = background > 0.5 ? [0, 0, 0] : [255, 255, 255];
    let lo = 0;
    let hi = 1;
    let best = target;
    for (let i = 0; i < 20; i += 1) {
        const mid = (lo + hi) * 0.5;
        const mixed = color.map((channel, index) => Math.round(lerp(channel, target[index], mid)));
        const lum = luminance(mixed[0], mixed[1], mixed[2]);
        if (Math.abs(lum - background) >= minimumDelta) {
            best = mixed;
            hi = mid;
        } else {
            lo = mid;
        }
    }
    return `rgb(${best[0]},${best[1]},${best[2]})`;
};

export const mod = (n, m) => ((n % m) + m) % m;
export const deg = (radians) => (radians * 180) / Math.PI;

/** A short title for UI headers: the first few visible graphemes. */
export const truncateGraphemes = (text, limit) => {
    const chars = Array.from(String(text ?? '').trim());
    return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : chars.join('');
};

// mods/visualizer-lanterne/lanternRandom.mjs
// 种子伪随机与一维平滑噪声：同一首歌、同一盏灯每次画出来都一样，
// 拖动进度、改窗口大小、导出得到的是同一帧。

/** 32 位 FNV-1a。 */
export const hashString = (text) => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
};

/** mulberry32：返回一个 [0, 1) 的随机数函数。 */
export const createRandom = (seed) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/** 由几个部分派生的独立随机流：同一组部分永远给出同一串数。 */
export const hashRandom = (...parts) => createRandom(hashString(parts.join('|')));

export const between = (random, min, max) => min + (max - min) * random();

/** 三条正弦叠成的一维噪声，约在 -1..1。 */
export const n1 = (t) => Math.sin(t * 1.7) * 0.5 + Math.sin(t * 3.11 + 1.7) * 0.32 + Math.sin(t * 5.83 + 4.2) * 0.18;

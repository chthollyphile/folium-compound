// public/mods/builtin/particles3d/lib/seedHash.mjs
// 逐字移植自 Folia 社区版 src/components/visualizer/visualizerSeedHash.ts（只取用到的 FNV-1a）。

/** FNV-1a 32 位字符串散列。 */
export const hashVisualizerSeed = (value) => {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

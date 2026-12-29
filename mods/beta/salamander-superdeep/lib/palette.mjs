// Monochrome paper/ink palette and host-font helpers shared by all four effects.

import { clamp, cssColorLuminance } from './util.mjs';

export const getPalette = (folium, ctx) => {
    const theme = ctx.getTheme();
    const daylight = typeof theme.isDaylight === 'boolean'
        ? theme.isDaylight
        : cssColorLuminance(theme.backgroundColor) > 0.55;
    const dark = !daylight;
    const stack = folium?.theme?.resolveFontStack?.(theme)
        ?? theme.fontFamily
        ?? (theme.fontStyle === 'serif' ? 'Georgia, serif' : theme.fontStyle === 'mono' ? 'Consolas, monospace' : '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif');
    let weight = 650;
    try {
        weight = folium?.theme?.resolveFontWeight?.(theme, 650) ?? theme.fontWeight ?? 650;
    } catch {
        weight = theme.fontWeight ?? 650;
    }
    const scale = clamp(Number(ctx.getDisplay?.().lyricsFontScale) || 1, 0.7, 1.6);
    return {
        dark,
        paper: dark ? [2, 2, 3] : [255, 255, 255],
        ink: dark ? [244, 244, 246] : [8, 8, 10],
        slab: dark ? [255, 255, 255] : [0, 0, 0],
        onSlab: dark ? [0, 0, 0] : [255, 255, 255],
        stack,
        weight,
        fontScale: scale,
    };
};

export const fontString = (palette, size, weight = palette.weight) => `${weight} ${Math.max(1, size)}px ${palette.stack}`;

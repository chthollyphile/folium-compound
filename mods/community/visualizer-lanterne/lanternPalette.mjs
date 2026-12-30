// mods/visualizer-lanterne/lanternPalette.mjs
// 内置的两套配色：暗色（夜）与亮色（昼）。只按主题的明暗挑一套，不读主题的强调色 / 主色——
// 河、夜空、莲瓣与灯火的颜色是这一档画面自己的事，换主题配色不该把河灯换色。
// 字符串给渐变用，`[r, g, b]` 给光晕精灵和混色用。

import { levelRgb, mixRgb } from './lanternColor.mjs';

/** 暗色：深蓝的夜空与水面，灯火与字是暖白到金。 */
const nightPalette = () => ({
    daylight: false,
    lanternRgb: [255, 207, 110],
    flameRgb: [255, 240, 190],
    starRgb: [255, 246, 224],
    rippleRgb: [176, 198, 234],
    surfaceRgb: [150, 200, 255],
    glitterRgb: [255, 246, 224],
    skyTop: '#060818',
    skyMid: '#182750',
    skyLow: '#24365f',
    waterTop: '#12224a',
    waterMid: '#0d1b3a',
    waterBottom: '#060a18',
    ridgeFar: '#0c1531',
    ridgeNear: '#070d20',
    ridgeFarTop: '#14224a',
    ridgeNearTop: '#0a1226',
    seamTop: 'rgba(6, 10, 26, 0.55)',
    seamFade: 'rgba(6, 10, 26, 0)',
    shadow: 'rgba(3, 6, 14, 0.5)',
    vignette: 'rgba(2, 4, 12, 0.6)',
    // 莲瓣四层，没点亮是暗红，点亮转暖橙。
    petals: {
        back: [[150, 46, 78], [214, 84, 104]],
        mid: [[186, 60, 90], [255, 122, 92]],
        front: [[168, 50, 80], [255, 140, 90]],
        front2: [[196, 66, 92], [255, 168, 110]],
    },
    // 字的亮/暗两态：亮态由上到下是暖白 → 灯火金，暗态是水面的冷色。
    textWarm: { top: [255, 246, 207], mid: [255, 207, 110], bottom: [255, 154, 61] },
    textCool: { top: [200, 216, 244], mid: [176, 198, 234], bottom: [140, 164, 206] },
    wickRgb: [176, 198, 234],
});

/**
 * 亮色：晴天的蓝天、蓬松的白云、暖白的太阳、蓝的远山与湖水；
 * 莲瓣是粉白花瓣裹着暖白灯芯，灯火和光晕是暖白偏粉。
 * 字在日光下的蓝水上要读得清，所以用深墨蓝到赭红。
 */
const dayPalette = () => {
    const inkRgb = [30, 42, 70];
    const coolRgb = [66, 92, 128];
    return {
        daylight: true,
        lanternRgb: [255, 208, 186],
        flameRgb: [255, 250, 232],
        starRgb: [255, 255, 255],
        rippleRgb: [255, 255, 255],
        surfaceRgb: [238, 250, 255],
        glitterRgb: [255, 252, 240],
        skyTop: '#2d86e6',
        skyMid: '#72b8f7',
        skyLow: '#cde6fd',
        cloudLight: '#fffef9',
        cloudMid: '#eef6ff',
        cloudShade: '#c6ddf3',
        // 向阳面云顶镀一层很淡的暖奶油色，与背光蓝灰形成层次。
        cloudWarm: '#fff4de',
        hazeRgb: [222, 240, 254],
        sunCore: '#ffffff',
        sunMid: '#fffbe6',
        sunEdge: '#ffeab5',
        sunHaloRgb: [255, 244, 210],
        waterTop: '#8ec7f0',
        waterMid: '#4c9de6',
        waterBottom: '#2d7fc9',
        ridgeFar: '#a9cdf0',
        ridgeNear: '#6a9fda',
        ridgeFarTop: '#93bee9',
        ridgeNearTop: '#5f96d3',
        ridgeMid: '#84b5e6',
        ridgeMidTop: '#72a8df',
        seamTop: 'rgba(232, 244, 255, 0.54)',
        seamFade: 'rgba(232, 244, 255, 0)',
        shadow: 'rgba(30, 80, 140, 0.16)',
        vignette: 'rgba(24, 70, 130, 0.12)',
        petals: {
            back: [[226, 172, 196], [236, 124, 170]],
            mid: [[232, 180, 202], [248, 152, 188]],
            front: [[220, 166, 190], [253, 172, 198]],
            front2: [[238, 190, 210], [255, 206, 214]],
        },
        textWarm: {
            top: inkRgb,
            mid: mixRgb(inkRgb, [120, 66, 84], 0.35),
            bottom: mixRgb(inkRgb, [124, 58, 62], 0.6),
        },
        textCool: { top: coolRgb, mid: coolRgb, bottom: coolRgb },
        // 未点亮时灯芯座与灯芯的颜色：夜里是水面的冷蓝，白天用暖色，免得粉瓣中间立一块灰。
        wickRgb: [196, 140, 162],
    };
};

/** 主题明暗 → 内置的那一套配色（亮色主题取昼，其余取夜）。 */
export const resolvePalette = (theme) => (Boolean(theme?.isDaylight) ? dayPalette() : nightPalette());

/**
 * 旋钮「灯火亮度」落到画面上：把灯火与火苗的颜色按 `glow` 压暗或提亮（`levelRgb`），
 * 光晕与倒影的透明度在调用处另乘同一个 `glow`。配色其余部分（夜空、水、莲瓣）
 * 不随它动——这是「灯火」的亮度，不是整屏的亮度。
 */
export const withGlow = (palette, glow) => ({
    ...palette,
    lanternRgb: levelRgb(palette.lanternRgb, glow),
    flameRgb: levelRgb(palette.flameRgb, glow),
});

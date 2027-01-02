// Look presets (built-in and user-saved) and appearance-only JSON export/import.
//
// A preset is a patch of appearance settings written through `settings.set`,
// so the host normalises every value and the panel repaints from its
// `onChange`. Only appearance keys (colours, opacity, blur, border, shadow)
// travel through presets and the JSON document: layout, button visibility and
// side-panel tab settings stay untouched.

import { KEY, DEFAULTS, createSettingsSchema } from './schema.mjs?v=2.6.7';
import { L } from './text.mjs?v=2.6.7';

const FIELDS = new Map(createSettingsSchema().map((field) => [field.key, field]));
const HEX = /^#[0-9a-f]{6}$/;

/** The only settings keys presets and JSON export / import may touch. */
export const APPEARANCE_KEYS = Object.freeze([
    KEY.followThemeColor,
    KEY.globalTintEnabled,
    KEY.globalTint,
    KEY.globalOpacityEnabled,
    KEY.globalOpacity,
    KEY.globalBlurEnabled,
    KEY.globalBlur,
    KEY.globalBorderEnabled,
    KEY.globalBorderOpacity,
    KEY.globalShadowEnabled,
    KEY.timeColor,
    KEY.timeColorOpacity,
    KEY.barTintEnabled,
    KEY.barTint,
    KEY.barTintOpacity,
    KEY.barBlur,
    KEY.islandTint,
    KEY.paletteTintEnabled,
    KEY.paletteTint,
    KEY.paletteTintOpacity,
    KEY.paletteBlur,
    KEY.palettePinnedTint,
    KEY.paletteBackdropEnabled,
    KEY.paletteBackdropOpacity,
    KEY.panelToggleTintEnabled,
    KEY.panelToggleTint,
    KEY.panelToggleTintOpacity,
    KEY.panelToggleBlur,
    KEY.sidePanelTintEnabled,
    KEY.sidePanelTint,
    KEY.sidePanelTintOpacity,
    KEY.sidePanelBlur,
]);
const APPEARANCE = new Set(APPEARANCE_KEYS);

export const CUSTOM_NAME_MAX = 30;
export const MAX_CUSTOM_PRESETS = 20;

export const PRESETS = [
    {
        id: 'glass',
        label: L('极透玻璃', 'Ultra glass'),
        description: L('跟随主题色，极低模糊与透明度', 'Theme-coloured, very low blur and opacity'),
        values: {
            [KEY.followThemeColor]: true,
            [KEY.globalTintEnabled]: true,
            [KEY.globalTint]: '#000000',
            [KEY.globalOpacityEnabled]: true,
            [KEY.globalOpacity]: 0,
            [KEY.globalBlurEnabled]: true,
            [KEY.globalBlur]: 4,
            [KEY.globalBorderEnabled]: true,
            [KEY.globalBorderOpacity]: 10,
            [KEY.globalShadowEnabled]: true,
            [KEY.timeColor]: true,
            [KEY.timeColorOpacity]: 80,
            [KEY.barTintEnabled]: true,
            [KEY.barTint]: '#000000',
            [KEY.barTintOpacity]: 35,
            [KEY.barBlur]: 16,
            [KEY.islandTint]: true,
            [KEY.paletteTintEnabled]: true,
            [KEY.paletteTint]: '#000000',
            [KEY.paletteTintOpacity]: 35,
            [KEY.paletteBlur]: 16,
            [KEY.palettePinnedTint]: true,
            [KEY.paletteBackdropEnabled]: true,
            [KEY.paletteBackdropOpacity]: 35,
            [KEY.panelToggleTintEnabled]: true,
            [KEY.panelToggleTint]: '#000000',
            [KEY.panelToggleTintOpacity]: 35,
            [KEY.panelToggleBlur]: 16,
            [KEY.sidePanelTintEnabled]: true,
            [KEY.sidePanelTint]: '#000000',
            [KEY.sidePanelTintOpacity]: 35,
            [KEY.sidePanelBlur]: 16,
        },
    },
    {
        id: 'dark',
        label: L('深色沉浸', 'Dark immersive'),
        description: L('深色底，高模糊，沉浸感最强', 'Dark tint, high blur, deeply immersive'),
        values: {
            [KEY.followThemeColor]: false,
            [KEY.globalTintEnabled]: true,
            [KEY.globalTint]: '#0b0b12',
            [KEY.globalOpacityEnabled]: false,
            [KEY.globalOpacity]: 80,
            [KEY.globalBlurEnabled]: true,
            [KEY.globalBlur]: 40,
            [KEY.globalBorderEnabled]: true,
            [KEY.globalBorderOpacity]: 15,
            [KEY.globalShadowEnabled]: true,
            [KEY.timeColor]: true,
            [KEY.timeColorOpacity]: 80,
            [KEY.barTintEnabled]: true,
            [KEY.barTint]: '#0b0b12',
            [KEY.barTintOpacity]: 40,
            [KEY.barBlur]: 24,
            [KEY.islandTint]: true,
            [KEY.paletteTintEnabled]: true,
            [KEY.paletteTint]: '#0b0b12',
            [KEY.paletteTintOpacity]: 80,
            [KEY.paletteBlur]: 24,
            [KEY.palettePinnedTint]: true,
            [KEY.paletteBackdropEnabled]: true,
            [KEY.paletteBackdropOpacity]: 65,
            [KEY.panelToggleTintEnabled]: true,
            [KEY.panelToggleTint]: '#0b0b12',
            [KEY.panelToggleTintOpacity]: 80,
            [KEY.panelToggleBlur]: 24,
            [KEY.sidePanelTintEnabled]: true,
            [KEY.sidePanelTint]: '#0b0b12',
            [KEY.sidePanelTintOpacity]: 80,
            [KEY.sidePanelBlur]: 24,
        },
    },
];

const normalizeValue = (field, raw) => {
    if (field.type === 'boolean') {
        if (typeof raw === 'boolean') return raw;
        if (raw === 'true' || raw === 'false') return raw === 'true';
        throw new Error(`bad boolean for ${field.key}`);
    }
    if (field.type === 'number') {
        const number = Number(raw);
        if (typeof raw !== 'number' || !Number.isFinite(number)) throw new Error(`bad number for ${field.key}`);
        const min = field.min ?? number;
        const max = field.max ?? number;
        let clamped = Math.min(max, Math.max(min, number));
        const step = Number(field.step) || 0;
        if (step > 0) clamped = Math.round((clamped - min) / step) * step + min;
        return clamped;
    }
    if (field.type === 'color') {
        const text = String(raw ?? '').trim().toLowerCase();
        if (!HEX.test(text)) throw new Error(`bad colour for ${field.key}`);
        return text;
    }
    if (field.type === 'text') {
        if (typeof raw !== 'string') throw new Error(`bad text for ${field.key}`);
        return raw;
    }
    return raw;
};

/** The appearance keys of a full values object, validated. */
export const appearanceValues = (values = {}) => {
    const out = {};
    for (const key of APPEARANCE_KEYS) {
        const field = FIELDS.get(key);
        out[key] = field ? normalizeValue(field, values[key] ?? DEFAULTS[key]) : values[key] ?? DEFAULTS[key];
    }
    return out;
};

/** True when two values objects have the same appearance. */
export const sameAppearance = (a, b) => JSON.stringify(appearanceValues(a)) === JSON.stringify(appearanceValues(b));

/** The appearance-only JSON document for the current values. */
export const exportSettings = (values = {}, name = '') => {
    const doc = { mod: 'control-bar-tweaks', format: 2 };
    const clean = normalizePresetName(name);
    if (clean) doc.name = clean;
    doc.settings = appearanceValues(values);
    return JSON.stringify(doc, null, 2);
};

/** The appearance patch found in a JSON document; throws when there is none. */
export const parseSettings = (text) => {
    let data;
    try {
        data = JSON.parse(String(text ?? '').trim());
    } catch {
        throw new Error('invalid JSON');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object');
    const source =
        data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings) ? data.settings : data;
    const patch = {};
    for (const [key, raw] of Object.entries(source)) {
        if (!APPEARANCE.has(key)) continue;
        const field = FIELDS.get(key);
        if (!field) continue;
        patch[key] = normalizeValue(field, raw);
    }
    if (Object.keys(patch).length === 0) throw new Error('no appearance settings');
    return patch;
};

/** `{ name, patch }` from a pasted config; the name may be empty. */
export const parseImport = (text) => {
    const patch = parseSettings(text);
    let name = '';
    try {
        const data = JSON.parse(String(text ?? '').trim());
        if (data && typeof data === 'object' && !Array.isArray(data) && typeof data.name === 'string') {
            name = normalizePresetName(data.name);
        }
    } catch {
        /* parseSettings already validated the JSON */
    }
    return { name, patch };
};

export const normalizePresetName = (raw) =>
    String(raw ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CUSTOM_NAME_MAX);

const parseCustomEntry = (entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const name = normalizePresetName(entry.name);
    if (!name) return null;
    const source = entry.values && typeof entry.values === 'object' && !Array.isArray(entry.values) ? entry.values : null;
    if (!source) return null;
    const values = {};
    for (const [key, raw] of Object.entries(source)) {
        if (!APPEARANCE.has(key)) continue;
        const field = FIELDS.get(key);
        if (!field) continue;
        try {
            values[key] = normalizeValue(field, raw);
        } catch {
            /* skip a bad value */
        }
    }
    if (Object.keys(values).length === 0) return null;
    return { name, values };
};

/** The stored custom presets (`[{ name, values }]`), dropping broken entries. */
export const parseCustomPresets = (raw) => {
    let data;
    try {
        data = JSON.parse(String(raw ?? '[]'));
    } catch {
        return [];
    }
    if (!Array.isArray(data)) return [];
    const out = [];
    for (const entry of data) {
        const clean = parseCustomEntry(entry);
        if (clean) out.push(clean);
    }
    return out.slice(-MAX_CUSTOM_PRESETS);
};

export const serializeCustomPresets = (list = []) => JSON.stringify(list);

/** Add (or replace same-name) a custom preset; values are appearance-only. */
export const addCustomPreset = (list, name, values) => {
    const clean = normalizePresetName(name);
    if (!clean) throw new Error('empty preset name');
    const patch = {};
    for (const key of APPEARANCE_KEYS) {
        if (!(key in values)) continue;
        const field = FIELDS.get(key);
        if (!field) continue;
        patch[key] = normalizeValue(field, values[key]);
    }
    if (Object.keys(patch).length === 0) throw new Error('no appearance settings');
    const next = (Array.isArray(list) ? list : []).filter((entry) => entry && entry.name !== clean);
    next.push({ name: clean, values: patch });
    return next.slice(-MAX_CUSTOM_PRESETS);
};

/** Remove a custom preset by name (the built-in ones live in PRESETS). */
export const removeCustomPreset = (list, name) =>
    (Array.isArray(list) ? list : []).filter((entry) => entry && entry.name !== name);

/** The first free "预设 N" name in the list. */
export const nextPresetName = (list = [], zh = true) => {
    const names = new Set((Array.isArray(list) ? list : []).map((entry) => entry && entry.name));
    const base = zh ? '预设' : 'Preset';
    for (let index = 1; index < 1000; index += 1) {
        const candidate = `${base} ${index}`;
        if (!names.has(candidate)) return candidate;
    }
    return `${base} ${Date.now()}`;
};

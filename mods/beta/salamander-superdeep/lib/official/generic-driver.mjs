// JS host for the lyric-reactive ABI inside official stage-generic.wasm.
// allocates its inputs in the WASM linear memory and returns the official LsFrameView each draw.

export const createGenericDriver = (app) => {
    app.memory.grow(96);
    let cursor = app.memory.buffer.byteLength - 131072;
    const align = () => { cursor = (cursor + 15) & ~15; return cursor; };
    const f32 = (values) => { const p = align(); new Float32Array(app.memory.buffer, p, values.length).set(values); cursor += values.length * 4; return p; };
    const i32 = (values) => { const p = align(); new Int32Array(app.memory.buffer, p, values.length).set(values); cursor += values.length * 4; return p; };

    const build = (spec) => {
        const { width = 1280, height = 720, safeTop = 80, safeBottom = 600, lines, kind = 0 } = spec;
        // Input records deliberately accept pre-flattened public-format arrays. The demo probe uses
        // one line/word/glyph; Folia preparation will provide the complete arrays.
        const glyphCount = spec.glyphData.length / 5;
        const params = align();
        const dv = new DataView(app.memory.buffer);
        dv.setFloat32(params + 0, width, true); dv.setFloat32(params + 4, height, true);
        dv.setFloat32(params + 8, safeTop, true); dv.setFloat32(params + 12, safeBottom, true);
        dv.setInt32(params + 16, 2048, true); dv.setInt32(params + 20, 4096, true);
        dv.setInt32(params + 24, 104, true); dv.setFloat32(params + 28, 80, true);
        dv.setInt32(params + 32, spec.lineWordStart.length - 1, true);
        dv.setInt32(params + 36, spec.wordGlyphStart.length - 1, true);
        dv.setInt32(params + 40, glyphCount, true);
        dv.setInt32(params + 44, 0, true); dv.setInt32(params + 48, 0, true); dv.setInt32(params + 52, kind, true);
        cursor += 56;
        const lineWordStart = i32(spec.lineWordStart);
        const wordGlyphStart = i32(spec.wordGlyphStart);
        const lineTimes = f32(spec.lineTimes);
        const lineFlags = i32(spec.lineFlags);
        const glyphData = f32(spec.glyphData);
        const stage = app.ls_stage_build(params, lineWordStart, wordGlyphStart, lineTimes, lineFlags, glyphData, 0, 0);
        if (!stage) throw Error('generic ls_stage_build rejected the lyric scene');
        lastBuiltKind = kind;
        return stage;
    };

    const frame = app.ls_frame_new();
    const out = align();
    new Uint32Array(app.memory.buffer, out, 16).fill(0);
    let stage = 0;
    let slotsPtr = 0;
    let slotCount = 0;

    let lastAtlasInfo = null;
    let lastBuiltKind = null;
    return {
        get kind() { return lastBuiltKind; },
        atlasInfo: () => lastAtlasInfo,
        builtInfo: () => ({ kind: lastBuiltKind, slots: slotCount, stage }),
        debugVertices: () => {
            const v = new Uint32Array(app.memory.buffer, out, 9);
            return v[5] ? Array.from(new Float32Array(app.memory.buffer, v[4], v[5] * 11)) : [];
        },
        debugView: () => Array.from(new Uint32Array(app.memory.buffer, out, 9)),
        build(spec) {
            stage && app.ls_stage_free(stage);
            stage = build(spec);
            slotsPtr = i32(spec.keySlots);
            slotCount = spec.keySlots.length;
            return { stage, usesCity: app.ls_stage_uses_city(stage) };
        },
        render(t, light) {
            if (!stage) return null;
            app.ls_frame_set_invert(frame, +light);
            app.ls_frame_render(frame, stage, slotsPtr, slotCount, t, 0, 1, 0, 0, 1, 0, 0, out);
            return Array.from(new Uint32Array(app.memory.buffer, out, 9));
        },
        /** Rasterize real Unicode graphemes and let official Rust ls_sdf_build turn them into a texture. */
        async makeAtlasRgba(graphemes, fontSpec = {}) {
            const W = 2048, H = 4096, CELL = 104, COLS = Math.floor(W / CELL);
            const weight = String(fontSpec.weight || 600);
            const family = String(fontSpec.family || '"Microsoft YaHei", "Noto Sans SC", sans-serif');
            const atlasFont = `${weight} 80px ${family}`;
            // Folia custom fonts are registered in the document's font set. Make sure the face is
            // actually loaded before Canvas rasterizes the SDF masks, otherwise it silently draws
            // the fallback font into the native atlas.
            try { if (document.fonts?.load) await document.fonts.load(atlasFont, graphemes.join('') || 'A'); } catch { /* use resolved stack */ }
            try { await document.fonts?.ready; } catch { /* continue with loaded fonts */ }
            const bytes = W * H;
            const base = (app.memory.buffer.byteLength + 65535) & ~65535;
            app.memory.grow(Math.ceil(bytes / 65536) + 8);
            const scratch = new Uint8Array(app.memory.buffer, base, bytes);
            scratch.fill(0);
            const cv = document.createElement('canvas'); cv.width = CELL; cv.height = CELL;
            const c2 = cv.getContext('2d', { willReadFrequently: true });
            for (let slot = 0; slot < graphemes.length && slot < COLS * Math.floor(H / CELL); slot += 1) {
                c2.clearRect(0, 0, CELL, CELL);
                c2.fillStyle = '#fff';
                c2.font = atlasFont;
                c2.textAlign = 'center';
                c2.textBaseline = 'alphabetic';
                c2.fillText(graphemes[slot], CELL * 0.5, CELL * 0.5 + 80 * 0.36);
                const rgba = c2.getImageData(0, 0, CELL, CELL).data;
                const ox = (slot % COLS) * CELL, oy = Math.floor(slot / COLS) * CELL;
                for (let y = 0; y < CELL; y += 1) for (let x = 0; x < CELL; x += 1) scratch[(oy + y) * W + ox + x] = rgba[(y * CELL + x) * 4 + 3];
            }
            app.ls_sdf_build(base, W, H, W, CELL, 12);
            // ls_sdf_build allocates its working buffers and can grow WASM memory, detaching views.
            const sdf = new Uint8Array(app.memory.buffer, base, bytes);
            let nonzero = 0; for (let i = 0; i < CELL * CELL; i += 1) if (sdf[i] > 0 && sdf[i] < 255) nonzero += 1;
            lastAtlasInfo = { nonzero, sample: Array.from(sdf.slice(0, 8)) };
            const result = new Uint8Array(bytes * 4);
            for (let i = 0; i < bytes; i += 1) { result[i * 4] = sdf[i]; result[i * 4 + 3] = 255; }
            return { width: W, height: H, rgba: result };
        },
        destroy() {
            if (stage) { app.ls_stage_free(stage); stage = 0; }
            if (frame) app.ls_frame_free(frame);
        },
    };
};

export const PROBE_SCENE = { lineWordStart: [0, 1], wordGlyphStart: [0, 1], lineTimes: [0, 10], lineFlags: [0], glyphData: [0, 1, 0, 10, 0], keySlots: [0], kind: 1 };

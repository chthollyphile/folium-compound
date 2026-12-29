// 单批实例绘制。微距与俯拍各用一套倒角精度，避免拉远时堆叠过多三角形。
import { W, H, D, visitTiles } from './scene.mjs';
import * as shader from './shaders.mjs';

function box(divisions, radius) {
    const vertices = [], indices = [];
    const half = [W / 2, H / 2, D / 2];
    const rows = divisions * 2 + 2;
    function at(axis, i) {
        const side = i <= divisions ? -1 : 1;
        const edge = Math.min(i, rows - 1 - i) / divisions;
        return side * (half[axis] - radius * edge);
    }
    for (let axis = 0; axis < 3; axis++) {
        const a = (axis + 1) % 3, b = (axis + 2) % 3;
        for (const sign of [-1, 1]) {
            const start = vertices.length / 6;
            for (let i = 0; i < rows; i++) {
                for (let j = 0; j < rows; j++) {
                    const p = [];
                    p[axis] = sign * half[axis];
                    p[a] = at(a, i);
                    p[b] = at(b, j);
                    const q = p.map((v, k) => Math.sign(v) * Math.min(half[k] - radius, Math.abs(v)));
                    const delta = p.map((v, k) => v - q[k]);
                    const len = Math.hypot(...delta);
                    const normal = delta.map(v => v / len);
                    vertices.push(...q.map((v, k) => v + normal[k] * radius), ...normal);
                    if (!i || !j) continue;
                    const end = start + i * rows + j;
                    const first = end - rows - 1;
                    const u = sign > 0 ? end - 1 : first + 1;
                    const v = sign > 0 ? first + 1 : end - 1;
                    indices.push(first, u, end, first, end, v);
                }
            }
        }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

function makeProgram(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            const message = gl.getShaderInfoLog(s);
            gl.deleteShader(s);
            gl.deleteProgram(p);
            throw new Error(message);
        }
        gl.attachShader(p, s);
        gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(p);
        gl.deleteProgram(p);
        throw new Error(message);
    }
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
}

export function createStage(canvas, gl) {
    const release = [];
    const own = (obj, remove) => {
        release.push(() => remove.call(gl, obj));
        return obj;
    };
    const dispose = () => {
        while (release.length) release.pop()();
    };
    function program(vs, fs) {
        const result = makeProgram(gl, vs, fs);
        own(result.p, gl.deleteProgram);
        return result;
    }
    function buffer(type, data, mode = gl.STATIC_DRAW) {
        const b = own(gl.createBuffer(), gl.deleteBuffer);
        gl.bindBuffer(type, b);
        gl.bufferData(type, data, mode);
        return b;
    }
    function texture(unit) {
        const tex = own(gl.createTexture(), gl.deleteTexture);
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
        for (const p of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
        return tex;
    }
    function upload(tex, unit, source) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
    }
    const array = new Float32Array(720 * 16);
    const instances = buffer(gl.ARRAY_BUFFER, array.byteLength, gl.DYNAMIC_DRAW);
    function mesh(divisions, radius) {
        const vao = own(gl.createVertexArray(), gl.deleteVertexArray);
        gl.bindVertexArray(vao);
        const { vertices, indices } = box(divisions, radius);
        buffer(gl.ARRAY_BUFFER, vertices);
        buffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        for (let i = 0; i < 2; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        for (let i = 2; i < 6; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, (i - 2) * 16);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.bindVertexArray(null);
        return { vao, count: indices.length };
    }

    let floor, tiles, shade, finish;
    try {
        floor = program(shader.screen, shader.floorFS);
        tiles = program(shader.tileVS, shader.tileFS);
        shade = program(shader.shadowVS, shader.shadowFS);
        finish = program(shader.screen, shader.finishFS);
    } catch (e) {
        dispose();
        throw e;
    }
    const high = mesh(3, 0.054);
    const low = mesh(1, 0.039);
    const art = texture(0), glyphs = texture(1), color = texture(2);
    const fbo = own(gl.createFramebuffer(), gl.deleteFramebuffer);
    const depth = own(gl.createRenderbuffer(), gl.deleteRenderbuffer);
    let width = 0, height = 0;
    function resize(w, h) {
        width = w;
        height = h;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, color);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('aftertide-framebuffer');
        gl.viewport(0, 0, w, h);
    }
    const atlas = canvas.ownerDocument.createElement('canvas');
    atlas.width = atlas.height = 1024;
    const ink = atlas.getContext('2d');
    let page = -1;
    let fontKey = '';
    function updateText(step, tokens, font) {
        const start = Math.max(0, Math.floor(step / 32) * 32 - 12);
        if (page === start && fontKey === font) return;
        page = start;
        fontKey = font;
        ink.clearRect(0, 0, 1024, 1024);
        ink.textAlign = 'center';
        ink.textBaseline = 'middle';
        ink.fillStyle = 'white';
        for (let i = 0; i < 64 && i + page < tokens.length; i++) {
            const text = tokens[i + page].token;
            ink.font = `600 88px ${font}`;
            const size = Math.min(88, 88 * 108 / Math.max(1, ink.measureText(text).width));
            ink.font = `600 ${size}px ${font}`;
            ink.fillText(text, (i % 8) * 128 + 64, (i >> 3) * 128 + 68, 110);
        }
        upload(glyphs, 1, atlas);
    }

    let used, letterCount, steps;
    function put(x, z, heading, tilt, id, hue, hot, fade, cell) {
        const k = used++ * 16;
        array[k] = x; array[k + 1] = z;
        array[k + 2] = Math.cos(heading); array[k + 3] = Math.sin(heading);
        array[k + 4] = Math.sin(tilt); array[k + 5] = Math.cos(tilt);
        array[k + 6] = Math.abs(id * 7 + 4) % 19; array[k + 7] = cell;
        const slot = id - page;
        array[k + 8] = cell < 0 && id < letterCount && slot >= 0 && slot < 64 ? slot : -1;
        array[k + 9] = hue; array[k + 10] = hot; array[k + 11] = fade;
        const ink = array[k + 8] >= 0 ? steps[id]?.ink : null;
        array[k + 12] = ink?.rgb[0] ?? 0;
        array[k + 13] = ink?.rgb[1] ?? 0;
        array[k + 14] = ink?.rgb[2] ?? 0;
        array[k + 15] = ink ? (ink.bright ? 1 : -1) : 0;
    }

    function use({ p, u }, cam) {
        const { cx, cy, cz, yaw, pitch, aspect, distance, lens, shift } = cam;
        const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
        gl.useProgram(p);
        if (u.target) gl.uniform3f(u.target, cx, cy, cz);
        if (u.right) gl.uniform3f(u.right, a, 0, b);
        if (u.up) gl.uniform3f(u.up, b*d, c, -a*d);
        if (u.back) gl.uniform3f(u.back, -b*c, d, a*c);
        if (u.view) gl.uniform4f(u.view, lens, distance, aspect, shift);
        if (u.lift) gl.uniform1f(u.lift, cam.up);
    }
    function draw(frame, score, cam, font, show) {
        if (gl.isContextLost()) return;
        if (width !== canvas.width || height !== canvas.height) resize(canvas.width, canvas.height);
        updateText(frame.step, score.steps, font);
        used = 0;
        steps = score.steps;
        letterCount = show ? score.steps.length : 0;
        visitTiles(frame, score, put);
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, array, 0, used * 16);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        use(floor, cam);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const geometry = cam.up > 0.11 ? low : high;
        gl.bindVertexArray(geometry.vao);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        if (cam.up < 0.6) {
            gl.enable(gl.DEPTH_TEST);
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.FRONT);
            use(tiles, cam);
            gl.uniform1i(tiles.u.letters, 1);
            gl.uniform1i(tiles.u.mirror, 1);
            gl.drawElementsInstanced(gl.TRIANGLES, geometry.count, gl.UNSIGNED_SHORT, 0, used);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.CULL_FACE);
        }
        use(shade, cam);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, used);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        use(tiles, cam);
        gl.uniform1i(tiles.u.mirror, 0);
        gl.uniform1i(tiles.u.letters, 1);
        gl.drawElementsInstanced(gl.TRIANGLES, geometry.count, gl.UNSIGNED_SHORT, 0, used);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(null);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        use(finish, cam);
        gl.uniform1i(finish.u.source, 2);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { draw, setArt: source => upload(art, 0, source), dispose };
}

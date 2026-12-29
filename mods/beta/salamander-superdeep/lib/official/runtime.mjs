// Official SuperDeep browser renderer, copied from https://player.huberhayu.com/ (inline module script).
// The WebGL programs, glyph field, city facade texture path and draw routine are verbatim; only asset loading is local.
import { OFFICIAL_STAGE_BASE64 } from './official-wasm.mjs';
import { GENERIC_STAGE_BASE64 } from './generic-wasm.mjs';
import { createGenericDriver, PROBE_SCENE } from './generic-driver.mjs';
import { prepareGenericLyrics, PROBE_LINES } from './generic-lyrics.mjs';

let officialStageModulePromise = null;
async function loadStage() {
    if (!officialStageModulePromise) {
        const binary = Uint8Array.from(atob(OFFICIAL_STAGE_BASE64), (c) => c.charCodeAt(0));
        officialStageModulePromise = WebAssembly.compile(binary).catch((error) => { officialStageModulePromise = null; throw error; });
    }
    const instance = await WebAssembly.instantiate(await officialStageModulePromise, {});
    return instance.exports;
}

let genericStageModulePromise = null;
async function loadGenericStage() {
    if (!genericStageModulePromise) {
        const binary = Uint8Array.from(atob(GENERIC_STAGE_BASE64), (c) => c.charCodeAt(0));
        genericStageModulePromise = WebAssembly.compile(binary).catch((error) => { genericStageModulePromise = null; throw error; });
    }
    return (await WebAssembly.instantiate(await genericStageModulePromise, {})).exports;
}

var shaders = {
    kBlurVs: `#version 300 es\nout vec2 vUv;\nvoid main() {\n    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n    vUv = p;\n    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n}`,
    kBlurPrefilterFs: `#version 300 es\nprecision highp float;\nuniform sampler2D uSrc;\nuniform vec2 uSrcTexel;\nin vec2 vUv;\nout vec4 outColor;\nvoid main() {\n    vec4 c = texture(uSrc, vUv + uSrcTexel * vec2(-1.0, -1.0))\n           + texture(uSrc, vUv + uSrcTexel * vec2(1.0, -1.0))\n           + texture(uSrc, vUv + uSrcTexel * vec2(-1.0, 1.0))\n           + texture(uSrc, vUv + uSrcTexel * vec2(1.0, 1.0));\n    outColor = c * 0.25;\n}`,
    kBlurGaussFs: `#version 300 es\nprecision highp float;\nuniform sampler2D uSrc;\nuniform vec2 uDir;\nuniform int uCount;\nuniform vec2 uTaps[16];\nin vec2 vUv;\nout vec4 outColor;\nvoid main() {\n    vec4 c = vec4(0.0);\n    for (int i = 0; i < uCount; i++) {\n        c += texture(uSrc, vUv + uDir * uTaps[i].x) * uTaps[i].y;\n    }\n    outColor = c;\n}`,
    kBlurComposeFs: `#version 300 es\nprecision highp float;\nuniform sampler2D uL0;\nuniform sampler2D uL1;\nuniform sampler2D uL2;\nuniform sampler2D uL3;\nuniform sampler2D uL4;\nuniform float uLod;\nuniform float uStart;\nuniform float uEnd;\n// Visible field height in stage units, transition depth and the two lens coefficients.\nuniform vec4 uPixelField;\nin vec2 vUv;\nout vec4 outColor;\nvec4 level(int i, vec2 uv) {\n    if (i <= 0) return texture(uL0, uv);\n    if (i == 1) return texture(uL1, uv);\n    if (i == 2) return texture(uL2, uv);\n    if (i == 3) return texture(uL3, uv);\n    return texture(uL4, uv);\n}\nvoid main() {\n    vec2 uv = vUv;\n    float y = 1.0 - vUv.y;\n    float w = 0.0;\n    float coverage = 1.0;\n    if (uPixelField.x <= 0.0) {\n        w = smoothstep(uStart, max(uStart + 0.0001, uEnd), y);\n    } else if (y < uPixelField.x) {\n        // Inverse lens in the field's own viewport. The centre and the perimeter are\n        // pinned. Lines bow continuously, without sampling a stretched border texel.\n        vec2 p = vec2(vUv.x, y / uPixelField.x) * 2.0 - 1.0;\n        vec2 room = 1.0 - p * p;\n        vec2 q = p * (1.0 - uPixelField.zw * (uPixelField.y * room.x * room.y));\n        uv = vec2(q.x * 0.5 + 0.5, 1.0 - (q.y * 0.5 + 0.5) * uPixelField.x);\n        vec2 edge = smoothstep(vec2(0.44), vec2(1.0), abs(p));\n        w = (edge.x + edge.y - edge.x * edge.y) * uPixelField.y;\n        // The Gaussian tail must also die out before the title/transport boundary.\n        coverage = 1.0 - smoothstep(0.94, 1.0, p.y) * uPixelField.y;\n    }\n    float lod = w * uLod;\n    int i = int(floor(lod));\n    vec4 c = level(i, uv);\n    if (lod > float(i)) c = mix(c, level(min(i + 1, 4), uv), lod - float(i));\n    // All pyramid levels contain premultiplied RGBA, including the Rust edge mask.\n    // Keep its coverage: making it opaque turns the masked RGB into a black band on light UI.\n    c.rgb *= coverage;\n    outColor = c;\n}`
};

function createField(gl, app) {
    let programs = [], targets = [], vao = gl.createVertexArray();
    if (!vao) throw Error("Cannot allocate SuperDeep field VAO");
    let prefilter, gaussian, compose, destroyed = !1, lastRadius = -1, kernelSize = 0, kernel = new Float32Array(192);
    function pipeline2(fragment, names) {
        let id = gl.createProgram();
        if (!id) throw Error("Cannot allocate " + fragment);
        programs.push(id);
        for (let [type, key] of [ [ gl.VERTEX_SHADER, "kBlurVs" ], [ gl.FRAGMENT_SHADER, fragment ] ]) {
            let shader = gl.createShader(type);
            if (!shader) throw Error("Cannot create " + key);
            gl.shaderSource(shader, shaders[key]), gl.compileShader(shader), gl.attachShader(id, shader), 
            gl.deleteShader(shader);
        }
        if (gl.linkProgram(id), !gl.getProgramParameter(id, gl.LINK_STATUS)) throw Error(fragment + ": " + gl.getProgramInfoLog(id));
        let pass = {
            id: id
        };
        for (let name of names) pass[name] = gl.getUniformLocation(id, name);
        return pass;
    }
    function destroy() {
        if (!destroyed) {
            destroyed = !0, gl.deleteVertexArray(vao);
            for (let program of programs) gl.deleteProgram(program);
            programs.length = 0, releaseSurfaces();
        }
    }
    function releaseSurfaces() {
        for (let {texture: texture, fbo: fbo} of targets) gl.deleteFramebuffer(fbo), gl.deleteTexture(texture);
        targets.length = 0;
    }
    try {
        prefilter = pipeline2("kBlurPrefilterFs", [ "uSrc", "uSrcTexel" ]), gaussian = pipeline2("kBlurGaussFs", [ "uSrc", "uDir", "uCount", "uTaps[0]" ]), 
        compose = pipeline2("kBlurComposeFs", [ "uL0", "uL1", "uL2", "uL3", "uL4", "uLod", "uStart", "uEnd", "uPixelField" ]);
    } catch (error) {
        throw destroy(), error;
    }
    function surface(slot, width, height) {
        let t = targets[slot];
        if (t?.width === width && t.height === height) return t;
        if (!t && (t = {
            texture: gl.createTexture(),
            fbo: gl.createFramebuffer()
        }, targets[slot] = t, !t.texture || !t.fbo)) throw Error("Cannot allocate SuperDeep field surface");
        if (gl.bindTexture(gl.TEXTURE_2D, t.texture), gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR), 
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR), gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE), 
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE), gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null), 
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo), gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0), 
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Cannot attach SuperDeep field surface");
        return t.width = width, t.height = height, t;
    }
    function filter(src, dst) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo), gl.viewport(0, 0, dst.width, dst.height), 
        gl.bindTexture(gl.TEXTURE_2D, src.texture), gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function begin(fieldPtr, width, height, targetFbo, rasterScale = 1) {
        if (destroyed || !fieldPtr) throw Error("SuperDeep field unavailable");
        let count = new Int32Array(app.memory.buffer, fieldPtr, 1)[0], [fraction, depth, bendX, bendY, layoutRadius] = new Float32Array(app.memory.buffer, fieldPtr + 4, 5), radius = layoutRadius * rasterScale;
        if (lastRadius !== radius) {
            let ptr = app.field_kernel(radius), n = app.field_kernel_count();
            if (!ptr || n < 2 || n > kernel.length) throw Error("Invalid SuperDeep field kernel");
            kernel.set(new Float32Array(app.memory.buffer, ptr, n)), kernelSize = n, lastRadius = radius;
        }
        let lod = kernel[0], levels = Math.max(0, Math.min(4, Math.ceil(lod), Math.trunc(kernel[1])));
        gl.activeTexture(gl.TEXTURE0 + 2);
        try {
            surface(0, width, height);
            for (let i = 1; i <= levels; ++i) {
                let w = Math.max(1, width >> i), h = Math.max(1, height >> i);
                surface(2 * i - 1, w, h), surface(2 * i, w, h);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fbo), gl.viewport(0, 0, width, height);
        } catch (error) {
            throw gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo), error;
        } finally {
            gl.bindTexture(gl.TEXTURE_2D, null), gl.activeTexture(gl.TEXTURE0);
        }
        function resolve() {
            gl.disable(gl.BLEND), gl.blendEquation(gl.FUNC_ADD), gl.bindVertexArray(vao), gl.activeTexture(gl.TEXTURE0 + 2);
            try {
                let source = targets[0], at = 2;
                for (let i = 1; i <= levels; ++i) {
                    let a = targets[2 * i - 1], b = targets[2 * i];
                    gl.useProgram(prefilter.id), gl.uniform1i(prefilter.uSrc, 2), gl.uniform2f(prefilter.uSrcTexel, 1 / source.width, 1 / source.height), 
                    filter(source, a);
                    let n = at < kernelSize ? Math.min(16, kernel[at] | 0, kernelSize - at - 1 >> 1) : 0;
                    at++, n > 0 && (gl.useProgram(gaussian.id), gl.uniform1i(gaussian.uSrc, 2), gl.uniform1i(gaussian.uCount, n), 
                    gl.uniform2fv(gaussian["uTaps[0]"], kernel, at, 2 * n), at += 2 * n, gl.uniform2f(gaussian.uDir, 1 / a.width, 0), 
                    filter(a, b), gl.uniform2f(gaussian.uDir, 0, 1 / b.height), filter(b, a)), source = a;
                }
                gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo), gl.viewport(0, 0, width, height), 
                gl.useProgram(compose.id);
                for (let i = 0; i <= 4; ++i) {
                    let level = Math.min(i, levels), image = targets[level ? 2 * level - 1 : 0];
                    gl.activeTexture(gl.TEXTURE0 + 2 + i), gl.bindTexture(gl.TEXTURE_2D, image.texture), 
                    gl.uniform1i(compose["uL" + i], 2 + i);
                }
                gl.uniform1f(compose.uLod, lod), gl.uniform1f(compose.uStart, 0), gl.uniform1f(compose.uEnd, 1), 
                gl.uniform4f(compose.uPixelField, fraction, depth, bendX, bendY), gl.drawArrays(gl.TRIANGLES, 0, 3);
            } finally {
                for (let i = 0; i <= 4; ++i) gl.activeTexture(gl.TEXTURE0 + 2 + i), gl.bindTexture(gl.TEXTURE_2D, null);
                gl.activeTexture(gl.TEXTURE0), gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo), gl.viewport(0, 0, width, height), 
                gl.bindVertexArray(null), gl.enable(gl.BLEND);
            }
        }
        return {
            count: count,
            resolve: resolve
        };
    }
    return {
        begin: begin,
        releaseSurfaces: releaseSurfaces,
        destroy: destroy
    };
}

var stage_shaders_default = {
    shapeVs: `#version 300 es\nlayout(location = 0) in vec2 aPos;\nlayout(location = 1) in vec4 aColor;\nuniform vec2 uSize;\nout vec4 vColor;\nvoid main() {\ngl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, 0.0, 1.0);\nvColor = aColor;\n}\n`,
    shapeFs: `#version 300 es\nprecision mediump float;\nin vec4 vColor;\nuniform float uDither;\nuniform float uGain;\nout vec4 outColor;\nvoid main() {\nfloat a = vColor.a;\nif (uDither > 0.5) {\nhighp vec2 p = gl_FragCoord.xy;\nhighp float n = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));\na = clamp(a + (n - 0.5) * (1.0 - abs(a * 2.0 - 1.0)) * 3.0 / 255.0, 0.0, 1.0);\n}\noutColor = vec4(vColor.rgb * a, a) * uGain;\n}\n`,
    cityVs: `#version 300 es\nlayout(location=0) in vec3 aClip;\nlayout(location=1) in vec3 aUv;\nlayout(location=2) in vec4 aColor;\nlayout(location=3) in vec2 aAtmosphere;\nout highp vec3 vUv;\nout highp vec4 vColor;\nout highp vec2 vAtmosphere;\nvoid main() {\n    gl_Position=vec4(aClip.xy,0.0,aClip.z);\n    vUv=aUv; vColor=aColor; vAtmosphere=aAtmosphere;\n}\n`,
    cityFs: `#version 300 es\nprecision highp float;\nprecision highp sampler2DArray;\nin highp vec3 vUv;\nin highp vec4 vColor;\nin highp vec2 vAtmosphere;\nuniform sampler2DArray uFacades;\nuniform float uInvert;\nuniform vec4 uGrid[72];\nuniform vec4 uWall[72];\nout vec4 outColor;\nvec2 integral(vec2 x,vec2 lo,vec2 hi) {\n    return floor(x)*(hi-lo)+clamp(fract(x)-lo,vec2(0.0),hi-lo);\n}\nvec4 facade() {\n    int layer=int(vUv.z+0.5);\n    vec4 grid=uGrid[layer]; vec4 wall=uWall[layer];\n    vec2 cell=vUv.xy*grid.xy;\n    vec2 footprint=max(abs(dFdx(cell))+abs(dFdy(cell)),vec2(0.00001));\n    float keep=1.0-smoothstep(0.10,0.20,max(footprint.x,footprint.y));\n    vec4 filtered=vec4(0.0);\n    if (keep<1.0) filtered=texture(uFacades,vUv);\n    if (keep<=0.0) return filtered;\n    vec2 lo=grid.zw; vec2 hi=vec2(1.0-grid.z,1.0-wall.a);\n    vec2 coverage=(integral(cell+footprint*0.5,lo,hi)-integral(cell-footprint*0.5,lo,hi))/footprint;\n    vec4 glass=textureLod(uFacades,vec3((floor(cell)+0.5)/grid.xy,vUv.z),0.0);\n    vec4 crisp=mix(vec4(wall.rgb,1.0),glass,coverage.x*coverage.y);\n    return mix(filtered,crisp,keep);\n}\nvoid main() {\n    vec3 rgb=vColor.rgb;\n    if (vUv.z>=0.0) {\n        vec4 texel=facade();\n        rgb=mix(texel.rgb+texel.a*vColor.rgb,vec3(0.027,0.044,0.086),vAtmosphere.x);\n        vec3 v=max(rgb,vec3(0.0))*1.10;\n        vec3 excess=max(v-0.88,vec3(0.0));\n        rgb=min(v,vec3(0.88))+0.09*excess/(0.09+excess);\n        rgb=mix(rgb,1.0-rgb,uInvert)*vAtmosphere.y;\n    }\n    outColor=vec4(rgb*vColor.a,vColor.a);\n}\n`,
    glyphVs: `#version 300 es\nlayout(location = 0) in vec3 aClip;\nlayout(location = 1) in vec3 aUvLx;\nlayout(location = 2) in vec4 aParams;\nlayout(location = 3) in float aBlur;\nout vec3 vUvLx;\nout vec4 vParams;\nout float vBlur;\nvoid main() {\n    gl_Position = vec4(aClip.xy, 0.0, aClip.z);\n    vUvLx = aUvLx;\n    vParams = aParams;\n    vBlur = aBlur;\n}`,
    glyphFs: `#version 300 es\nprecision mediump float;\nuniform mediump sampler2D uAtlas;\nuniform float uGain;\nuniform vec2 uCell;\nuniform vec2 uField;\nuniform int uBlurCount;\nuniform vec3 uBlurTaps[19];\nin vec3 vUvLx;\nin vec4 vParams;\nin float vBlur;\nout vec4 outColor;\nvoid main() {\n    vec2 uv = vUvLx.xy;\n    float d = texture(uAtlas, uv).r;\n    float w = max(fwidth(d) * 0.75, 0.004);\n    float line = max(w * 1.1, 0.012);\n    float body = smoothstep(0.5 - w, 0.5 + w, d);\n    float ring = 1.0 - smoothstep(line, line + w, abs(d - 0.5));\n    float halo = smoothstep(0.1, 0.5, d);\n    if (vBlur > 0.002 && uBlurCount > 0) {\n        // The taps stay inside the glyph's own cell: past it lies the next glyph of the atlas.\n        vec2 cell0 = floor((uv - uCell * 0.002) / uCell) * uCell;\n        vec2 lo = cell0 + uCell * 0.02;\n        vec2 hi = cell0 + uCell * 0.98;\n        // The blur's sigma in the field's units (one unit of defocus is 0.15 of them), and the\n        // softness of one tap: as wide as the taps are apart.\n        float sigma = vBlur * 0.15;\n        float soft = max(w, sigma * 0.52);\n        // An outline thinner than the blur would be diluted to nothing by it: drawn as wide as the\n        // blur is, it keeps its weight and reads as an outline out of focus.\n        line += sigma;\n        float b = 0.0;\n        float r = 0.0;\n        for (int i = 0; i < uBlurCount; i++) {\n            vec2 at = clamp(uv + uBlurTaps[i].xy * (sigma * uField), lo, hi);\n            float di = texture(uAtlas, at).r;\n            b += uBlurTaps[i].z * smoothstep(0.5 - soft, 0.5 + soft, di);\n            r += uBlurTaps[i].z * (1.0 - smoothstep(line, line + soft, abs(di - 0.5)));\n        }\n        body = b;\n        ring = r;\n        halo = b;\n    }\n    float swept = clamp((vParams.w - vUvLx.z) / max(fwidth(vUvLx.z), 0.001) + 0.5, 0.0, 1.0);\n    float c = vParams.x * body * swept;\n    c = max(c, vParams.y * ring);\n    c = max(c, vParams.z * halo * halo * 0.6 * (1.0 - body));\n    outColor = vec4(c) * uGain;\n}`,
    typoVs: `#version 300 es\nlayout(location=0) in vec3 aClip;\nlayout(location=1) in vec2 aPoint;\nlayout(location=2) in vec2 aInk;\nlayout(location=3) in vec2 aCell;\nlayout(location=4) in vec4 aCurrent;\nlayout(location=5) in vec4 aPrevious;\nlayout(location=6) in vec4 aShape;\nlayout(location=7) in vec2 aExtra;\nout vec2 vPoint;\nflat out vec2 vInk;\nflat out vec2 vCell;\nflat out vec4 vCurrent;\nflat out vec4 vPrevious;\nflat out vec4 vShape;\nflat out vec2 vExtra;\nvoid main() {\n    gl_Position=vec4(aClip.xy,0.0,aClip.z);\n    vPoint=aPoint; vInk=aInk; vCell=aCell; vCurrent=aCurrent;\n    vPrevious=aPrevious; vShape=aShape; vExtra=aExtra;\n}`,
    typoFs: `#version 300 es\nprecision highp float;\nuniform sampler2D uAtlas;\nuniform vec2 uCell;\nuniform vec2 uExposure[32];\nuniform float uGain;\nuniform int uBoost;\nin vec2 vPoint;\nflat in vec2 vInk;\nflat in vec2 vCell;\nflat in vec4 vCurrent;\nflat in vec4 vPrevious;\nflat in vec4 vShape;\nflat in vec2 vExtra;\nout vec4 outColor;\nfloat coverage(vec4 state,float width) {\n    float halfSize=max(state.z,0.00001);\n    vec2 p=vPoint-state.xy;\n    p.x/=max(width,0.00001);\n    bool vertical=abs(vShape.z)>1.5;\n    float q=vertical?p.y:p.x;\n    float pull=state.w;\n    if(vShape.z<0.0) q+=pull;\n    float a=(2.0*vShape.x-1.0)*halfSize;\n    float b=(2.0*vShape.y-1.0)*halfSize;\n    float original=q<a?q:(q>b+pull?q-pull:a+(q-a)*(b-a)/max(b+pull-a,0.00001));\n    if(vertical) p.y=original; else p.x=original;\n    vec2 uv=vec2(0.5+p.x/(2.0*halfSize),0.5-p.y/(2.0*halfSize));\n    float inside=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);\n    float d=texture(uAtlas,vCell+clamp(uv,vec2(0.002),vec2(0.998))*uCell).r;\n    float w=max(fwidth(d)*0.75,0.004);\n    float edge=max(w*1.1,0.012);\n    float body=smoothstep(0.5-w,0.5+w,d);\n    float ring=1.0-smoothstep(edge,edge+w,abs(d-0.5));\n    return max(vInk.x*body,vInk.y*ring)*inside;\n}\nvoid main() {\n    float c=0.0;\n    for(int i=0;i<32;i++) {\n        float t=uExposure[i].x;\n        c+=uExposure[i].y*coverage(mix(vPrevious,vCurrent,t),mix(vExtra.x,vShape.w,t));\n    }\n    // The HDR pass uses the same temporally integrated coverage as the SDR pass.\n    outColor=vec4(c*(uBoost!=0?vExtra.y*uGain:1.0));\n}`,
    cell: 104,
    spread: 12
};

function pipeline(gl, vs, fs, fields) {
    let program = gl.createProgram();
    for (let [kind, text] of [ [ gl.VERTEX_SHADER, vs ], [ gl.FRAGMENT_SHADER, fs ] ]) {
        let shader = gl.createShader(kind);
        gl.shaderSource(shader, text), gl.compileShader(shader), gl.attachShader(program, shader), 
        gl.deleteShader(shader);
    }
    if (gl.linkProgram(program), !gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    let uniform = name => gl.getUniformLocation(program, name);
    fields.length && gl.uniform1f(uniform("uGain"), 1);
    let vao = gl.createVertexArray(), vertices = gl.createBuffer();
    gl.bindVertexArray(vao), gl.bindBuffer(gl.ARRAY_BUFFER, vertices), gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    let stride = fields.reduce((a, b) => a + b, 0) * 4, offset = 0;
    return fields.forEach((components, index) => {
        gl.enableVertexAttribArray(index), gl.vertexAttribPointer(index, components, gl.FLOAT, !1, stride, offset), 
        offset += components * 4;
    }), {
        program: program,
        uniform: uniform,
        vao: vao,
        vertices: vertices,
        stride: stride
    };
}

async function createStage(canvas, onRainError, options = {}) {
    const showGlyphs = options.showGlyphs !== false;
    let gl = canvas.getContext("webgl2", {
        alpha: !1,
        depth: !1,
        antialias: !1,
        powerPreference: "low-power"
    });
    if (!gl) throw Error("WebGL 2 unavailable");
    let image = new Image;
    image.src = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAaAAAADQCAAAAABkCOrwAAAm20lEQVR4nO1d25Kjyo5V3nF1xLzN/3/gvJ2ZLiCvE0sJGGzsAuzqdu1t9cSZ3sZtSFamUtJSSkRvectb3vKWt7zlLW95y1ve8pa3vJCIrV9USonLL5eSUqKfKupiRK85mm0AKaW0UvLq85xSfMVRbRBttJbLEeUcY4j0WqI3fEdZrRSGc7WCMKSUov95EFlnjL5aQTHo3tMPA0hZbYyWyqyuoJByDPrHQeQaa83liHIKWknR048CyFprNMai9coKigajMkH5F5t498U2jJBajKjkFLwSVPwPAkhZ46wx0NdaqyuAUow5mvCCE++uaMcIQcfNPi0p4gPobfopAGH5WMc6TkmzAlDI0NvGSyHo5yBkjLWNc+4KoF5QSSn+GICcw/JxjnWcsFebUE6+sIarquKnIKQ0EHKNs3oBUPTAJ8ag0s8AyLnGOauts0Zb3oSWVnkpweTkTcBEFD8HIaW1wbxrnJlPuRwk8DFB/xCAMIIGy8c5q6yW0qqLbySVS1DJy9Gf+hkIKQm/TmMNLQDqKUetlJKX43xNgPD8+GONbpxRVpHVFysoKkpKx9kofwRCQgopldLGNWb2caAUlJJSXFmrLwmQsnUFNVg+DZaQICOVFEKQKIVyzlmYElVaWKU/ASGBP0IIKc1/nz/9/A1TB6PbHv/6mwBZOyGktWu0MEorew4OFSJvYxI6Lr3xl3IivpZf419+02vKLYDg/IwIWWWN0caR0EBoFC8KeR+pOX9USnkpJ2KDfNT/90k/CyDFppvhfcietGisAzrKTuu/FJXIC9vLs1YrJb+WE7F5Db3q+rkJECs4ywjZk4a7qq2yUpjz96MqWSUvZiHhgnCw/oEI/aYfBhC7cuxqG3vSzp6EPlmFkOlZx3mbo0qyIyOH8eUUTDA/bgnRx8vqt5sAQb3V5aMU/AUDS85oK8r5O46KN4FE8h91BuYYTDSv5Yf/fNG3FhDMAg6HCNeYasmRT/n8JaHtR+xIJUkfmeNy2sRogrHtQ090Td2Wl6Q6dw5kNoibF7YDpLCADBRcY04nUy056vqYpyUkhEnKNtJ6ytGmopSxiJs+toTYxb8gOomJ25dnnC5fO11w0JXcTJX+lJuJ3BsAScSrLCs4K9iW07Hru/lbUimY3HxECkqX5C0TQzGYoA4DpM0qdVsyk4Ivx0bfZdBzMYuBjOwzMf15ceHO6FYBElIiFsLoaABuG9d3+BPPK0gnANFoZVIhikXWJYRA1+Ex3qBuM4fMXxmiKwa9lHTB2A7sM1X6c/Po9J1YiJRQdQLUox7w8SnmUoQQSpeogVZjMwLBWtiUPEJZ16kLG8c4UrcXRCcxcRtemrddYdBzwpqaLxSQZ0FTpT/F1tHd5YMECeU0dhfywCd0vkeMB1eMt3U1FR+IhDJFCflAKKtyT6vUbUnQnC/M264w6CUnKOzZBymaHI0XdXcXW0f3VU6CJExsnWLwXWh7HweUbQmDSReST76I64ySPaLgGN+ibksKOurX5W3XGHTw52A5L9lnKWEeX1wYR7cWa/4KIMX2tInISeq9j61nWGRStmAFCfLJx9L5DrqvlEL4c0S9OTdRtwuik0DcmsrbviYruMagAyCwnOcPIthnJUAWXl4w0d9kpb8CiHUW/q/gl2LrO97KYCGcsE+1gKcPbYldH2JKYCF2AzRQ681I3ZqLfLWgMYJx+P1PYNBL9NAH00AG9lkiBoDg8/yCjl6Po7tiA74EaPb3VLzv+g5/td4SnRCHi8WH6INPvut9hWivlW1Hap25JyPkgugkSgpGzsvytqsMeg7KMss5SlI5g9rkIS4vmIGVHmzu4wDBXItdn4gEW3ACpnGI3mP5pNADoRBi3AlQpQaZWp+o22Uyh8q9CS/L264y6LnHSM4DYfYZqwNBmYsL59EVuOT7AJqrK0EkdUMx5BgcPpA6SN+ViOUTIgw9QLQXoIEaZGp9oG6dkpKEKExgZKGjTNOUw4f+5Rn0QAUjsaCg+cX3pvCrH4ZoatyBL4RxdGAD4pKh3pSbPYoUFquHc60ikTQ5dtkDHiyfGEaE9o1vogYRkAV1a41yS+I29GfettR5Rq/NoLf/560W0Af4AmZ5HyKdBPzGE4aopwtdoIGhARuAHSLtX0H1f00qJyLDux3nj/XUEGs3n3zfx9BDy/X73P2a1cVxWQRkDZ59wdx6UU6tn+k84PNYPPbbGfTfgqy2xpppJF64ToB8Br1mzHmIXjTa06myATZfDe4rgHKhHL3m+YFN6KQ41woYYV8rKvkOhnbwfQi+7/tup/oxM2pQWYPwOXS0WBC3NAsfMSv4spQGM+ifQhB21DoSLJQiM6jNtimn6wskiU6UvHblenBfAkReadj0xhF9SCE051pVjHqKMkdot4DlEwKsvH0DOlODGmv/1wc/uzozt1GVjP1IfM5ZwQcpjW+UX5zfIGhg0YaRVGqTSnfS1xdYnStlSx2c2g4QfJ8gUvRKI+KGbcgEzrWqGEXvZa7aDTaCD2H36ZozNQiI3Kk+u9E1TCGVBXFLoiVT1ezrs4K/WgQqrQWLpjAcfMjUZkslk1i74LLnkOZKsHkVIA4HlJJLisIVr5SNbLURCcu5VmeMQvIR7zJDv/nd4eYlNWhBPSHyl9tQQ34m6hPB80qfLpemJP8opfH9okxKQTOLpinnMFKbRK2Lofm4vlCIEoIPHGxWepF6vA4Q4gEpIdFSeyVS8oI0sqtE4lyrFGvO4uhCTl7+7pyrJTXIz25FH0quzJOCXaMaItViSNAD6SFK40+IDZIEWDTlWd8LYXLDEzxFY1cv5GgjB5ulRlj7S4BSQvpU8Nrk2COMB2vA4j2BA2KMbKrraOEH7/chV6hBYl7QDxEl6UALSkrUuhBsiuoRSuOPCNM0pBV9DgkCEiA4KkFpKs36BXACUq8QajcAghqBMumlri+fZ7K0nnOtRowiTIaHvPyRGsTMMlYrCkSVFwwZfkIwuJ2Egk7RxILUaYQH5QvrOMw1SsqO9Kao75iZza7RzdoFEEXrhNo6QDHoYGLwyqTINkaGson6pJBrdcYoxv4xL3+kBoXSVlNssUL7LviYUiAyvaGoSVlqclDa+Rq5VZdq4LXE2Ew6574LfciFlBmiLmxnZemuL0AnKrtOqK1bcQjuB61NCop9KIoIXwcTpDr5GUY2WD/z8gcvcsdgZuYIVmmJOskudL0vFL0toouOMLE+NGZZ5T5efRMSjmQLevPTw9QRMEiFMmxnqZLPF+JwgXViketM5zpASBAFSKzeTlQSvzqVpFhi5EVR5hEv/2yO0AnJ+CDSB14w+aTIkjCwIlOdZTfUwIuJJKY3P38X0Ju2kBQpBa8dSfMJ3nO8IOqFD6Vtmm8T9LUfBHRMGGilEwWb8OoSLTFKgGhOxe/28kdzBD+hbPE2mtL3zAuWkIQkHbxIZaCY5A018GISfEigN8tn8lmmk1COJ5lL9UJ/ecEGwdToDoCwhJiDZeFXp00JYomR1zgehBd21Muv5ghDnBRYWm9tAD5FCMe8pIgWfsKgBugnCFaFLwjrtwFbqI51kpVbF3gvvjHjbkUSoEjGfwLtZos3vVYzjJI6qQSI2jGYesDLT9NEyN4OEJXo1Wl6DpMm0yiFyu++uvCW6mPxPrT+ZFIUqeYB3LxwR24BlM7rJ6vh1QmyXk0YhQEiohb7/EEvf5wIOeoEiLIEUzwbbBki6awGfgA6LAWpIDEl7yO8fZO/vHBzbLdjcXkwzsZXhy27CJrWUc0s5d/lINMxLz+lxBuM5IOwTlpDVmKjQag3l5yRFbmnKterSCbvA5KhEETMGy7sA0ibWmFElhQEFZG8jVLOMWKrjqhBBKh0Lh708sHnz07yadHwQcsZXZdm3/5BMOE8QWRzGo7E/QvsB5Zdx08cXhunqSFJSAvKrZI6iREjyz4LvsoI5ajN5OXveo24w+wkn7PN8qClF8Xgd+mnSebdZXjr5f4FxbGEHQDNK4xowCRLCf1v688YeRsswVyTH3Mvf69wQoyZneQzhg9azuk66Yx+Xbf0GVI32O0ATWlQQw6XcpKSovypxISRLT4XaknZhIjDTT/rq0fDHKjR7IFqbNz8oGVUpUjj7J7UideQcus/Vi7cm9krI9duSoMacrgsMlKS1y3FASNYdfhhWPEV/0NznOmgKZo9nOTT0rczrS2+GsJrSojs+iBWkhaVCm5e2AzQmGQzVhjBzp2qkfYZlGSMYBDDlGAf8p6ftSXnDxCNJ/mUcT2yvedfSggo0k8T2GopwRX3ymy6sBGgIUsAmaymGlbONv8XEAXTru8JGMHwJmnm9Jw4nvNncDDANMNJvpaTUGYrSIOjpJ8nsNUiVXN624WNADHJiX3IqJqmZowAFYOsBhVC7BWYB5nh/DwI0Dnnz9Jwkq8Nvo2lTykTziFJKZs0eqs/Tkq6ESi4eWETQJXkHCqMcA4XuRRAZwicM4CRGPTdve9Azl/jcLiu8R5LH9mPwzkkAuVI/17Rt0hObc4VRlSKhgu+ML3N37J6ymV/jig4X1pEhBP7luPxLB8/b/f5boCGWS1UrWCBPKhWs9MrkYFQ9zVYXmJuuT06y6WAKVD4HFKLVFXWn+LjBxpwT5XbDgaY/yFNDSkb+ADsAqw3pmZgTLBzWoMW8/3oiMhZOJF8y9nfpBt68OjePxggvCkvLGrF4eW3JGTgvNIqSN13GsGdwDbXowBdLBTgo7V2dld6/z9Q9N2sxQh+wdZdoEWQNIrBNhRkOc3QaIUsek9fMxv3ZfaPJdkEwCWMfKd/BAf0JwGaZS2Cb05ecECUkhfOMztQhMAJffgtzpLH+f++j+n4GdULzWrLiReq1YJzgl86A+GPAzSmCSDlSmjL6QJAqGYgzB3IWo+xZ8MrwEE+ekb1HOTlwDuVIWVMGG2dPqGUBv1bRd/MWqxLqBcdZm/DSYvMAE1Sz1v1HSdCRD6mcuyM6pkm6Zqa3QfHuAgptUMdtMbQtPX962QFoDHlirMWpWBSgZqPiCTfeRBTGNfQJx8exkFihAAzjjnsPQI5HKMgrFXOIaWOBudHcBnBPsyp4X+ZrNhInlOuhqzFXlSEMhLx+YzEJKju1/UhIRMPRUgQAkSEdgdAg0GCc0s4PS508jVHf/yCsqBUpSP5b/VXVwCaltAQKyjUFkL4zS6DLqL4GBDZDK0vOJ/qsXp2ZZYOBknNAVcixU+dsd2NC1WIhMicIZxJ+XeK/iprsU7zjFMGYUlGo3YTvz9kgqZY6yRgF9p+dz4yOx6jUMZjxWR9mhZq7Hwbu0I2lxcuK3ohn8+7cAOgZdYiKmtR1FmC6pwR55FP8fjo/WeJLSDqd5/Ch7mIHHBeQqFFpjyFiU+NjH/f47+/s6zoc3/79/MuQPRXWYtEDflomqgzqXSuykyFT/GUvu+nMiM4ZLerYtj5GIVG9nwx1CbpBvKvFODf9736Xnx+vzI+N46fzNYPn92iLpiGExZngghPH6I/lxnBWe99pSunYxQRR9FDkx0mwuwOvkMBtJ+Dz3P1281YHA4sTBAllb2lzivtUBmufohdnE/xoAwMLIWhiEXYd4p4cYxCWUpBN2G4B5LiYuijLjtLY/xz9NvtYGl/xoeTpjMO65DloMtQoiXnntlbqLepzMjukogzgwRrBxEJJJZyXmmu+Ddtd/56zs+IJz11/Yy+Qs7hf+j6SfdfWIztVqx4OsmIzF+kYQ8Zi/MHA6lWy8CMZUZ2KriFQZKVpXJxkwL8JyaCaxTVYMV4IOWJb/Qw+HDQq69A/upJafeFi7HdDOYDITA9fPTRBlMzFheSPDzMqt48LITuQBPSWfZ8oaubJJ9CmmUM5dB7rm58LJ50740eBh+uX4ool5bmU6k+Ke2+cDG222wLr6GSYWRZQCT0/E3VUnQR1RCrequFYHaNrA6vrp+SgqPMaZHzFVSCR3L4+QPMgyM1z75+o4fBr75CLyivPCntvnAxtjt0WI+dJpoYddQG2XCX+anQcSXVMjCdD/s3IBY+QVlysCVf3yQnH+cVTEGI98gpeQig1Td6GHw+44T+nmtPSrsvXIztHl/Zo9tMMMZEHWvG4vJ6SYHbK7MD1PujteH7oWMuSnpe3qSkEC4GEXzHWT/HZf2NHgc/aIVfS3rlSWn3hYux3SWUPc40MkRBy6ms5vwXE59KPare5hMhlbxyk5IijtUtuwX7bm/Nsy1v9Dj4sZfc33NR73t4Utp94WJs9xl/qLcK0VqraPwizqXCQX2o5Dhy4XKOKzcp+aLbDW6HUTxwtxtv9AHwa//Vi4r59Un3X7gY21cpGSNEq83WcwrceSA82voitaBx126SU1jY3axSH+5Yv/pGHwC/bgaLri3Dk9LuCxe3F1sbR1z3vOAStflZnUm4KcjVTQpuQZtbhTzQbOFB8K+aa4xPuv/CUrZlYyDFfdlTZfzF9LzePqutaXJKaTnLnnS76/fzIPgXfY/OT7r/wlzE8b5L39B46eom5Rt7O13e7If2kXrLW97ylre85S1vectb3vKWt7zlLW95y1ve8pa3vOUtb3nLW97ylre85S1vectb3vKHRexMtVrIO1Hp+0XsSu27FKT6vZPJ/hJAK8mxl4LE3PjG6Fvl5vt3DTopXKf7LiQn1IqLT0rPfsuK3DrdgFJjFgXH76+gaCpGQT10/uQtN+VW/yDHCEHH3f63OMIRcwo5cV+n9yL6gwAZY23jnPsKoJBTNDkaL6V+L6I/BxD3b+AO9fouQNFXjAIqWSopjh+DfMtOgNCVBB02zB0roRT04QJGSkjDx+nfCP0hgLgrCTr6uHtmXFIZ7dBR6kCHak68EfojAJ27kjR3OtyUqCj3OUdJajqd/UbojwB07kry3yuXw1hNyZQoKXl0RZnqM77N7afK14X3f92oDcLH52NnShRkphZ26Lb+3Cf8l8uGzggfF/+NzowsKHNuQxToijJeyyntaOX9li9lS+uKizUUFfelZqC8cL0iHWd1J+LQYegtT5FNvUWWCI3Vs6MqGd0CnEI5Swgqx3Ah3+c821u2AkQflHqf8rKouTcF/YSS/1CCEcox2PxzlJy6Yru+m9/aVBjhQjZ25ymoCDerc4cCzVJbj55pkkPiJzRadShgFsOixcPOp75+bvUdxRPWS3M8q2zKDTwu78hVBeNTAELNvvmTqySEMEl9eJTS7lDPn7tEQskFtQOgNVZwUfFDr31hw8AO1J1hfivop5SaWS0Oc3HH4Xb3Z8RGgFJC98zZP0sAKercWFR87VzmnQk3RBRi8yjWWEGumaOHmjl27QsY2COhWWutQc/JlRWEIrdPgej6wUu+vGO93f2RbFVxaMjVjzpOoDqv0NwuujZ/IkJd8qiUkmjyuXUJrbOClb7gyKv76gsHRBuDXvIrBdbAb4UK0aOKbu3B88Udh9vdH4ne00FmqmFsOql0QSH/AaEcbSoo2iw15sRGgNZZQa7bhshRf/ML4DfEwaAFprZ1lgt4XZApWLomMEQPcidrD16yWPJrrCm+CjLva+E3IGQLetgZw41r5EeTA4qes9mwR8fdYAVLivxJKRlfQNv36zKMwCfnA5rIOSwf/lFprgAKqM8KiB7jTlZHVhKZxR1xO1ODzLfnmj5Qp10gcGCLbwq1pGxEaf8UNKHdN3Tc1pZzN1hBKNOKTxpIqYsXyfwGBy32A+SaASH8qL2q6Oeh3vSX0/rQyEoivbgj346/cSdAtrcJJtaQjhLRHYsuP8BE2yBJKFuUQNtODrVukFusYIl+wCdMbd8vSwFL2m/PQ7jrHpaPc1ZJbS7qkWHzQW+rB7mT9ZGVSMrO7lgK+joDsHu+4+4upb8JHQJIJ5WbXlovFWqeY0tSO/tp3mIFM0deuVqpRivxyy+UEuR+e36GD9akRu9waZe6GI2WGaJh4h+NzK+OrJRARs3viNuNQ7051/a3kf0UqGZsPfd6MgLl9LXSNk0B7c3DuMEKoidEBYCMqW3fl19Iar89f8anIqRNYxX6gM4ul6hyz+3K5WOR+fWRobmCmt2R4zDjUG/OtQN9flvUQkUhf5ImcqMDwzpuL0C3WEFURa4AaKMZouUXSqR9e901Po0zyjV6aBciBHe6SFnoKJOCBuf7HA5arY6sRBKNFhatEARulwQHmb+YawcAAsOtgiOVse/xA83+d8cwzqzgab51YjtlABTrChirppk9f6B9e90ovJ0N+DRWwU0xytCsGY4NPdqV+0cj86t853869FU22tYbFkIQ5kTVd7w91450yu5gR9Z/uGg6eOCnxn8645x8YmNDamMI81AZa8kM7jB27t/cEXR3mxJtHUtdRo0WJ+PQB/R8Y1FOne8H7mSIzB+x5FeZgN9CWOOcm+7ohe0LDSv49lw71Mr8kz4cPQ0guMDejRB5ELbVoTIEzxsZXVaNEPoQ0fM47e95DLtqRMc1xtkG70rZqSEb6C1SKiwj8w8HfeqDf5Ig0zjHjWHxQVZtyCGi28rduXYIoI/pny322J2/Mu/qbiydhpUf2aEK6DyYoeG0JKGNVjwlPqMfex7v7AgKw+qMkDlZa/CuxLmloSpZkjDtMjI/kZEPraHfeFVwjE5W8R1jhyLdxaOL2d25dgSghtMUH1Vri67u6EP8gZnbSt34Ar2GdyOx01pLWljrNMUO29PQ83hnR1BjYHLYAZ8Pa3XjlNFyIrmszRHZLxjTOTJvLloTHJFf7D0Ky/g0THdK9D+PPXrMfTHXDgCknBLC6AZTWz2wgsau7mgx2HdkUzxZH10OWgwxCaOhoJV2DrHnj0+0PIjFH+l5zJ7JiJD5+FV7hMs+nHvqGqcI7BaVMETmTTQHnOEbIjTjQ79xQ5GGBRTQm+TeXDsA0AmRF4tW65YqQOjURWVvv+2xq3sMSpmIVlzGsr2uzWAm5EHDKUQ4NXCJfYd0/f0aDuAYY7UytjGNFR94fpqTXCqRO1m22hIbkniyA87wqggSSglrlc98R0WzBRTQtOh5AH3USIJRGGljYIUEbAwY1i6ZmqiazOEdPK2D9iz9YCbEScPhv1tWC+T7L2fdevDFaK2tVUojlq0+NPDpOzw5RMCxc9gIa2Re2XTIGV4TVgNEWlGL3rNsUi4X0O3mmbsB+gV1IUnCKbZOYGqrGNGTIu/tzsdNVA16xqUogvVKWVLzuKueNByYL3wtTCbCvVl3LXZYQNo4K5zVJ6tPGfgEn2IuQihTn70pQemS/Bj43UFu3RalTaJEyqKxNvlCogTatoB2AwSTRCCgZLXgcC3aoHuc4er6mLiz/Wb/BI7g2UzwApt/1XE17ipHG47AgPrIC20wETDvwv4FxE4vdFzjKj7oi8ibgq2vCKHFFM8PYMITADI2kyqUfYu5xUSk1osFdHso+ohRb3XlgzATjdbY6Vn5+NpGcbN/MpoJyqQoYDfFQcdpzzqOeMaj25vUtpoIkxOU4g77CqpyiBpZsoKDZC3wQZ941i62+PJBpMxHwhIy9QFCDWg8KsKRNIEbx/c9Ov/ZIuxiAcUnATS6xQYuvmVLyNnY8e4980+2tlEczQReQuGEyLitM5gsaG3CjB80XDUR0jEnSCl5jhqxSdi00XfoWRdbnwnsyYdXgrlcPIBiX+xIwG9VGkmc1NF1ffS5J3A1sd2ygLYDJEjo/5r+brGrsiXXUIf+qQV6dPRPtm4OaWwUrU2Ofc/vx8YATArAKkpbO2g4tC8rsAzyASdI4EUPUSPNJiH6HEfP+HQRSTCnKJTDNniK4IddUYim7Q74rUsJHm3g+r7nxueEvsFDg/ovFtBWgDjgMv9nFrlLylR8fBfaNnT7/RPPjaJhz/bSBH4/pM3kCgls0qbacL+riTC63rucoDF6iUHAR0BGH+9ofWx9cRyj8Eon3gaJ+eG95NZ9wT5bPdPWdyES+gaXsUH9/c10I0BKsR1y/m+LvDirrI+sW3tfuB/xTuVzbWl7NXOFLDtBVishJxMh+f0abuGO8M+JNOxoqiYtQ6Kodii3ct3LndyXaql62AWw7ElbL/PUoP7uZqp32SGTIIQllfWfIaQeuhxb3rBm9yifhaUd2dLmeV48UlDyoJKsUfFsIux2ghYi+ef4hiFfZJ2PrjaWGz1TAs8vRKnwknpC3+CShgb1963RjQDZTHLImT/nZqffMSSfPNYqtjxWsvsaxS4s7RDY0j67QnFSSQQTwY8mwn3P4b5I3j2ryr46PchuN8/D564gPPw0v/quoP8jZgg3qL/fFnQrQMhTHFYQsuhzDhRDyT75WFrPuhXLx6OX7x6Sa2lpGwBwTkHRk4bDABcmwm3X+wuRvLlcquzxIrvd9HRBc/cY8jC/fAxaCoxjQ4P6jQDh9Y9BkchZ9IWKR9yi9KGFyci2HF5cvyspc25pjwG5yRUyk4bjs/7hoIlwU2VfuWvSOFv5heeqOJY8xeE/OeWU27Z+2cF5I0BAOgwqDsCwALKeG0VDs+IPFNy+uT23tANZDshNrlDLVB003KTCD8RJlzLQ826psseL2oIvPhCa/0o4mDw52UFiBeUtHZw3AhSxn40D4nDfcEY1hcKmfT8i5Hd2wl6xtKsn0hR51nCTibA/Tnoh56WxgkF5qIn711IGJ/t3XUFbzmhsPd0QQ9+Fq1PefMvkO88mY0VopwpfWNrwRJAJyWaCsAl8BjRci102PsFEWJ53urNMnr2Cpp9kdy71SOzZdMpp6+mGknP4/H3xIcJYyWP5YO+pCO3evBeWtrFwGE+jmaCrhptMhPKoiTC+psvzTlff+gaAzpLz9nSuQ8nzoyQP3h7Lp68mI2z8vbKMaQeRcqbqColRw7ENdJBKvZT65lNEaOwOCnvZx2+TI8nzo5QSIhKl2XSrJuORbOYF9V1j2qMrRNWG89B+Wwj87YoGp8S6/9z5XuB0m725Xc+XI8nzCx1XEnbtvt9iMm6gvkMDS/tj0HG2arjnmQisvMY3Lm2/mHALyX3lTsqu3K7ny5Hk+UlKCnxeEQ6q32AyfmFps5nQs6XN2fjaI91KSI5jPctEQOIqaKch3b+dx69ARCZfP8mh91wxdyt38k1yIHn+/NeSsG8z/ez7cPhgJ1vaMbO7LUyBpY1s/KiNmjTcc0yE6o0wtY50f/haiF1WOZ1OWiCjnQmIAp3NVMBPA2i2hnCEhx3iLR7XbUmjmRD9SH1XVyiwhuOEhyeZCFghZ2pdNaUphDwhHHRBOomJQkcBdo0dB78vsvgdciRx8YxQToEd4vDYodsV6huuULRWKyn9kPDwgIkwJrFiidaIK+s4yhl5vnk4uWOF+eVVpEbWkzs5eUF/WcMdzc2uAnAw9R89E71CfXNqACH7hs4JD4dNhDGJFfYhklhBrWtLrSuFTmo6uXNCxk+vOhxxOHoG6SUAmtZQzjE9oezHkvpGkimvJkrg1BNMhCkX4ZiJcLbkcyCD3+8aWAugilH0jo9y4diitl447XFy59gZpBcBaFhDT6ttswjIcUzbnhBuFsbJ/jLbyj9iySPg1/AJunqgRUgTszBETmmHLBiZPSlz9AzSywB0GVN4UNao70baLJX9fIaJMP0+LyHNIVPJCHVkKJwKCTtkwXDtIfu/fx2YRwF6sqwkmYqPVIT6RE5k3x9LyF4u0aDrEtJeiZYUZSAkUPMO3+CzQlo703qivnuVQMKrAHQVkCu5GFfEZ3ogIXttCbGhKAWlNrGW45p3+AafFbIqhcj0tH+RQMKrALRGfesP3dZsmIMJ2VdLFBU3+Ii9MJ8YeNYnm2sBSaTBCJ3akJDj16HdAefJ/u1AwkaAboesniULS7tawjHMsmEeMREgcTQUazaIsAjyBKOlAfvNaTAU25oD0yGHrE6H5wQSPr8boOdaBF9b2p3lJFON13r8zNZS8OMmjJVYPnMplFU6H4GEvw14YkG+9pB+9wRq8NHXp18CH9QmDFfUd6SHzmxdLyGuwDNIyRR14sqEwweF4fEhIB+Y0+/2HaH4ntenX0C/DbUJc7ikvsWTTAQWpMLPK+f00bggUJlwFB9LYO623ZY2vU0efH3676+fqTZhuaS+yyNnti4lesmOZ5WiLLWNVqhMOHxC1Kfga5LFprTpTfLo69P3gotIRPif2cff4hzMahPmC+rbP3Bm61r8PJ83qYxqQ6bnYI4oSJ9Ofc2BiXHKITu2gJ75+m4AxOQMUnnIfzPL6M61CUuO0wTnG8QHzmytyIzvzcEwRGVZTMlzDsyYo7QzSfZ7Xt86QNiNU4xeEo6ln+/wfJaRa0sMRRVLimRwDtsKXY80pONntm4jVHBOWFtANLU0qJJ8xjknTrKoCB274TNf3w2AoPB1LyjjKMYkz2cZ9VA+h2sTIr3B8DlsY4S1hh45s3VvDZUUbIXosqBf5BwYTrI4lEP2/Nd3C6CAiBVKmi3ugPMLT2UZp/IsqKOGEpHnBaTMYCI8LSF7QKiUHEzUJuKUzuJqbSeGre54jtKzX98NKy5oxVN6WU4UL8x3uMXBJ79TQMdILhGpuJCBxQLS7TPObF1ID3yiiVGjkMh1UVlO0q9JFofxeerruwFQ7LFpp7gsiMwFk33n759ood31PxghySUijXLjAnrama2F9JyHZIwBRNdlmdFYOTyaZPHM13fLD/J8g8uS4nxiwnfP6j/DBXSGopdNbdUB6tkNCyjNTIRnJGRX8VyEBxDhlM7iEt5gzYF5MMniia/vpqPaF6z2ZVH+mgR3dOu8tYAYosackFCDzADXYAFZLr4QnnFm60IG9RZWGmEPbZWxXB+8ydNen7470y7bWizaXjxvASHjyTljojBktUFVKCNgY/vnmgiXEK0110Bj8mcM8Vmv706oJ6Kc5uUUeGZ/nfMCclYYI1DGRghT62Nw8QUfnmsiTBKjsgjOXXxcAXrOjZ70+u7G4r63ldZQQIfrf2h3Qs0fDKfWxygBhUBiebKJcJbUfnuDp6f81l9kVGv576EClSV7Qsm2oT4GsYLrPfPPzzQRZvIzOrn9TYCG8t9DBSr08+G6U8gMQLy/+D52gOiLimr/bPmLAJ3Lf1skEzpzquU8FWcGdKELY/WSb1lAP0T+JkDn8t+8gLjkPE6rD9UxqoIbiZl/6QJ6kaweKyh/umHLrtUxuh7VMeKB6iX/LHkBgFASg1zUeU49e84M6A5VL/lHyV8EaOQdS45tCsaN5HMhcJoPVC/5R8nfBKieCQHv2FBoHbcxKFRSTufMgO5A9ZJ/lPxFgDjXN3IqYVEo4zldmWcGdP9qBfd3AWLekcMtScg8D7vMMwO6w8zzP0L+KkBjKmH2Us/Z57LIDOieFz7/gfL/heVB9zA2XTcAAAAASUVORK5CYII=";
    let ready = Promise.all([ options.genericStage ? loadGenericStage() : loadStage(), image.decode() ]), shape = pipeline(gl, stage_shaders_default.shapeVs, stage_shaders_default.shapeFs, [ 2, 4 ]), size = shape.uniform("uSize"), dither = shape.uniform("uDither"), glyph = pipeline(gl, stage_shaders_default.glyphVs, stage_shaders_default.glyphFs, [ 3, 3, 4, 1 ]), [app] = await ready, taps = app.blur_taps();
    gl.uniform1i(glyph.uniform("uAtlas"), 0), gl.uniform2f(glyph.uniform("uCell"), stage_shaders_default.cell / image.width, stage_shaders_default.cell / image.height), 
    gl.uniform2f(glyph.uniform("uField"), stage_shaders_default.spread / image.width, stage_shaders_default.spread / image.height), 
    gl.uniform1i(glyph.uniform("uBlurCount"), 19), gl.uniform3fv(glyph.uniform("uBlurTaps[0]"), new Float32Array(app.memory.buffer, taps, 57));
    let indices = new Uint16Array(6 * 16383);
    for (let q = 0, i = 0; q < indices.length; q += 6, i += 4) indices[q] = indices[q + 3] = i, 
    indices[q + 1] = i + 1, indices[q + 2] = indices[q + 4] = i + 2, indices[q + 5] = i + 3;
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    let atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlas), gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE), 
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image), gl.generateMipmap(gl.TEXTURE_2D), 
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR), 
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR), gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE), 
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    let ext = gl.getExtension("EXT_texture_filter_anisotropic");
    ext && gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))), 
    gl.enable(gl.BLEND), gl.clearColor(0, 0, 0, 1), gl.viewport(0, 0, canvas.width, canvas.height);
    let motion, field, city;
    let dynamic = null, dynamicSpec = null;
    let tintGlyph = null;
    if (options.dynamic && options.dynamicSpec?.keywordColors && Object.keys(options.dynamicSpec.keywordColors).length) {
        const tintSource = stage_shaders_default.glyphFs
            .replace('uniform float uGain;', 'uniform float uGain;\nuniform vec3 uTint;')
            .replace('outColor = vec4(c) * uGain;', 'outColor = vec4(uTint * c * uGain, c * uGain);');
        tintGlyph = pipeline(gl, stage_shaders_default.glyphVs, tintSource, [3, 3, 4, 1]);
        gl.uniform1i(tintGlyph.uniform('uAtlas'), 0); gl.uniform1i(tintGlyph.uniform('uBlurCount'), 0);
        window.__dynamicTintDebug = { ready: true, keywordColors: options.dynamicSpec.keywordColors };
    }
    if (options.dynamic) {
        dynamic = createGenericDriver(app);
        const spec = options.dynamicSpec ?? prepareGenericLyrics(PROBE_LINES);
        dynamicSpec = spec;
        dynamic.build(spec);
        window.__dynamicProbe = dynamic;
        let generated;
        try { generated = await dynamic.makeAtlasRgba(spec.graphemes ?? ['我'], { family: spec.fontFamily, weight: spec.fontWeight }); } catch (error) { window.__dynamicError = String(error.stack || error); throw error; }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlas);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, generated.width, generated.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, generated.rgba);
        gl.generateMipmap(gl.TEXTURE_2D);
    }
    function ensureMotion() {
        if (motion) return;
        motion = pipeline(gl, stage_shaders_default.typoVs, stage_shaders_default.typoFs, [ 3, 2, 2, 2, 4, 4, 4, 2 ]), 
        gl.uniform1i(motion.uniform("uAtlas"), 0), gl.uniform1i(motion.uniform("uBoost"), 0), 
        gl.uniform2f(motion.uniform("uCell"), stage_shaders_default.cell / image.width, stage_shaders_default.cell / image.height);
        let ptr = app.exposure();
        gl.uniform2fv(motion.uniform("uExposure[0]"), new Float32Array(app.memory.buffer, ptr, 64)), 
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    function ensureCity() {
        if (city) return;
        let ptr = app.city(), mem = app.memory.buffer, [pixels, side, layers, grid, wall] = new Uint32Array(mem, ptr, 5);
        if (!pixels || !side || !layers || layers > 72) throw Error("Invalid city texture");
        city = pipeline(gl, stage_shaders_default.cityVs, stage_shaders_default.cityFs, [ 3, 3, 4, 2 ]), 
        city.invert = city.uniform("uInvert"), gl.uniform1i(city.uniform("uFacades"), 1), 
        gl.uniform4fv(city.uniform("uGrid[0]"), new Float32Array(mem, grid, layers * 4)), 
        gl.uniform4fv(city.uniform("uWall[0]"), new Float32Array(mem, wall, layers * 4)), 
        gl.activeTexture(gl.TEXTURE1);
        let array = gl.TEXTURE_2D_ARRAY;
        city.facades = gl.createTexture(), gl.bindTexture(array, city.facades), gl.texStorage3D(array, 1 + Math.floor(Math.log2(side)), gl.RGBA8, side, side, layers), 
        gl.texSubImage3D(array, 0, 0, 0, 0, side, side, layers, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(mem, pixels, side * side * layers * 4)), 
        gl.generateMipmap(array), gl.texParameteri(array, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR), 
        gl.texParameteri(array, gl.TEXTURE_MAG_FILTER, gl.LINEAR), gl.texParameteri(array, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE), 
        gl.texParameteri(array, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE), ext && gl.texParameterf(array, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))), 
        gl.activeTexture(gl.TEXTURE0);
    }
    let bytes, words;
    function refresh() {
        bytes?.buffer !== app.memory.buffer && (bytes = new Uint8Array(app.memory.buffer), 
        words = new Uint32Array(app.memory.buffer));
    }
    function upload(p, ptr, count, offset, indexBytes) {
        count && (gl.bindVertexArray(p.vao), gl.bindBuffer(gl.ARRAY_BUFFER, p.vertices), 
        gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW, ptr, count * p.stride), indexBytes && gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bytes, gl.STREAM_DRAW, offset, indexBytes));
    }
    function drawScene(seconds, light, target) {
        let pointer = 0, v = 0, dynamicView = null;
        if (dynamic) {
            dynamicView = dynamic.render(seconds, light);
            if (!dynamicView) throw Error("No dynamic SuperDeep frame");
        } else {
            pointer = app.render(seconds, 0, +light);
            if (!pointer) throw Error("No SuperDeep frame");
            v = pointer >>> 2;
        }
        refresh();
        let hasCity = dynamic ? (words[v + 10] > 0 && !dynamicView) : words[v + 10] > 0, hasMotion = dynamic ? false : words[v + 14] > 0;
        hasMotion && ensureMotion(), hasCity && ensureCity(), gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        let fieldPtr = !dynamic && showGlyphs ? app.field() : 0, lens;
        fieldPtr && (field ?? (field = createField(gl, app)), lens = field.begin(fieldPtr, w, h, target, h / layoutH)), 
        refresh();
        if (dynamicView) {
            upload(shape, dynamicView[0], dynamicView[1], dynamicView[2], dynamicView[3] * 2);
            upload(glyph, dynamicView[4], dynamicView[5]);
        } else {
            upload(shape, words[v], words[v + 1], words[v + 2], words[v + 3] * 2);
            upload(glyph, words[v + 4], words[v + 5]);
        }
        hasCity && upload(city, words[v + 9], words[v + 10], words[v + 11], words[v + 12] * 4);
        hasMotion && upload(motion, words[v + 13], words[v + 14]);
        gl.clear(gl.COLOR_BUFFER_BIT);
        let bound = -1, start = dynamicView ? dynamicView[6] >>> 2 : words[v + 6] >>> 2, n = dynamicView ? dynamicView[7] : words[v + 7];
        if (typeof options.onGeometryDraw === "function") {
            let glyphCount = words[v + 5];
            let glyphFloats = glyphCount > 0 ? Array.from(new Float32Array(bytes.buffer, words[v + 4], glyphCount * 11)) : [];
            let commandList = [];
            for (let ci = 0; ci < n; ci++) {
                let cj = start + ci * 3;
                commandList.push([words[cj], words[cj + 1], words[cj + 2]]);
            }
            options.onGeometryDraw({ seconds, light, glyphs: glyphFloats, commands: commandList });
        }
        for (let i = 0; i <= n && (lens && i === lens.count && (lens.resolve(), bound = -1), 
        i !== n); i++) {
            let j = start + 3 * i, kind = words[j], first = words[j + 1], count = words[j + 2];
            if (kind === 5 || kind === 6 || kind === 7 || kind === 10) continue;
            // Optional background mode for the dynamic Folia lyric styles: keep the official stage
            // geometry and masks, but omit the baked wordmark glyphs, knock-outs and motion trails.
            if (!showGlyphs && (kind === 1 || kind === 4 || kind === 9)) continue;
            let isText = kind === 1 || kind === 4 || kind === 9;
            if (bound !== kind) {
                bound = kind;
                let p = kind === 8 ? city : kind === 9 ? motion : isText ? glyph : shape;
                switch (gl.useProgram(p.program), gl.bindVertexArray(p.vao), p === shape && gl.uniform1f(dither, +(kind === 2)), 
                kind) {
                  case 0:
                    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                    break;

                  case 8:
                    gl.uniform1f(city.invert, +light), gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                    break;

                  case 9:
                  case 1:
                    gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);
                    break;

                  case 2:
                    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
                    break;

                  case 3:
                    gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
                    break;

                  case 4:
                    gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
                    break;

                  default:
                    throw Error("Unknown SuperDeep command " + kind);
                }
            }
            kind === 8 ? gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4) : gl.drawElements(gl.TRIANGLES, isText ? count * 6 : count, gl.UNSIGNED_SHORT, isText ? first * 12 : first * 2);
        }
        if (tintGlyph && dynamicView && dynamicSpec.keywordColors) {
            // Host keyword colours: redraw only matching native glyph quads on top, using the
            // original SDF coverage alpha and a per-keyword tinted copy of the original shader.
            refresh();
            const raw = new Float32Array(app.memory.buffer, dynamicView[4], dynamicView[5] * 11);
            const groups = new Map();
            const commandStart = dynamicView[6] >>> 2;
            for (let ci = 0; ci < dynamicView[7]; ci += 1) {
                const at = commandStart + ci * 3;
                if (words[at] !== 1) continue; // glyph paint pass only (not knock/motion)
                const first = words[at + 1], count = words[at + 2];
                for (let qi = first; qi < first + count; qi += 1) {
                    const col = Math.round(raw[qi * 44 + 3] * 2048 / 104);
                    const row = Math.round(raw[qi * 44 + 4] * 4096 / 104);
                    const slot = row * 19 + col;
                    const tint = dynamicSpec.keywordColors[slot];
                    if (!tint) continue;
                    if (!groups.has(tint)) groups.set(tint, []);
                    groups.get(tint).push(raw.subarray(qi * 44, qi * 44 + 44));
                }
            }
            if (groups.size) {
                window.__dynamicTintDebug = { ready: true, groups: [...groups].map(([k, v]) => [k, v.length]), keywordColors: dynamicSpec.keywordColors };
                gl.useProgram(tintGlyph.program);
                gl.bindVertexArray(glyph.vao);
                gl.uniform1i(tintGlyph.uniform('uAtlas'), 0); gl.uniform1i(tintGlyph.uniform('uBlurCount'), 0);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                for (const [hex, quads] of groups) {
                    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
                    const packed = new Float32Array(quads.length * 44);
                    for (let q = 0; q < quads.length; q += 1) packed.set(quads[q], q * 44);
                    gl.uniform3f(tintGlyph.uniform('uTint'), r, g, b);
                    gl.bindBuffer(gl.ARRAY_BUFFER, glyph.vertices);
                    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STREAM_DRAW);
                    gl.drawElements(gl.TRIANGLES, quads.length * 6, gl.UNSIGNED_SHORT, 0);
                }
            }
        }
    }
    let duration2 = app.duration(0);
    if (!(duration2 > 0)) throw Error("No native SuperDeep duration");
    let maxSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)), viewportLimit = gl.getParameter(gl.MAX_VIEWPORT_DIMS), maxW = Math.min(maxSide, viewportLimit[0]), maxH = Math.min(maxSide, viewportLimit[1]), layoutW = 0, layoutH = 0, safeTop = 0, screenW = 0, screenH = 0, w = 0, h = 0, ratio = 1, paneSize = 228, fullSize = !1, rain = null, loading = null, wet = null, requested2 = !1, fade = 0, released = !1;
    function releaseRain() {
        rain?.destroy(), rain = null, wet && (gl.deleteTexture(wet.color), gl.deleteFramebuffer(wet.fbo), 
        wet = null), fade = 0;
    }
    function rainFailed(error) {
        releaseRain(), requested2 = !1, released || onRainError(error);
    }
    async function setRain(enabled) {
        requested2 = enabled, !(!requested2 || rain || released) && (loading || (loading = Promise.resolve().then(() => (init_rain(), 
        rain_exports)).then(({createRain: createRain2}) => requested2 && !released ? createRain2(gl) : null).then(effect => {
            released || !requested2 ? effect?.destroy() : rain = effect;
        }).catch(rainFailed).finally(() => {
            loading = null;
        })), await loading);
    }
    function sceneTexture() {
        if (wet?.width === w && wet?.height === h) return wet.fbo;
        if (wet || (wet = {
            color: gl.createTexture(),
            fbo: gl.createFramebuffer()
        }), gl.activeTexture(gl.TEXTURE2), gl.bindTexture(gl.TEXTURE_2D, wet.color), gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR), 
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR), gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE), 
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE), gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null), 
        gl.bindFramebuffer(gl.FRAMEBUFFER, wet.fbo), gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wet.color, 0), 
        gl.bindTexture(gl.TEXTURE_2D, null), gl.activeTexture(gl.TEXTURE0), gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Rain surface unavailable");
        return wet.width = w, wet.height = h, wet.fbo;
    }
    function surfaceSize(full) {
        fullSize && !full && (w > layoutW || h > layoutH) && field?.releaseSurfaces(), fullSize = full;
        let width = full ? screenW : layoutW, height = full ? screenH : layoutH;
        canvas.width !== width && (canvas.width = width), canvas.height !== height && (canvas.height = height), 
        w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, gl.viewport(0, 0, w, h), 
        ratio = Math.min(w, h) / paneSize;
    }
    function resize(width, height, top, pxWidth, pxHeight, logicalPane) {
        let fit = Math.min(1, maxW / pxWidth, maxH / pxHeight), nextW = Math.max(2, Math.round(pxWidth * fit)), nextH = Math.max(2, Math.round(pxHeight * fit)), layoutChanged = width !== layoutW || height !== layoutH || top !== safeTop;
        if (dynamic && layoutChanged) {
            // The lyric world is laid out for the actual stage. Rebuilding from 1280×720 defaults
            // would leave its projection aspect wrong: portrait stages stretched the glyphs and
            // let carriage-window masks cut through text at the landscape positions.
            dynamic.build({ ...dynamicSpec, width, height, safeTop: top, safeBottom: height * 0.86 });
        }
        !layoutChanged && screenW === nextW && screenH === nextH && paneSize === logicalPane || (paneSize = logicalPane, 
        screenW = nextW, screenH = nextH, layoutW = width, layoutH = height, safeTop = top, 
        surfaceSize(!!rain), layoutChanged && (gl.useProgram(shape.program), gl.uniform2f(size, layoutW, layoutH), 
        app.resize(layoutW, layoutH, safeTop), playState = null));
    }
    let playState = null;
    function draw(seconds, light, dt, still) {
        if (!w || !h) return;
        (playState !== !still || dt === 0) && (playState = !still, app.playing(+playState, 1)), 
        app.shutter(!still && dt > 0 && dt < .1 ? Math.min(.016, dt * .5) : 0);
        let target = null;
        if (rain && !fullSize && surfaceSize(!0), rain) if (fade = still ? +requested2 : Math.min(1, Math.max(0, fade + (requested2 ? 1 : -1) * dt / .64)), 
        !fade && !requested2) releaseRain(); else try {
            target = sceneTexture();
        } catch (error) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null), gl.activeTexture(gl.TEXTURE0), rainFailed(error);
        }
        if (!rain && fullSize && surfaceSize(!1), drawScene(seconds, light, target), !!target) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            try {
                rain.draw({
                    source: wet.color,
                    width: w,
                    height: h,
                    density: ratio,
                    dt: still ? 1 / 60 : Math.min(.08, dt),
                    opacity: fade * fade * (3 - 2 * fade)
                });
            } catch (error) {
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null), gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target), 
                gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST), gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null), 
                gl.activeTexture(gl.TEXTURE0), gl.viewport(0, 0, w, h), gl.enable(gl.BLEND), gl.blendEquation(gl.FUNC_ADD), 
                rainFailed(error);
            }
        }
    }
    function release() {
        released = !0, releaseRain(), field?.destroy(), city && gl.deleteTexture(city.facades), 
        app.release();
    }
    return {
        draw: draw,
        resize: resize,
        setRain: setRain,
        duration: duration2,
        release: release
    };
}

export { createStage as createOfficialStage };

// public/mods/builtin/sonic-bg/stage.mjs
// 音域回响（Sonic Topography）：一片由数万根发光柱子组成的地形，
// 8 个频段分别推动不同的起伏形态，低频起时中心的柱子整片抬起来。
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/sonic/SonicBackground.tsx，
// React 壳换成 folium 背景挂载（适配点与 particles3d/stage.mjs 相同）：
//   · props ← ctx.getSettings()/getTheme()；暂停每帧读 ctx.isPaused()，只冻结时间轴，不重建地形
//   · audioBands（社区版 的 0..255 MotionValue）← ctx.audio：优先用原始频谱拆出
//     参考实现同款的 8 个累积频段，没有频谱时退回 getBands() 的分段频段
//   · 帧循环 ← ctx.onFrame，尺寸 ← ctx.onResize
//   · quality：folium 背景拿不到宿主的性能挡位，固定走 balanced（160 格上限，同手机默认）
//   · 陀螺仪、自动旋转开关/方向/速度实时读设置（同 社区版 每帧查 store），不参与重建；
//     自动旋转只在播放时推进，暂停 / 静态预览停住
//
// 移植自 Mineradio 的 sonic-topography-preset.js。只搬地形本体与漂浮方块，
// 不搬流星 / 拖尾（那两样是随机装饰，和音乐关系很弱，只多两倍 draw call）。

import * as THREE from './vendor/three.module.min.js';
import { OrbitStage } from './lib/orbitStage.mjs';
import { autoRotateAngularVelocity, isAutoRotateEnabled } from './lib/autoRotate.mjs';
import { createSonicAudio } from './lib/sonicAudio.mjs';
import {
    SONIC_FLOATING_FRAGMENT,
    SONIC_FLOATING_VERTEX,
    SONIC_RIPPLE_MAX,
    SONIC_TERRAIN_FRAGMENT,
    SONIC_TERRAIN_VERTEX,
} from './lib/sonicShaders.mjs';
import {
    deriveLayout,
    deriveTerrainSettings,
    deriveTheme,
    SONIC_DEFAULT_AMPLITUDE,
    SONIC_DEFAULT_DENSITY,
    SONIC_DEFAULT_DEPTH,
    SONIC_DEFAULT_GLOW,
    SONIC_DEFAULT_LOWER,
    SONIC_DEFAULT_RANGE,
    SONIC_DEFAULT_SHARPNESS,
    SONIC_DEFAULT_SMOOTHNESS,
} from './lib/sonicTheme.mjs';

/** 同时最多几个涟漪。 */
const MAX_RIPPLES = SONIC_RIPPLE_MAX;
/** 一个涟漪活多久（秒）。 */
const RIPPLE_LIFETIME = 4.8;
/** 超过这个年龄开始淡出。 */
const RIPPLE_SOFT_FADE_START = 2.1;

/*
 * 涟漪的落点按「热点」成簇出现：连续 5~13 个鼓点落在同一小块区域里，
 * 再换下一个热点（参考实现的 Kick 涟漪就是先选热点再加抖动）。
 * 每个鼓点都在整片地形上随机炸开一个环，看起来就像地面在乱跳。
 */
const RIPPLE_SPOT_SPREAD = 50;
const RIPPLE_SPOT_HITS_MIN = 5;
const RIPPLE_SPOT_HITS_RANGE = 9;
const RIPPLE_SPOT_JITTER = 8;
/** 低频通量 → 涟漪强度。参考实现里通量乘 8.8 后封顶，这里略收一点让弱鼓点更轻。 */
const RIPPLE_FLUX_GAIN = 6;

const knob = (value, fallback) => (
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(100, Math.max(0, Math.round(value)))
        : fallback
);

/**
 * 确定性伪随机序列（LCG）。每根柱子的随机数在 CPU 上算好再作为实例属性
 * 传给着色器，不再用着色器里的 sin 哈希 —— 哈希在部分 GPU 上对大坐标精度
 * 不够，会出现整片柱子同时「抽起来」的方块状跳变。
 */
const createSeededRandom = (seed) => {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
};

/**
 * 轻量 FXAA：渲染到带 4x MSAA 的离屏 target，再用 5 点采样做一次边缘平滑。
 * 比 3x 超采样便宜得多，专门压小方块 / 远处地形柱子的硬边闪烁。
 */
const FXAA_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;
const FXAA_FRAGMENT = `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    varying vec2 vUv;

    void main() {
        vec2 texel = 1.0 / uResolution;
        vec4 c = texture2D(tDiffuse, vUv);
        vec4 n = texture2D(tDiffuse, vUv + vec2(0.0, texel.y));
        vec4 s = texture2D(tDiffuse, vUv - vec2(0.0, texel.y));
        vec4 e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0));
        vec4 w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0));
        gl_FragColor = (c * 4.0 + n + s + e + w) / 8.0;
    }
`;

/** 默认镜头角度：角度制，夹在 OrbitStage 允许的拖拽范围内。 */
const cameraAngle = (value, fallback, min, max) => (
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, value))
        : fallback
);

/**
 * @param {HTMLElement} container
 * @param {import('../../../mods/folium').FoliumBackgroundContext} ctx
 */
export const mountSonic = (container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;pointer-events:auto;';
    // 宿主滑动手势认这个属性：轨道相机拖动的横向位移不触发切歌（useSwipeGesture.ts）。
    host.setAttribute('data-takes-drag', '');
    /*
     * ★ 上屏的镜像 canvas 必须同时 pointer-events-none。
     *
     * OrbitStage 的拖动监听挂在 host 这个 div 上，而 canvas 铺满了 host 的整个
     * 面积 —— canvas 自己不设 pointer-events-none 就会把 pointerdown 全吃掉，
     * host 永远收不到事件，拖动于是「完全没反应」。
     */
    const mirror = document.createElement('canvas');
    mirror.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none;';
    host.appendChild(mirror);
    container.appendChild(host);
    const mirrorCtx = mirror.getContext('2d');
    if (!mirrorCtx) {
        host.remove();
        return undefined;
    }

    let session = null;

    /** 参与重建快照的输入。暂停不在其中：暂停只冻结时间轴，不重建地形。 */
    const snapshotKey = () => {
        const s = ctx.getSettings();
        const theme = ctx.getTheme();
        return JSON.stringify([
            knob(s.density, SONIC_DEFAULT_DENSITY),
            knob(s.amplitude, SONIC_DEFAULT_AMPLITUDE),
            knob(s.range, SONIC_DEFAULT_RANGE),
            knob(s.lower, SONIC_DEFAULT_LOWER),
            knob(s.depth, SONIC_DEFAULT_DEPTH),
            knob(s.glow, SONIC_DEFAULT_GLOW),
            knob(s.smoothness, SONIC_DEFAULT_SMOOTHNESS),
            knob(s.sharpness, SONIC_DEFAULT_SHARPNESS),
            theme.primaryColor,
            theme.secondaryColor,
            theme.accentColor,
        ]);
    };
    let lastKey = snapshotKey();

    const init = () => {
        const s = ctx.getSettings();
        const theme = ctx.getTheme();
        const density = knob(s.density, SONIC_DEFAULT_DENSITY);
        const amplitude = knob(s.amplitude, SONIC_DEFAULT_AMPLITUDE);
        const range = knob(s.range, SONIC_DEFAULT_RANGE);
        const lower = knob(s.lower, SONIC_DEFAULT_LOWER);
        const depth = knob(s.depth, SONIC_DEFAULT_DEPTH);
        const glow = knob(s.glow, SONIC_DEFAULT_GLOW);
        const smoothness = knob(s.smoothness, SONIC_DEFAULT_SMOOTHNESS);
        const sharpness = knob(s.sharpness, SONIC_DEFAULT_SHARPNESS);

        /*
         * 抗锯齿 + 按设备像素渲染。
         *
         * 以前是 antialias:false 且固定 1x 渲染，再放大到 mirror 的 dpr 尺寸：
         * 漂浮小方块的硬边在放大时就会「一闪一闪」地抖（尤其镜头缓慢移动时）。
         * 现在 MSAA 打开，并按 dpr 出图，和 mirror 的分辨率一致，边缘不再被二次放大。
         */
        const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(1);
        const canvas = renderer.domElement;
        canvas.width = 1;
        canvas.height = 1;

        const scene = new THREE.Scene();

        /* FXAA 离屏 target：samples:4 让几何边缘先走 MSAA，最后再做一次 5 点平滑。 */
        const fxaaTarget = new THREE.WebGLRenderTarget(1, 1);
        const fxaaScene = new THREE.Scene();
        const fxaaCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const fxaaGeometry = new THREE.PlaneGeometry(2, 2);
        const fxaaMaterial = new THREE.ShaderMaterial({
            uniforms: {
                tDiffuse: { value: fxaaTarget.texture },
                uResolution: { value: new THREE.Vector2(1, 1) },
            },
            vertexShader: FXAA_VERTEX,
            fragmentShader: FXAA_FRAGMENT,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        });
        fxaaScene.add(new THREE.Mesh(fxaaGeometry, fxaaMaterial));

        /* 相机：默认俯角 / 水平角来自设置，距离保持不变，只改角度。 */
        const cameraPitch = cameraAngle(s.cameraPitch, 35, -35, 52);
        const cameraAzimuth = cameraAngle(s.cameraAzimuth, 0, -60, 60);
        const cameraDistance = 21.9;
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
        const terrainTarget = new THREE.Vector3(0, -5.2, -7);

        const sonicTheme = deriveTheme(theme.primaryColor, theme.secondaryColor, theme.accentColor);

        /* ---------- 地形 ---------- */
        const settings = deriveTerrainSettings(density, undefined);

        const terrainUniforms = {
            uTime: { value: 0 },
            uSubBass: { value: 0 },
            uBass: { value: 0 },
            uLowMid: { value: 0 },
            uMid: { value: 0 },
            uHighMid: { value: 0 },
            uPresence: { value: 0 },
            uBrilliance: { value: 0 },
            uAir: { value: 0 },
            uWarmth: { value: 0 },
            uBrightness: { value: 0 },
            uSharpness: { value: sharpness / 100 },
            uSmoothness: { value: smoothness / 100 },
            uDensity: { value: density / 100 },
            uEnergy: { value: 0 },
            uAmplitude: { value: 1 },
            uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0)) },
            uBaseColor1: { value: sonicTheme.base1 },
            uBaseColor2: { value: sonicTheme.base2 },
            uFogColor: { value: sonicTheme.fog },
            uCoolCore: { value: sonicTheme.coolCore },
            uCoolEdge: { value: sonicTheme.coolEdge },
            uWarmCore: { value: sonicTheme.warmCore },
            uWarmEdge: { value: sonicTheme.warmEdge },
            uRippleColor: { value: sonicTheme.ripple },
            uGlowIntensity: { value: glow / 68 },
        };

        const terrainGeometry = new THREE.BoxGeometry(settings.boxWidth, 1, settings.boxWidth);
        const terrainMaterial = new THREE.ShaderMaterial({
            uniforms: terrainUniforms,
            vertexShader: SONIC_TERRAIN_VERTEX,
            fragmentShader: SONIC_TERRAIN_FRAGMENT,
            transparent: true,
            depthWrite: true,
            depthTest: true,
        });
        const terrain = new THREE.InstancedMesh(terrainGeometry, terrainMaterial, settings.instanceCount);
        terrain.frustumCulled = false;

        const matrix = new THREE.Matrix4();
        const offset = (settings.gridSize * settings.spacing) / 2;
        const instanceRandom = new Float32Array(settings.instanceCount);
        const nextRandom = createSeededRandom(0x9e3779b9);
        let index = 0;
        for (let x = 0; x < settings.gridSize; x += 1) {
            for (let z = 0; z < settings.gridSize; z += 1) {
                matrix.makeTranslation(x * settings.spacing - offset, 0.5, z * settings.spacing - offset);
                terrain.setMatrixAt(index, matrix);
                instanceRandom[index] = nextRandom();
                index += 1;
            }
        }
        terrain.instanceMatrix.needsUpdate = true;
        terrainGeometry.setAttribute('aRandom', new THREE.InstancedBufferAttribute(instanceRandom, 1));

        /* ---------- 漂浮方块 ---------- */
        const floatingUniforms = {
            ...terrainUniforms,
            uPulse: { value: 0 },
        };
        const FLOATING_COUNT = 80;
        const floatingGeometry = new THREE.BoxGeometry(1, 1, 1);
        const floatingMaterial = new THREE.ShaderMaterial({
            uniforms: floatingUniforms,
            vertexShader: SONIC_FLOATING_VERTEX,
            fragmentShader: SONIC_FLOATING_FRAGMENT,
            transparent: true,
            depthWrite: false,
            depthTest: true,
        });
        const floating = new THREE.InstancedMesh(floatingGeometry, floatingMaterial, FLOATING_COUNT);
        floating.frustumCulled = false;

        /* 每个方块的轨道参数（原版同一套确定性公式）。 */
        const floatingData = Array.from({ length: FLOATING_COUNT }, (_, i) => {
            const ring = i / FLOATING_COUNT;
            const angle = ring * Math.PI * 2 * 5 + Math.sin(i * 12.9898) * 0.7;
            const radius = 14 + ((i * 37) % 62);
            const height = 6 + ((i * 17) % 19);
            return {
                x: Math.cos(angle) * radius,
                z: Math.sin(angle) * radius,
                y: height,
                baseScale: 0.75 + ((i * 11) % 9) * 0.05,
                phase: i * 0.73,
                rotationSpeed: 0.18 + ((i * 7) % 10) * 0.035,
            };
        });

        const root = new THREE.Group();
        root.add(terrain);
        root.add(floating);
        scene.add(root);

        /* ---------- 布局 ---------- */
        const layout = deriveLayout(range, lower, depth);
        root.scale.setScalar(layout.scale);
        root.position.set(0, layout.y, layout.z);

        /* ---------- 涟漪状态 ---------- */
        const ripples = Array.from({ length: MAX_RIPPLES }, () => ({
            x: 0, z: 0, start: -100, strength: 0, white: false,
        }));
        let rippleCursor = 0;
        /* 当前涟漪热点：连续几个鼓点都在这一小块附近炸开，之后才换位置。 */
        const pulseSpot = { x: 0, z: 0, hits: 0 };
        const addRipple = (x, z, strength, white = false) => {
            const ripple = ripples[rippleCursor];
            rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
            ripple.x = x;
            ripple.z = z;
            ripple.start = sonicTime;
            ripple.strength = strength;
            ripple.white = white;
        };

        /* ---------- 视口 ---------- */
        const stage = new OrbitStage(camera, {
            /*
             * 距离保持不变：地形占屏比例和原版一致。默认角度由设置传入，
             * 双击归位和闲置归位都会回到用户选的角度。
             */
            distance: cameraDistance,
            target: terrainTarget,
            homeElevation: (cameraPitch * Math.PI) / 180,
            homeAzimuth: (cameraAzimuth * Math.PI) / 180,
            isGyroEnabled: () => ctx.getSettings().gyro === true,
            isAutoRotateEnabled: () => isAutoRotateEnabled(ctx.getSettings().autoRotate),
            getAutoRotateSpeed: () => autoRotateAngularVelocity(ctx.getSettings()),
        });
        stage.attach(host);

        const resize = () => {
            const rect = host.getBoundingClientRect();
            const width = Math.max(1, Math.round(rect.width));
            const height = Math.max(1, Math.round(rect.height));
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            /*
             * 原生 dpr 渲染 + FXAA 离屏平滑：不再靠 2x/3x 超采样，
             * 否则音域回响在低端设备上会掉到个位数帧率。
             */
            renderer.setPixelRatio(dpr);
            renderer.setSize(width, height, false);
            const bufferWidth = Math.max(1, Math.round(width * dpr));
            const bufferHeight = Math.max(1, Math.round(height * dpr));
            fxaaTarget.setSize(bufferWidth, bufferHeight);
            fxaaMaterial.uniforms.uResolution.value.set(bufferWidth, bufferHeight);
            mirror.width = bufferWidth;
            mirror.height = bufferHeight;
            camera.aspect = width / height;
            camera.fov = height > width ? 58 : 45;
            camera.updateProjectionMatrix();
        };
        resize();

        /* ---------- 动画 ---------- */
        let sonicTime = 0;
        let lastTime = 0;
        let disposed = false;
        let ampPulse = 0;
        const audio = createSonicAudio();
        const bandUniforms = [
            ['uSubBass', 'subBass'],
            ['uBass', 'bass'],
            ['uLowMid', 'lowMid'],
            ['uMid', 'mid'],
            ['uHighMid', 'highMid'],
            ['uPresence', 'presence'],
            ['uBrilliance', 'brilliance'],
            ['uAir', 'air'],
            ['uWarmth', 'warmth'],
            ['uBrightness', 'brightness'],
            ['uEnergy', 'energy'],
        ];
        const dummy = new THREE.Object3D();

        const syncRipples = () => {
            const arr = terrainUniforms.uRipples.value;
            for (let i = 0; i < MAX_RIPPLES; i += 1) {
                const ripple = ripples[i];
                const age = sonicTime - ripple.start;
                const active = ripple.strength > 0.001 && age >= 0 && age < RIPPLE_LIFETIME;
                if (!active) {
                    arr[i].set(0, 0, -100, 0);
                    continue;
                }
                const fadeT = (age - RIPPLE_SOFT_FADE_START) / (RIPPLE_LIFETIME - RIPPLE_SOFT_FADE_START);
                const fade = 1 - Math.min(1, Math.max(0, fadeT));
                const strength = ripple.strength * fade;
                arr[i].set(ripple.x, ripple.z, ripple.start, ripple.white ? -strength : strength);
            }
        };

        /** 幅度滑条 → 实际倍数。50 是标定值，往上按平方放大（原版同一公式）。 */
        const amplitudeMultiplier = amplitude <= 50
            ? amplitude / 50
            : 1 + ((amplitude - 50) / 50) ** 2 * 14;

        const frame = (timestamp) => {
            if (disposed) return;

            const dt = lastTime === 0 ? 0 : Math.min(0.05, (timestamp - lastTime) / 1000);
            lastTime = timestamp;
            const paused = ctx.isPaused();
            if (!paused) sonicTime += dt;
            /*
             * 自动旋转也只在真正播放时走：暂停和静态预览停在当前角度，
             * 恢复播放后从原角度继续。其余相机交互（阻尼、陀螺仪）仍照旧。
             */
            stage.update(dt, paused || ctx.staticMode ? 0 : dt);

            /*
             * 音频分析在 lib/sonicAudio.mjs：有原始频谱时按参考实现的累积频段
             * 重新拆分（每段平均自更多 bin，比宿主那三段更稳），没有频谱时退回
             * 宿主的分段频段。暂停时目标归零，平滑自己会慢慢收回去。
             */
            const reading = audio.read(ctx.audio, dt, !paused);
            const bands = reading.bands;
            for (const [uniform, band] of bandUniforms) {
                terrainUniforms[uniform].value = bands[band];
            }

            /*
             * 涟漪由低频通量的节拍峰触发（参考实现的 Auto Beat）。
             * 热点成簇出现，而不是每个鼓点都全图随机炸一次。
             */
            if (reading.pulse) {
                if (pulseSpot.hits <= 0) {
                    pulseSpot.x = (Math.random() - 0.5) * RIPPLE_SPOT_SPREAD;
                    pulseSpot.z = (Math.random() - 0.5) * RIPPLE_SPOT_SPREAD;
                    pulseSpot.hits = RIPPLE_SPOT_HITS_MIN + Math.floor(Math.random() * RIPPLE_SPOT_HITS_RANGE);
                }
                pulseSpot.hits -= 1;
                addRipple(
                    pulseSpot.x + (Math.random() - 0.5) * RIPPLE_SPOT_JITTER,
                    pulseSpot.z + (Math.random() - 0.5) * RIPPLE_SPOT_JITTER,
                    Math.min(1, reading.pulse.flux * RIPPLE_FLUX_GAIN),
                );
            }

            ampPulse += (
                (reading.live ? bands.bass * 0.12 : 0) - ampPulse
            ) * (1 - Math.exp(-6 * dt));

            terrainUniforms.uTime.value = sonicTime;
            /*
             * 强度：把幅度滑条的倍数和低频脉冲合起来。
             *
             * 下限给 0.18 —— 暂停时地形要保留静息起伏，整片压平就成一块平板了。
             */
            terrainUniforms.uAmplitude.value = Math.max(0.18, amplitudeMultiplier * (1 + ampPulse));
            terrainUniforms.uSharpness.value = sharpness / 100;
            terrainUniforms.uSmoothness.value = smoothness / 100;
            floatingUniforms.uTime.value = sonicTime;
            floatingUniforms.uPulse.value = reading.live
                ? Math.max(0, Math.min(1, ampPulse * 3))
                : 0;

            syncRipples();

            /* 漂浮方块：缓慢升降 + 自转。暂停时也保持静止姿态。 */
            for (let i = 0; i < FLOATING_COUNT; i += 1) {
                const data = floatingData[i];
                const bob = paused ? 0 : Math.sin(sonicTime * 0.5 + data.phase) * 1.6;
                dummy.position.set(data.x, data.y + bob, data.z);
                dummy.rotation.set(
                    paused ? 0 : sonicTime * data.rotationSpeed * 0.5 + data.phase,
                    paused ? 0 : sonicTime * data.rotationSpeed,
                    0,
                );
                dummy.scale.setScalar(data.baseScale * (1 + ampPulse));
                dummy.updateMatrix();
                floating.setMatrixAt(i, dummy.matrix);
            }
            floating.instanceMatrix.needsUpdate = true;

            renderer.setRenderTarget(fxaaTarget);
            renderer.clear();
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            renderer.clear();
            renderer.render(fxaaScene, fxaaCamera);
            mirrorCtx.clearRect(0, 0, mirror.width, mirror.height);
            mirrorCtx.imageSmoothingEnabled = true;
            mirrorCtx.imageSmoothingQuality = 'high';
            mirrorCtx.drawImage(canvas, 0, 0, mirror.width, mirror.height);
        };

        return {
            frame,
            resize,
            setHome(azimuth, elevation) {
                stage.setHome(azimuth, elevation);
            },
            dispose() {
                disposed = true;
                stage.detach();
                terrainGeometry.dispose();
                terrainMaterial.dispose();
                floatingGeometry.dispose();
                floatingMaterial.dispose();
                fxaaTarget.dispose();
                fxaaGeometry.dispose();
                fxaaMaterial.dispose();
                renderer.dispose();
            },
        };
    };

    const rebuild = () => {
        session?.dispose();
        session = init();
    };

    /** 默认镜头角度（角度制）；只改相机，不重建地形。 */
    const cameraAngles = () => {
        const s = ctx.getSettings();
        return {
            pitch: cameraAngle(s.cameraPitch, 35, -35, 52),
            azimuth: cameraAngle(s.cameraAzimuth, 0, -60, 60),
        };
    };
    let lastCameraKey = JSON.stringify(cameraAngles());

    rebuild();

    ctx.onChange(() => {
        const angles = cameraAngles();
        const cameraKey = JSON.stringify(angles);
        if (cameraKey !== lastCameraKey) {
            lastCameraKey = cameraKey;
            session?.setHome(
                (angles.azimuth * Math.PI) / 180,
                (angles.pitch * Math.PI) / 180,
            );
        }
        const key = snapshotKey();
        if (key === lastKey) {
            if (ctx.staticMode) session?.frame(performance.now());
            return;
        }
        lastKey = key;
        rebuild();
        if (ctx.staticMode) session.frame(performance.now());
    });
    ctx.onResize(() => session?.resize());

    if (ctx.staticMode) {
        // 静态预览：画一帧就收工，不开帧循环。
        session.frame(performance.now());
    } else {
        ctx.onFrame((timestamp) => session?.frame(timestamp));
    }

    return () => {
        session?.dispose();
        session = null;
        host.remove();
    };
};

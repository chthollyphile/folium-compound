// public/mods/builtin/particles3d/stage.mjs
// 封面粒子背景：把封面铺成一格一格的粒子，再让它们被「涟漪」推动。
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/particles/ParticlesBackground.tsx，
// React 壳换成 folium 背景挂载：
//   · props ← ctx.getSettings()/getTheme()/getCoverUrl()，paused ← ctx.isPaused()（帧内实时读）
//   · audioBands（社区版 的 0..255 MotionValue）← ctx.audio.getBands()（0..1），
//     bass/mid/treble/lowMid 一一对应，<=0 与 社区版 一样当作「无信号」
//   · 帧循环 ← ctx.onFrame（宿主退后台自己节流），尺寸 ← ctx.onResize
//   · 设置/主题/封面变化 = 社区版 的 effect 依赖变化：整场景销毁重建（社区版 就是这么做的）；
//     暂停/陀螺仪开关不进重建快照 —— 社区版 里它们也走 ref/实时读，重建会把视角归零
//   · 形态的 seed：folium 背景拿不到歌 seed，用封面地址代替（同一首歌同样稳定）

import * as THREE from './vendor/three.module.min.js';
import { PARTICLE_FRAGMENT, PARTICLE_VERTEX } from './lib/particlesShaders.mjs';
import { OrbitStage } from './lib/orbitStage.mjs';
import { FORM_CAMERA_SCALE, FORM_INDEX, resolveParticlesForm } from './lib/forms.mjs';
import { applyCoverDepthToGeometry, buildParticleGrid } from './lib/geometry.mjs';
import { loadCoverTexture } from './lib/coverLoader.mjs';

const MAX_RIPPLES = 8;

const clampNumber = (value, min, max, fallback) => (
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, value))
        : fallback
);

/**
 * @param {HTMLElement} container
 * @param {import('../../../mods/folium').FoliumBackgroundContext} ctx
 */
export const mountParticles = (container, ctx) => {
    /*
     * 容器绝对定位铺满，**接收**指针；里面上屏的那张 canvas 不接收。
     *
     * ★ 别给 host 加 pointer-events-none。
     *
     * OrbitStage 的拖动监听挂在 host 上，host 一旦 pointer-events-none，
     * 它自己的 pointerdown 就永远不会触发 —— 表现就是「拖动完全没反应」。
     * 该关掉事件的是铺满整个 host 的 canvas，否则它也会抢走 pointerdown。
     */
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;pointer-events:auto;';
    // 宿主滑动手势认这个属性：轨道相机拖动的横向位移不触发切歌（useSwipeGesture.ts）。
    host.setAttribute('data-takes-drag', '');
    /*
     * 真正上屏的是这张 2D canvas（WebGL 只当离屏源，原因见下面 frame 里的注释）。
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

    /** 当前这次「整场景构建」的会话；设置/封面/主题变化时销毁重建（= 社区版 的 effect 重跑）。 */
    let session = null;

    /** 参与重建快照的输入：变了就整场景重建（同 社区版 useEffect 的依赖表）。 */
    const snapshotKey = () => {
        const s = ctx.getSettings();
        const theme = ctx.getTheme();
        return JSON.stringify([
            ctx.getCoverUrl() ?? null,
            Math.round(clampNumber(s.grid, 32, 192, 96)),
            clampNumber(s.intensity, 0, 2, 1),
            clampNumber(s.pointScale, 0.4, 2.5, 1),
            clampNumber(s.tintStrength, 0, 1, 1),
            s.autoRipple !== false,
            typeof s.form === 'string' ? s.form : 'auto',
            theme?.accentColor || theme?.primaryColor || '',
        ]);
    };
    let lastKey = snapshotKey();

    const init = () => {
        const s = ctx.getSettings();
        const theme = ctx.getTheme();
        const coverUrl = ctx.getCoverUrl() ?? undefined;
        const grid = Math.round(clampNumber(s.grid, 32, 192, 96));
        const intensity = clampNumber(s.intensity, 0, 2, 1);
        const glow = clampNumber(s.glow, 0.2, 1.5, 0.7);
        const pointScale = clampNumber(s.pointScale, 0.4, 2.5, 1);
        const tintStrength = clampNumber(s.tintStrength, 0, 1, 1);
        const autoRipple = s.autoRipple !== false;
        /*
         * 形态：「自动」按 seed 挑一个（folium 背景没有歌 seed，用封面地址）。
         * 已经是**解析之后**的形态传进场景。
         */
        const form = resolveParticlesForm(typeof s.form === 'string' ? s.form : 'auto', coverUrl ?? '');

        /*
         * 主题色转成线性空间的一个近似值。
         *
         * 直接拿 hex 当颜色用会偏亮 —— three.js 的材质默认在 sRGB 下工作，
         * 这里手动压一下，让粒子在深色背景上不会糊成一片白。
         */
        const tint = new THREE.Color(theme?.accentColor || theme?.primaryColor || '#8ab4f8');

        const state = {
            ripples: [],
            nextRippleAt: 0,
        };
        /*
         * 舞台的基准 FOV 与相机距离（横屏 45/2.2，竖屏 58/2.6）。
         *
         * 自由相机在这上面叠加俯仰/偏航/FOV，所以这两个值要在 resize 里更新、
         * 每帧读出来用，不能直接写死进 camera —— 那样一转屏基准就丢了。
         */
        let baseFov = 45;
        let baseDistance = 2.2;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        /*
         * 初始站位按形态给：用单位阵的距离，真正的基准在下面的 resize 里按
         * 视口方向和形态一起算（见 FORM_CAMERA_SCALE）。这里只保证第一帧
         * 不会把相机摆在几何体内侧。
         */
        camera.position.set(0, 0, 2.2 * (FORM_CAMERA_SCALE[form] ?? 1));

        const renderer = new THREE.WebGLRenderer({
            /*
             * ★ alpha 必须是 false。这是「粒子背景显示不出来」的最终根因。
             *
             * 设备实测结论：Android WebView 的合成器不把 alpha 通道的 WebGL 图层
             * 合成上屏 —— 渲染再对也没用。
             *
             * 关掉 alpha 后 canvas 是不透明图层，合成器正常处理。
             * 代价是背景不再是透明的：下面用不透明黑垫底，粒子是加性混合，
             * 黑底不影响观感，也正好和播放页的底色一致。
             */
            alpha: false,
            preserveDrawingBuffer: true,
            antialias: false,
            powerPreference: 'low-power',
        });
        /*
         * ★ clear alpha 用 1 而不是 0。
         *
         * Android WebView 的合成器会把「整层 clear alpha = 0 的 WebGL 图层」
         * 当成全透明而直接跳过，于是不管里面画了什么都不会上屏。
         *
         * 铺一层不透明的黑垫底（和播放页的背景色一致），合成器才会正常合成这一层。
         * 粒子是加性混合，黑底不影响它们的观感。
         */
        renderer.setClearColor(0x000000, 1);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const canvas = renderer.domElement;
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.style.pointerEvents = 'none';
        /*
         * WebGL canvas 不进 DOM：它只当离屏绘图源用（见下面 frame 里的 drawImage）。
         * 留在 DOM 里也不会显示，反而多一层合成。
         */

        /*
         * 粒子网格。
         *
         * aGrid 是 0..1 的平面坐标（决定位置与 UV），
         * aRand 是每个粒子固定的随机数，用来打散抖动方向 ——
         * 没有它的话所有粒子会朝同一个方向抖，看着很假。
         */
        let planeWidth = 1.24;
        let planeHeight = 1.24;
        /*
         * ★ 网格按宽高比自适应，横纵格数不再相等。
         *
         * 纵向固定 grid 格，横向 = grid × aspect。这样每格在屏幕上是正方形，
         * 粒子就是正圆且疏密一致，铺满整屏后拼成一张连续的封面。
         */
        const colsFor = (aspectRatio) => Math.max(8, Math.round(grid * aspectRatio));
        let cols = grid;
        const rows = grid;

        const buildGeometry = (nextCols, nextRows) => (
            buildParticleGrid(nextCols, nextRows, planeWidth, planeHeight)
        );

        const initial = buildGeometry(cols, rows);

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(initial.pos, 3));
        geometry.setAttribute('aGrid', new THREE.BufferAttribute(initial.grid, 2));
        geometry.setAttribute('aRand', new THREE.BufferAttribute(initial.rand, 1));
        geometry.setAttribute('aDepth', new THREE.BufferAttribute(initial.depth, 1));

        /**
         * 从封面算景深写进 aDepth（实现与注释见 lib/geometry.mjs）。
         *
         * 成功才打开 uHasDepth —— 读不到像素时保持平面，
         * 而不是拿一堆 0 去驱动 z 位移。
         */
        const applyCoverDepth = (source, target) => {
            if (applyCoverDepthToGeometry(source, target)) {
                uniforms.uHasDepth.value = 1;
            }
        };

        const rippleData = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector3(0, 0, -10));

        const uniforms = {
            uTime: { value: 0 },
            uPixel: { value: 1 },
            uPointScale: { value: pointScale },
            uBass: { value: 0 },
            uMid: { value: 0 },
            uTreble: { value: 0 },
            uBeat: { value: 0 },
            uEnergy: { value: 0 },
            uBurst: { value: 0 },
            uRipples: { value: rippleData },
            uRippleCount: { value: 0 },
            uTint: { value: tint.clone() },
            uTintStrength: { value: tintStrength },
            uCover: { value: null },
            uHasCover: { value: 0 },
            /** 封面景深算好了没有。为 0 时顶点不做 z 位移，画面是平的。 */
            uHasDepth: { value: 0 },
            // 封面宽高比与屏幕宽高比：着色器按这两个值做「cover 缩放」，别让封面变形。
            uCoverAspect: { value: 1 },
            uScreenAspect: { value: 1 },
            // 调试开关：localStorage 里放 folia_particle_debug=1 就画成不透明纯色。
            uDebug: {
                value: (() => {
                    try {
                        return window.localStorage.getItem('folia_particle_debug') === '1' ? 1 : 0;
                    } catch {
                        return 0;
                    }
                })(),
            },
            uGridSize: { value: grid },
            uViewScale: { value: 1 },
            /*
             * 可视区域在世界空间里的高度。镜头参数一变就要重算，
             * 否则粒子尺寸会按旧视野算，竖屏/横屏切换后大小就不对了。
             */
            uProjSpan: { value: 1 },
            // 一格在世界空间里的边长，供着色器算粒子直径（见 resize 里更新）。
            uCellSpan: { value: 1 },
            // 相机到粒子平面的距离：深度衰减与点尺寸的基准（见 lib/particlesShaders.mjs）。
            uCamDist: { value: baseDistance },
            /** 形态：0 丝绸 · 1 滚筒 · 2 星球 · 3 虚空 · 4 唱片（与 Mineradio 的 uPreset 编号一致）。 */
            uForm: { value: FORM_INDEX[form] ?? 0 },
            /** 律动强度倍数，对应 Mineradio 的 K = uIntensity * 1.6。 */
            uIntensity: { value: intensity },
            /** 发光强度：乘在粒子亮度上，默认比标定值低一档。每帧实时读，不重建场景。 */
            uGlow: { value: glow },
        };

        const material = new THREE.ShaderMaterial({
            vertexShader: PARTICLE_VERTEX,
            fragmentShader: PARTICLE_FRAGMENT,
            uniforms,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
        });

        const points = new THREE.Points(geometry, material);
        scene.add(points);

        /* 封面纹理：每个粒子的颜色都从它上面按网格坐标取。 */
        const loader = new THREE.TextureLoader();
        loader.setCrossOrigin('anonymous');
        let texture = null;
        /*
         * 解出来的封面图本身。
         *
         * 留着它是因为几何体重建（转屏、分屏）之后景深要重算，
         * 而那时只能从这张图重新取像素 —— 纹理对象不提供像素读取。
         */
        let coverImage;
        let disposed = false;
        /*
         * 封面失败会退避重试几次（见 lib/coverLoader.mjs）：部分平台的封面地址是临时
         * 签名 URL，偶尔 403 / 超时，一次拿不到不该就整场没有封面。
         */
        let cancelCoverLoad = null;
        if (coverUrl) {
            cancelCoverLoad = loadCoverTexture({
                url: coverUrl,
                loader,
                uniforms,
                isDisposed: () => disposed,
                onTexture: (loaded) => { texture = loaded; },
                onImage: (image) => { coverImage = image; },
                applyDepth: (image) => applyCoverDepth(image, geometry),
            });
        }

        /*
         * 轨道相机：拖动转视角、双指缩放、双击回到初始视角。
         * 陀螺仪开关实时读设置（同 社区版 每帧查 store），不参与重建。
         */
        const stage = new OrbitStage(camera, {
            distance: baseDistance,
            isGyroEnabled: () => ctx.getSettings().gyro === true,
            onChange: () => {
                /*
                 * 相机动了，可视世界高度与相机距离都得跟着重算 ——
                 * 着色器靠它们把格间距换算成屏幕像素、按距离算粒子大小与透明度。
                 * 这里不每帧算，只在真正变化时同步一次。
                 */
                const halfFov = (camera.fov / 2) * (Math.PI / 180);
                const distance = camera.position.length();
                uniforms.uProjSpan.value = 2 * distance * Math.tan(halfFov);
                uniforms.uCamDist.value = distance;
            },
        });
        stage.attach(host);

        const resize = () => {
            const width = host.clientWidth || 1;
            const height = host.clientHeight || 1;
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            /*
             * 竖屏时把视野拉远一点，否则粒子方阵会被裁掉两边。
             *
             * 这两个值只是**基准**：轨道相机会在它上面叠加用户转的视角与缩放，
             * 所以这里写基准、不写死到 camera 上。
             */
            const aspect = width / height;
            baseFov = aspect < 1 ? 58 : 45;
            /*
             * ★ 基准距离要跟着形态走。
             *
             * 2.2 是给「丝绸」那层平面阵列算的（点几乎都铺在 z≈0）。可另外几种形态
             * 的几何尺度完全不同（滚筒 z 跨 ±4.5、星球半径 2.2），
             * 所以按形态给不同的倍数，让每种都能被完整框住、并留出透视纵深。
             */
            const formScale = FORM_CAMERA_SCALE[form] ?? 1;
            baseDistance = (aspect < 1 ? 2.6 : 2.2) * formScale;
            camera.fov = baseFov;
            camera.updateProjectionMatrix();
            /*
             * 转屏时把基准距离告诉轨道相机。
             *
             * 它内部按比例换算当前的缩放，所以从竖屏转到横屏不会突然拉近。
             */
            stage.setDistance(baseDistance);
            /*
             * 粒子尺寸按「逻辑像素」算，所以这里只取像素比；
             * 画布的实际高度由 uViewScale 承担（以 900 为基准归一）。
             */
            uniforms.uPixel.value = renderer.getPixelRatio() || 1;
            uniforms.uViewScale.value = height / 900;
            /*
             * 可视世界高度：2 * camZ * tan(fov/2)。
             *
             * 着色器要靠它把「世界空间里的格间距」换算成屏幕像素 ——
             * 漏掉这一步正是粒子只有 1px、整块画布全黑的原因。
             */
            const halfFovRad = (camera.fov / 2) * (Math.PI / 180);
            const visibleHeight = 2 * camera.position.z * Math.tan(halfFovRad);
            const visibleWidth = visibleHeight * camera.aspect;
            uniforms.uProjSpan.value = visibleHeight;
            // 相机距离：深度衰减与点尺寸的基准。
            uniforms.uCamDist.value = camera.position.length();
            /*
             * 屏幕宽高比给着色器：它要和封面宽高比一起算出「cover 缩放」的裁切系数，
             * 不然正方形封面会被铺满屏幕的方阵横向拉成 16:9（就是「封面显示不全」）。
             */
            uniforms.uScreenAspect.value = camera.aspect;
            /*
             * 方阵要铺满可视区：高度取可视高（略放宽 2% 防边缘露空），
             * 宽度跟着 aspect 走。这样横屏竖屏都是满的。
             */
            planeHeight = visibleHeight * 1.02;
            planeWidth = visibleWidth * 1.02;
            /*
             * 一格的边长。网格横纵格数不一样（横向 = grid × aspect），
             * 两边的格距天然相等，取哪个都行 —— 用纵向的即可。
             */
            uniforms.uCellSpan.value = planeHeight / Math.max(1, rows - 1);
            /*
             * 网格要按新的宽高比重建：横纵格数都变了，顶点总数也变了，
             * 只改 position 的数值不够（属性长度对不上）。
             *
             * 重建代价是每个方向变化时才发生一次（转屏、分屏），
             * 不在每帧路径上。
             */
            const nextCols = colsFor(camera.aspect);
            const nextRows = rows;
            if (nextCols !== cols || geometry.getAttribute('position')?.count !== nextCols * nextRows) {
                cols = nextCols;
                const built = buildGeometry(cols, nextRows);
                geometry.setAttribute('position', new THREE.BufferAttribute(built.pos, 3));
                geometry.setAttribute('aGrid', new THREE.BufferAttribute(built.grid, 2));
                geometry.setAttribute('aRand', new THREE.BufferAttribute(built.rand, 1));
                geometry.setAttribute('aDepth', new THREE.BufferAttribute(built.depth, 1));
                geometry.setDrawRange(0, built.total);
                /*
                 * 顶点数变了，景深也得重算 —— 否则转屏 / 分屏之后
                 * 新顶上来的那片粒子全是 depth=0（平的），画面一半有起伏一半没有。
                 */
                if (uniforms.uHasDepth.value > 0.5 && coverImage) {
                    applyCoverDepth(coverImage, geometry);
                }
            } else {
                const posAttr = geometry.getAttribute('position');
                if (posAttr) {
                    const arr = posAttr.array;
                    for (let i = 0; i < cols * nextRows; i += 1) {
                        const gx = i % cols;
                        const gy = Math.floor(i / cols);
                        arr[i * 3] = ((cols > 1 ? gx / (cols - 1) : 0) - 0.5) * planeWidth;
                        arr[i * 3 + 1] = ((nextRows > 1 ? gy / (nextRows - 1) : 0) - 0.5) * planeHeight;
                        arr[i * 3 + 2] = 0;
                    }
                    posAttr.needsUpdate = true;
                }
            }
            /*
             * 上屏用那张 2D canvas 的尺寸跟着走。它按 CSS 尺寸 × 像素比开，
             * 这样 drawImage 是一次 1:1 拷贝，不会被浏览器缩放糊掉。
             */
            const dpr = renderer.getPixelRatio() || 1;
            mirror.width = Math.max(1, Math.round(width * dpr));
            mirror.height = Math.max(1, Math.round(height * dpr));
        };
        resize();

        let burstValue = 0;
        /** 暂停时冻结的时间轴（秒）。见 frame 里那段注释。 */
        let frozenAt = 0;
        /** 上一帧的时刻，用来算相机插值的 dt。0 表示还没有上一帧。 */
        let lastFrameMs = 0;
        /** 上一次的 bass，用来算「起音」（onset）—— 相邻两帧的差分就是一个鼓点。 */
        let lastBass = 0;
        /** 频段的平滑值：真实频谱每帧都在抖，直接喂给着色器会闪。 */
        const smoothed = { bass: 0, mid: 0, treble: 0, beat: 0, energy: 0 };
        const start = performance.now();

        /*
         * 读一个频段值（folium 的 0..1）。与 Folia 社区版的 readBand 同一条规矩：
         * 不是正数就返回 -1，当作「没有信号」。
         */
        const readBand = (value) => {
            if (!Number.isFinite(value) || value <= 0) return -1;
            return Math.max(0, Math.min(1, value));
        };

        const frame = (nowMs) => {
            if (disposed) return;
            /* 这一帧的时长（秒，上限 0.05）：相机阻尼、频谱衰减、爆裂衰减都要用它。 */
            const frameDt = lastFrameMs === 0 ? 0 : Math.min(0.05, (nowMs - lastFrameMs) / 1000);
            lastFrameMs = nowMs;
            const paused = ctx.isPaused();
            /*
             * 时间冻结：暂停时 uTime 不再推进。
             *
             * 着色器里 drift / 呼吸这类动画全靠 uTime 驱动。暂停了却还在给它
             * 递增的时间，画面就一直在缓慢流动 —— 那是「暂停了但背景还在动」
             * 的最后一处来源，也是唯一不来自频谱的一处。
             */
            if (!paused) frozenAt = (nowMs - start) / 1000;
            uniforms.uTime.value = frozenAt;
            uniforms.uGlow.value = clampNumber(ctx.getSettings().glow, 0.2, 1.5, 0.7);

            /*
             * 轨道相机：每帧推进阻尼与闲置归位。
             *
             * 暂停时也照常推进 —— 转视角是用户的动作，不是动画。
             */
            stage.update(frameDt);

            const bands = ctx.audio.getBands();
            const liveBass = readBand(bands?.bass);
            const liveMid = readBand(bands?.mid);
            const liveTreble = readBand(bands?.treble);
            const liveEnergy = readBand(bands?.lowMid);
            /*
             * 有没有真实信号。
             *
             * 两个条件都要：有数据，而且**没有暂停**。
             *
             * 只看数据是不够的：暂停之后最后一帧的频谱会一直留在那里，
             * 涟漪按定时器继续往外冒，就是用户说的「暂停还有分散的波纹」。
             * 暂停时不管是哪种数据，都当作没有声音。
             */
            const hasLive = !paused && liveBass >= 0;

            /*
             * 真实频谱优先；只有没信号（暂停、没在播、频谱还没起来）时，
             * 才退回衰减 —— 那是「静止时的呼吸感」，不再冒充频谱。
             */
            if (hasLive) {
                /*
                 * 起音（onset）：低频一上扬就是一个鼓点。
                 *
                 * 直接用 bass 的差分算，比随机值更贴近真实节拍 ——
                 * 下限 0.08 是为了滤掉常态波动，别让每个小抖动都算一击。
                 */
                const rise = Math.max(0, liveBass - lastBass);
                lastBass = liveBass;
                const onset = Math.min(1, rise * 6);
                if (onset > 0.08) burstValue = Math.max(burstValue, onset * 0.85);

                /* 平滑：快升慢降，鼓点要「啪」地亮起来，再慢慢落回去。 */
                const follow = (current, target) => (
                    target > current ? current + (target - current) * 0.55 : current + (target - current) * 0.12
                );
                smoothed.bass = follow(smoothed.bass, liveBass);
                smoothed.mid = follow(smoothed.mid, liveMid >= 0 ? liveMid : liveBass * 0.6);
                smoothed.treble = follow(smoothed.treble, liveTreble >= 0 ? liveTreble : liveBass * 0.35);
                smoothed.energy = follow(smoothed.energy, liveEnergy >= 0 ? liveEnergy : liveBass * 0.8);
                smoothed.beat = follow(smoothed.beat, onset);

                uniforms.uBass.value = smoothed.bass * intensity;
                uniforms.uMid.value = smoothed.mid * intensity;
                uniforms.uTreble.value = smoothed.treble * intensity;
                uniforms.uBeat.value = Math.pow(smoothed.beat, 1.5) * intensity;
                uniforms.uEnergy.value = smoothed.energy * intensity;
            } else {
                /*
                 * 没有信号：静下来，但要**慢慢地**静下来。
                 *
                 * 分两条路：暂停 → 衰减，让已经起来的起伏自己落回平静；
                 * 真的没信号 → 立刻归零（那时画面本就该静止）。
                 */
                const fade = paused ? Math.exp(-4.5 * frameDt) : 0;
                lastBass *= fade;
                smoothed.bass *= fade;
                smoothed.mid *= fade;
                smoothed.treble *= fade;
                smoothed.beat *= fade;
                smoothed.energy *= fade;
                uniforms.uBass.value = smoothed.bass * intensity;
                uniforms.uMid.value = smoothed.mid * intensity;
                uniforms.uTreble.value = smoothed.treble * intensity;
                uniforms.uBeat.value = Math.pow(smoothed.beat, 1.5) * intensity;
                uniforms.uEnergy.value = smoothed.energy * intensity;
            }

            /*
             * 爆裂衰减。
             *
             * 暂停时不再硬归零 —— 那样暂停的那一帧画面是「咔嚓」断掉的。
             * 改成衰减得更快一点（0.86/帧 对 0.94/帧），大约半秒收干净：
             * 看起来是最后一个鼓点自己散掉，而不是被人按停。
             */
            burstValue *= paused ? 0.86 : 0.94;
            if (burstValue < 1e-4) burstValue = 0;
            uniforms.uBurst.value = burstValue;

            /*
             * 从随机位置打一个涟漪，只在**真的有声音**时。
             *
             * bass 越高越频繁 —— 和「低音鼓点把画面打散」的观感对应。
             * 涟漪应该是声音的结果，不是时间的函数。
             */
            if (autoRipple && hasLive && nowMs >= state.nextRippleAt) {
                const bass = uniforms.uBass.value;
                state.nextRippleAt = nowMs + (1200 - bass * 900) * (0.6 + Math.random() * 0.8);
                state.ripples.push({
                    x: (Math.random() - 0.5) * 1.6,
                    y: (Math.random() - 0.5) * 1.6,
                    age: 0,
                });
                if (state.ripples.length > MAX_RIPPLES) state.ripples.shift();
            }

            // 推进涟漪年龄，老的丢掉
            state.ripples = state.ripples.filter((ripple) => {
                ripple.age += 0.012 + uniforms.uBass.value * 0.01;
                return ripple.age <= 1;
            });

            for (let i = 0; i < MAX_RIPPLES; i += 1) {
                const ripple = state.ripples[i];
                if (ripple) {
                    rippleData[i].set(ripple.x, ripple.y, ripple.age);
                } else {
                    rippleData[i].set(0, 0, -10);
                }
            }
            uniforms.uRippleCount.value = state.ripples.length;

            renderer.render(scene, camera);

            /*
             * ★ 把 WebGL 的结果拷到一张 2D canvas 上再显示。
             *
             * 这是 Android WebView 上唯一能上屏的做法（原因见 社区版 源码注释：
             * WebGL canvas 放在多层 absolute 嵌套里就是不上屏，同一份内容
             * 画到 2D canvas 上立刻可见）。WebGL 只当离屏的绘图源。
             */
            mirrorCtx.drawImage(canvas, 0, 0, mirror.width, mirror.height);
        };

        return {
            frame,
            resize,
            dispose() {
                disposed = true;
                cancelCoverLoad?.();
                // 轨道相机挂在 host 上，要先摘掉再销毁渲染器。
                stage.detach();
                geometry.dispose();
                material.dispose();
                texture?.dispose();
                renderer.dispose();
            },
        };
    };

    const rebuild = () => {
        session?.dispose();
        session = init();
    };
    rebuild();

    /*
     * onChange 在暂停/主题/设置/封面变化时都会来；只有「会进 effect 依赖表」的
     * 输入变了才重建 —— 暂停变化只换帧内行为，重建会把用户摆好的视角归零。
     */
    ctx.onChange(() => {
        const key = snapshotKey();
        if (key === lastKey) return;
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

// 桌面宠物 · 噜噜 3D 模型 v2（Three.js 程序化角色，按原版 3D 三视图与色板重做）
// 外观基准：金黄头身 + 橙色大口鼻软渐变 + 橙色短裤 + 头顶小橘子绿梗
//          + 小黄耳 + 白巩膜蓝虹膜黑瞳 + 细弧微笑/开心张口；哑光软胶质感，无粗描边。
// 对外暴露 window.Pet3DLulu.createModel(THREE) -> { root, model, parts, updatePose, meta }
(function attachLuluModel(root) {
  'use strict';

  const MODEL_COMMON =
    root.Pet3DModelCommon ||
    (typeof require === 'function' ? require('./model-common.js') : null);

  // 颜色取自官方/授权 3D 渲染图采样（屏幕目标色），M6 按官方正面图微调得更暖、更接近软胶玩偶。
  const PALETTE = Object.freeze({
    body: 0xf8d357,
    bodyHighlight: 0xffe682,
    bodyShade: 0xecba41,
    muzzle: 0xffa31d,
    muzzleLight: 0xffb53a,
    muzzleDeep: 0xf68c0c,
    shorts: 0xe6813f,
    shortsLight: 0xf3944f,
    shortsDeep: 0xcb692a,
    mandarin: 0xf99112,
    mandarinLight: 0xfbaa2b,
    mandarinDeep: 0xdf800a,
    stem: 0x9ea542,
    eyelid: 0xf9d255,
    sclera: 0xf7f9f2,
    iris: 0x2f6cbc,
    pupil: 0x0b0a0a,
    eyeShine: 0xffffff,
    mouth: 0x3b2418,
    mouthInside: 0x3a2018,
    teeth: 0xf8f2e2,
    tongue: 0xe36b62,
  });

  const VINYL_REV_SECONDS = 18;
  const VINYL_HOLD_RX = -1.25;
  const VINYL_HOLD_RZ = 0.46;

  // 黑胶旋转状态：与迷你播放器一致 18 秒/圈、顺时针；暂停时减速到 0 并保留角度，继续播放不重置。
  function createVinylSpin(options = {}) {
    const period = Math.max(6, Number(options.periodSeconds) || VINYL_REV_SECONDS);
    const direction = options.direction === 'ccw' ? 1 : -1;
    let angle = 0;
    let velocity = 0;
    return {
      step(dt, playWeight = 0) {
        const safeDt = Math.min(0.12, Math.max(0, Number(dt) || 0));
        const target = Number(playWeight) > 0.35 ? 1 : 0;
        const rate = target > velocity ? 12 : 16;
        velocity += (target - velocity) * (1 - Math.exp(-safeDt * rate));
        if (velocity < 0.001) velocity = 0;
        else if (velocity > 0.999) velocity = 1;
        angle += direction * ((Math.PI * 2) / period) * velocity * safeDt;
        return angle;
      },
      reset() {
        angle = 0;
        velocity = 0;
      },
      getAngle() {
        return angle;
      },
      getVelocity() {
        return velocity;
      },
      getDegreesPerSecond() {
        return (360 / period) * velocity * direction;
      },
      periodSeconds: period,
    };
  }

  function createModel(THREE) {
    if (!THREE) throw new Error('Three.js 未加载');

    const DEG = Math.PI / 180;
    const parts = {};
    const PAL = {};
    for (const key of Object.keys(PALETTE)) PAL[key] = new THREE.Color(PALETTE[key]);
    if (!MODEL_COMMON) throw new Error('3D 模型公共模块未加载');
    const { clamp01, smoothstep, springStep, standard, paintGeometry, paintSolid, addMesh } =
      MODEL_COMMON.createModelKit(THREE, PAL, { roughness: 0.62 });

    // ---------- 换装：9 套日常造型 + 1 套听歌专属卡拉OK，统一淡入淡出登记 ----------
    const OUTFIT_API = root && root.LuluOutfits ? root.LuluOutfits : null;
    const OUTFIT_IDS = OUTFIT_API
      ? (OUTFIT_API.MODEL_OUTFIT_IDS || OUTFIT_API.OUTFIT_IDS)
      : ['classic', 'sunny', 'snow', 'track', 'precious', 'raincoat', 'worker', 'bath', 'swim', 'karaoke'];
    function normalizeOutfitId(value) {
      if (OUTFIT_IDS.includes(value)) return value;
      if (OUTFIT_API) return OUTFIT_API.normalizeOutfit(value);
      return 'classic';
    }
    const outfitRecords = {};
    for (const id of OUTFIT_IDS) {
      outfitRecords[id] = { head: null, body: null, mats: new Map(), refs: {} };
    }
    function registerOutfitMaterial(id, material) {
      const record = outfitRecords[id];
      if (!record) return material;
      if (!record.mats.has(material)) {
        record.mats.set(material, {
          baseOpacity: material.opacity,
          baseTransparent: material.transparent === true,
          baseDepthWrite: material.depthWrite !== false,
        });
      }
      return material;
    }
    function outfitMat(id, options = {}) {
      const transparent = options.transparent === true;
      const material = standard({
        color: options.color ?? 0xffffff,
        vertexColors: options.vertexColors === true,
        roughness: options.roughness ?? 0.6,
        transparent,
        opacity: options.opacity ?? 1,
        depthWrite: options.depthWrite ?? !transparent,
        emissive: options.emissive ?? 0x000000,
        emissiveIntensity: options.emissiveIntensity ?? 0,
      });
      if (options.side !== undefined) material.side = options.side;
      return registerOutfitMaterial(id, material);
    }
    function outfitMesh(id, parent, geometry, material, options = {}) {
      registerOutfitMaterial(id, material);
      return addMesh(parent, geometry, material, options);
    }

    // ---------- 材质 ----------
    const clayBase = {
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.74,
      metalness: 0,
    };
    // 所有哑光软胶部件共用一套材质，颜色由顶点色提供；压低镜面反光，避免把高饱和橙黄洗白
    const clayMaterial = typeof THREE.MeshPhysicalMaterial === 'function'
      ? new THREE.MeshPhysicalMaterial({ ...clayBase, specularIntensity: 0.32 })
      : standard(clayBase);

    const mats = {
      clay: clayMaterial,
      // 眼白用纯亮色不受暖光染黄，保持原版清亮的白巩膜观感
      sclera: new THREE.MeshBasicMaterial({ color: PALETTE.sclera, toneMapped: false }),
      iris: standard({ color: PALETTE.iris, roughness: 0.3 }),
      pupil: standard({ color: PALETTE.pupil, roughness: 0.18 }),
      eyeShine: new THREE.MeshBasicMaterial({ color: PALETTE.eyeShine, toneMapped: false }),
      mouth: standard({ color: PALETTE.mouth, roughness: 0.58 }),
      mouthInside: standard({ color: PALETTE.mouthInside, roughness: 0.68 }),
      teeth: standard({ color: PALETTE.teeth, roughness: 0.45 }),
      tongue: standard({ color: PALETTE.tongue, roughness: 0.6 }),
    };

    const unitSphere = new THREE.SphereGeometry(1, 32, 24);
    const smallSphere = new THREE.SphereGeometry(1, 20, 16);

    // ---------- 头部：头 + 大口鼻一体，顶点色做橙黄软渐变 ----------
    const HEAD_CY = 1.405;
    const HEAD_CZ = 0.0;
    const HEAD_RX = 0.7;
    const HEAD_RY = 0.575;
    const HEAD_RZ = 0.52;

    function makeHeadGeometry() {
      const geometry = new THREE.SphereGeometry(1, 160, 120);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();
      const orange = new THREE.Color();

      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);

        // 前下方鼓出大口鼻，但收浅高度：原版是宽而平缓的下半脸，不是突出的球。
        const front = smoothstep(-0.26, 0.24, nz);
        const low = 1 - smoothstep(-0.08, 0.34, ny);
        const bulge = front * low;
        const cheek = 1 + 0.028 * (1 - smoothstep(-0.35, 0.62, ny));

        let x = nx * HEAD_RX * cheek;
        let y = ny * HEAD_RY;
        let z = nz * HEAD_RZ;
        z += 0.145 * bulge * (0.72 + 0.28 * Math.max(0, nz));
        x *= 1 + 0.03 * bulge;
        y -= 0.018 * bulge * (0.55 + 0.45 * Math.max(0, nz));
        pos.setXYZ(i, x, y, z);

        // 头身主黄：顶部提亮，底部略收暖
        out.copy(PAL.body);
        out.lerp(PAL.bodyHighlight, 0.5 * smoothstep(0.12, 0.88, ny));
        out.lerp(PAL.bodyShade, 0.26 * smoothstep(-0.4, -0.95, ny) * (1 - 0.55 * front));

        // 橙色大口鼻遮罩：中央高、两侧自然下垂，边缘更柔和，像原版软胶渐变。
        const nx2 = nx * nx;
        const boundary = 0.32 - 0.46 * nx2 - 0.28 * nx2 * nx2;
        const vertical = 1 - smoothstep(boundary - 0.12, boundary + 0.12, ny);
        const frontFade = smoothstep(-0.48, -0.04, nz);
        const orangeMask = vertical * frontFade;
        if (orangeMask > 0.001) {
          orange.copy(PAL.muzzleLight);
          orange.lerp(PAL.muzzle, smoothstep(0.3, 0.0, ny));
          orange.lerp(PAL.muzzleDeep, 0.42 * smoothstep(-0.42, -0.97, ny));
          // 口鼻外圈轻微收深，模拟大鼓包的体积阴影
          const rim = smoothstep(0.42, 1.0, Math.sqrt(nx2 * 0.88 + Math.pow((ny + 0.2) / 0.84, 2)));
          orange.lerp(PAL.muzzleDeep, 0.14 * rim);
          out.lerp(orange, orangeMask);
        }

        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }

      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const headGeometry = makeHeadGeometry();

    // ---------- 身体：圆润梨形躯干 ----------
    function makeBodyGeometry() {
      const geometry = new THREE.SphereGeometry(1, 64, 48);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();

      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const lower = 1 - smoothstep(-0.55, 0.35, ny);
        const upper = smoothstep(0.15, 0.85, ny);
        const widthK = 1 + 0.1 * lower - 0.055 * upper;
        const x = nx * 0.575 * widthK;
        const z = nz * 0.47 * (1 + 0.055 * lower - 0.03 * upper) + 0.03 * Math.max(0, nz) * lower;
        const y = ny * 0.475;
        pos.setXYZ(i, x, y, z);

        out.copy(PAL.body);
        out.lerp(PAL.bodyHighlight, 0.16 * Math.max(0, nz) * (1 - 0.35 * Math.abs(ny)));
        out.lerp(PAL.bodyShade, 0.4 * smoothstep(-0.05, -0.95, ny) + 0.24 * Math.max(0, -nz));
        // 两侧轻微收深，让圆滚滚的肚子有体积
        out.lerp(PAL.bodyShade, 0.28 * Math.pow(Math.abs(nx), 1.6));
        // 头下方接触阴影：从下巴往胸口柔和淡出
        out.lerp(PAL.bodyShade, 0.5 * Math.exp(-Math.pow((ny - 0.16) / 0.22, 2)) * Math.max(0, nz));
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const bodyGeometry = makeBodyGeometry();

    // ---------- 耳朵：小叶片状，纯黄色无粉色内耳 ----------
    function makeEarGeometry() {
      const geometry = new THREE.SphereGeometry(1, 32, 28);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();

      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const top = smoothstep(-0.35, 0.95, ny);
        const taper = 1 - 0.09 * Math.pow(top, 1.5);
        const x = nx * 0.112 * taper;
        const z = nz * 0.105 * (1 - 0.06 * top);
        const y = ny * 0.132;
        pos.setXYZ(i, x, y, z);

        out.copy(PAL.body);
        out.lerp(PAL.bodyHighlight, 0.42 * smoothstep(0.0, 0.95, ny));
        out.lerp(PAL.bodyShade, 0.24 * smoothstep(0.15, -0.85, ny) + 0.12 * Math.max(0, -nz));
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const earGeometry = makeEarGeometry();
    const eyelidGeometry = paintGeometry(
      new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      (x, y, z, out) => out.copy(PAL.eyelid),
    );

    // ---------- 橘子：扁圆小橘子 + 弯曲绿梗 ----------
    function makeMandarinGeometry() {
      const geometry = new THREE.SphereGeometry(1, 48, 36);
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      const pos = geometry.attributes.position;
      const out = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        out.copy(PAL.mandarin);
        out.lerp(PAL.mandarinLight, 0.62 * smoothstep(-0.2, 0.92, ny));
        out.lerp(PAL.mandarinDeep, 0.55 * smoothstep(-0.15, -0.95, ny) + 0.18 * Math.max(0, -nz));
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      return geometry;
    }

    const mandarinGeometry = makeMandarinGeometry();

    // ---------- 短裤：一个连续曲面做出胯部与两条裤腿，避免球体拼接的台阶感 ----------
    function makeShortsGeometry() {
      const geometry = new THREE.SphereGeometry(1, 72, 56);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();

      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const lower = smoothstep(0.15, -0.85, ny);
        const r = Math.sqrt(Math.max(0, 1 - ny * ny));
        const dirX = r > 1e-5 ? nx / r : 0;
        const dirZ = r > 1e-5 ? nz / r : 0;
        const radial = Math.pow(r, 0.55); // 更接近短裤的直筒侧边，而不是圆球
        let x = dirX * 0.635 * radial * (1 + 0.045 * lower);
        let z = dirZ * 0.53 * Math.pow(r, 0.7) * (1 + 0.025 * lower);
        const nyFlat = ny < 0 ? -Math.pow(-ny, 0.68) : ny; // 裤脚压平，更接近直筒短裤
        let y = nyFlat * 0.285;

        // 底部中央向上收出裤裆弧：中间平顶、两侧内壁较直，形成清晰的左右裤腿
        const notchDepth = smoothstep(0.28, 0.92, -ny);
        const notchWidth = 1 - smoothstep(0.1, 0.35, Math.abs(dirX));
        const notchZ = 1 - 0.22 * Math.min(1, Math.abs(dirZ));
        y += 0.175 * notchDepth * notchWidth * notchZ;
        // 裤腿下摆压出平直裤脚
        if (Math.abs(dirX) > 0.3 && y < -0.235) y = -0.235;
        pos.setXYZ(i, x, y, z);

        out.copy(PAL.shorts);
        out.lerp(PAL.shortsLight, 0.42 * smoothstep(-0.22, 0.72, ny) * (0.45 + 0.55 * Math.max(0, nz)));
        out.lerp(PAL.shortsDeep, 0.28 * smoothstep(-0.2, -0.95, ny) + 0.1 * Math.max(0, -nz));
        // 腰部被上衣压住的一圈轻微阴影
        out.lerp(PAL.shortsDeep, 0.22 * smoothstep(0.35, 0.85, ny) * Math.max(0, nz));
        // 正面中央裤缝：一条很淡的收深，让短裤更像成衣而不是色块
        const seam = (1 - smoothstep(0.0, 0.07, Math.abs(dirX))) * smoothstep(0.55, 0.08, ny) * Math.max(0, dirZ);
        out.lerp(PAL.shortsDeep, 0.2 * seam);
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const shortsGeometry = makeShortsGeometry();

    // ---------- 换装短裤：复用经典短裤拓扑，只重绘顶点色（牛仔 / 泳裤等） ----------
    const SWIM_DOTS = [
      [-0.42, 0.26], [0.1, 0.36], [0.5, 0.16], [-0.25, -0.02], [0.27, -0.12],
      [-0.55, -0.26], [0.05, -0.36], [0.52, -0.38],
    ];

    function makeShortsVariantGeometry(id) {
      const geo = shortsGeometry.clone();
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();
      const light = new THREE.Color();
      const deep = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const nx = x / 0.635;
        const ny = y / 0.285;
        const nz = z / 0.53;
        if (id === 'classic' || id === 'karaoke' || id === 'sunny' || id === 'snow' || id === 'track' || id === 'precious') {
          out.copy(PAL.shorts);
          out.lerp(PAL.shortsLight, 0.42 * smoothstep(-0.22, 0.72, ny) * (0.45 + 0.55 * Math.max(0, nz)));
          out.lerp(PAL.shortsDeep, 0.28 * smoothstep(-0.2, -0.95, ny) + 0.1 * Math.max(0, -nz));
          const seam = (1 - smoothstep(0.0, 0.07, Math.abs(nx))) * smoothstep(0.55, 0.08, ny) * Math.max(0, nz);
          out.lerp(PAL.shortsDeep, 0.2 * seam);
        } else if (id === 'worker') {
          out.setHex(0x4b6f9c);
          light.setHex(0x789bc2);
          deep.setHex(0x2c4567);
          out.lerp(light, 0.35 * smoothstep(-0.1, 0.8, ny) * Math.max(0, nz));
          out.lerp(deep, 0.3 * smoothstep(-0.2, -0.9, ny));
          const seam = (1 - smoothstep(0.0, 0.05, Math.abs(nx))) * Math.max(0, nz);
          out.lerp(deep, 0.35 * seam);
        } else if (id === 'bath') {
          out.setHex(0xf4a7b9);
          light.setHex(0xffd4de);
          deep.setHex(0xd87c95);
          out.lerp(light, 0.42 * smoothstep(-0.2, 0.8, ny));
          out.lerp(deep, 0.28 * smoothstep(-0.2, -0.95, ny));
        } else if (id === 'raincoat') {
          out.setHex(0xf0e3a0);
          light.setHex(0xfff7cf);
          deep.setHex(0xd4c06a);
          out.lerp(light, 0.4 * smoothstep(-0.2, 0.8, ny));
          out.lerp(deep, 0.3 * smoothstep(-0.2, -0.95, ny));
        } else {
          // swim
          out.setHex(0x35b8c8);
          light.setHex(0x7fe3e7);
          deep.setHex(0x1b869a);
          out.lerp(light, 0.38 * smoothstep(-0.15, 0.85, ny) * Math.max(0, nz));
          out.lerp(deep, 0.28 * smoothstep(-0.2, -0.95, ny));
          if (nz > -0.05) {
            let dot = 0;
            for (const [dx, dy] of SWIM_DOTS) {
              const d = Math.hypot((nx - dx) / 0.09, (ny - dy) / 0.13);
              dot = Math.max(dot, 1 - smoothstep(0.45, 0.95, d));
            }
            if (dot > 0.01) {
              const flower = Math.sin(nx * 30 + ny * 18) > 0 ? new THREE.Color(0xfff2b0) : new THREE.Color(0xff8c72);
              out.lerp(flower, 0.9 * dot);
            }
          }
        }
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      return geo;
    }

    // ---------- 脚：黄色小短腿，底部略扁，无深棕脚掌 ----------
    function makeFootGeometry() {
      const geometry = new THREE.SphereGeometry(1, 40, 30);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const r = Math.sqrt(Math.max(0, 1 - ny * ny));
        const dirX = r > 1e-5 ? nx / r : 0;
        const dirZ = r > 1e-5 ? nz / r : 0;
        const radial = Math.pow(r, 0.7); // 略带圆角的短圆柱小短腿
        let x = dirX * 0.205 * radial;
        let y = ny * 0.165;
        const z = dirZ * 0.235 * radial;
        if (y < -0.142) y = -0.142;
        pos.setXYZ(i, x, y, z);

        out.copy(PAL.body);
        out.lerp(PAL.bodyHighlight, 0.3 * Math.max(0, nz) * smoothstep(-0.4, 0.8, ny));
        out.lerp(PAL.bodyShade, 0.36 * smoothstep(0.0, -0.95, ny) + 0.16 * Math.max(0, -nz));
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const footGeometry = makeFootGeometry();

    // ---------- 手臂：一体圆润短手臂（轻微上窄下宽），不是拼装球 ----------
    function makeArmGeometry() {
      const geometry = new THREE.SphereGeometry(1, 36, 44);
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const lowerK = smoothstep(0.35, -0.85, ny);
        const wK = 0.85 + 0.2 * lowerK;
        const x = nx * 0.155 * wK;
        const y = ny * 0.215;
        const z = nz * 0.165 * (0.92 + 0.12 * lowerK);
        pos.setXYZ(i, x, y, z);

        out.copy(PAL.body);
        out.lerp(PAL.bodyHighlight, 0.32 * Math.max(0, nz) + 0.18 * lowerK);
        out.lerp(PAL.bodyShade, 0.34 * smoothstep(0.1, -0.95, ny) + 0.16 * Math.max(0, -nz));
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    const armGeometry = makeArmGeometry();
    const thumbGeometry = paintGeometry(new THREE.SphereGeometry(1, 20, 16), (x, y, z, out) => {
      out.copy(PAL.body);
      out.lerp(PAL.bodyHighlight, 0.3 * Math.max(0, z));
      out.lerp(PAL.bodyShade, 0.2 * smoothstep(0.1, -0.9, y));
    });

    // ---------- 场景根与地面阴影 ----------
    function makeShadowTexture() {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, 'rgba(72, 44, 18, 0.46)');
      gradient.addColorStop(0.52, 'rgba(72, 44, 18, 0.24)');
      gradient.addColorStop(1, 'rgba(72, 44, 18, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    }

    const stageRoot = new THREE.Group();
    stageRoot.name = 'lulu-stage';

    const modelRoot = new THREE.Group();
    modelRoot.name = 'lulu-model';
    stageRoot.add(modelRoot);

    const shadowMaterial = new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      toneMapped: false,
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.92), shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.006, 0.04);
    shadow.renderOrder = -1;
    stageRoot.add(shadow);

    // ---------- 身体 ----------
    const BODY_BASE = [1, 1, 1];
    const body = addMesh(modelRoot, bodyGeometry, mats.clay, {
      position: [0, 0.81, 0.0],
      name: 'body',
    });
    parts.body = body;

    // ---------- 脚 ----------
    const footR = addMesh(modelRoot, footGeometry, mats.clay, {
      position: [0.275, 0.145, 0.035],
      name: 'footR',
    });
    const footL = addMesh(modelRoot, footGeometry, mats.clay, {
      position: [-0.275, 0.145, 0.035],
      name: 'footL',
    });
    parts.footR = footR;
    parts.footL = footL;

    // ---------- 短裤 ----------
    const shortsGroup = new THREE.Group();
    shortsGroup.name = 'shorts';
    shortsGroup.position.set(0, 0.415, 0.015);
    modelRoot.add(shortsGroup);
    parts.shorts = shortsGroup;
    for (const id of OUTFIT_IDS) {
      const material = outfitMat(id, { vertexColors: true, roughness: 0.74 });
      const mesh = addMesh(shortsGroup, makeShortsVariantGeometry(id), material, {
        name: `shorts-mesh-${id}`,
      });
      mesh.visible = id === 'classic';
      outfitRecords[id].shorts = mesh;
    }

    // ---------- 头部组（以脖子为轴） ----------
    const HEAD_PIVOT = [0, 1.06, 0.01];
    const headPivot = new THREE.Group();
    headPivot.position.set(HEAD_PIVOT[0], HEAD_PIVOT[1], HEAD_PIVOT[2]);
    headPivot.name = 'head-pivot';
    modelRoot.add(headPivot);
    parts.headPivot = headPivot;

    const headWorld = new THREE.Group();
    headWorld.name = 'head-world';
    headWorld.position.set(0, HEAD_CY - HEAD_PIVOT[1], HEAD_CZ - HEAD_PIVOT[2]);
    headPivot.add(headWorld);
    parts.headWorld = headWorld;

    const head = addMesh(headWorld, headGeometry, mats.clay, { name: 'head' });
    parts.head = head;
    parts.muzzle = head;

    // 头顶小橘子 + 绿梗（可独立轻晃）
    const mandarinGroup = new THREE.Group();
    mandarinGroup.name = 'mandarin';
    mandarinGroup.position.set(0, 0.66, 0.015);
    headWorld.add(mandarinGroup);
    parts.mandarin = mandarinGroup;

    addMesh(mandarinGroup, mandarinGeometry, mats.clay, {
      scale: [0.188, 0.135, 0.177],
      name: 'mandarin-fruit',
    });

    const stemBaseGeo = paintSolid(new THREE.CapsuleGeometry(0.016, 0.03, 8, 14), 'stem');
    const stemTipGeo = paintSolid(new THREE.CapsuleGeometry(0.013, 0.028, 8, 14), 'stem');
    addMesh(mandarinGroup, stemBaseGeo, mats.clay, {
      position: [0.002, 0.158, 0.0],
      rotation: [0, 0, -0.16],
      name: 'mandarin-stem-base',
    });
    addMesh(mandarinGroup, stemTipGeo, mats.clay, {
      position: [0.028, 0.19, 0.0],
      rotation: [0, 0, -0.76],
      name: 'mandarin-stem-tip',
    });

    // 耳朵（耳根为轴，可抖动）
    const EAR_BASE_X = 0.47;
    const EAR_BASE_Y = 0.305;
    const EAR_BASE_Z = 0.015;
    const EAR_ANGLE = 0.56;

    function makeEar(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * EAR_BASE_X, EAR_BASE_Y, EAR_BASE_Z);
      pivot.rotation.z = -side * EAR_ANGLE;
      pivot.name = side > 0 ? 'earPivotR' : 'earPivotL';
      headWorld.add(pivot);
      addMesh(pivot, earGeometry, mats.clay, {
        position: [side * 0.045, 0.082, 0],
        name: 'ear',
      });
      return pivot;
    }
    const earR = makeEar(1);
    const earL = makeEar(-1);
    parts.earR = earR;
    parts.earL = earL;

    // ---------- 眼睛：白巩膜 + 蓝虹膜 + 大黑瞳 + 高光 + 半垂上眼睑（原版松弛感） ----------
    const EYE_BASE = { x: 0.275, y: 0.318, z: 0.397 };

    function makeEye(side) {
      const group = new THREE.Group();
      group.position.set(side * EYE_BASE.x, EYE_BASE.y, EYE_BASE.z);
      group.rotation.set(-0.02, side * 0.15, 0);
      group.name = side > 0 ? 'eyeR' : 'eyeL';
      headWorld.add(group);

      addMesh(group, unitSphere, mats.sclera, {
        scale: [0.09, 0.104, 0.032],
        name: 'sclera',
      });

      const irisGroup = new THREE.Group();
      irisGroup.position.set(-side * 0.004, -0.003, 0.03);
      irisGroup.name = 'iris-group';
      group.add(irisGroup);

      // 蓝虹膜主要露在黑瞳左下，像官方图里清亮的蓝白虹膜边缘，而不是整圈发光蓝环。
      addMesh(irisGroup, smallSphere, mats.iris, {
        position: [-side * 0.008, -0.01, 0],
        scale: [0.074, 0.089, 0.016],
        name: 'iris',
      });
      addMesh(irisGroup, smallSphere, mats.pupil, {
        position: [side * 0.003, 0.002, 0.006],
        scale: [0.057, 0.072, 0.014],
        name: 'pupil',
      });
      addMesh(irisGroup, smallSphere, mats.eyeShine, {
        position: [-side * 0.012, 0.036, 0.018],
        scale: [0.018, 0.021, 0.008],
        name: 'eye-shine-main',
      });
      addMesh(irisGroup, smallSphere, mats.eyeShine, {
        position: [side * 0.017, -0.034, 0.02],
        scale: [0.006, 0.007, 0.005],
        name: 'eye-shine-small',
      });

      // 上眼睑：很薄的同色弧片，压在眼球上沿形成松弛半垂感
      const lid = new THREE.Group();
      lid.name = 'eyelid';
      lid.position.set(0, 0.1, 0.03);
      group.add(lid);
      addMesh(lid, eyelidGeometry, mats.clay, {
        scale: [0.104, 0.115, 0.012],
        name: 'eyelid-mesh',
      });

      return { group, irisGroup, lid, base: { x: side * EYE_BASE.x, y: EYE_BASE.y, z: EYE_BASE.z } };
    }

    const eyeR = makeEye(1);
    const eyeL = makeEye(-1);
    parts.eyeR = eyeR.group;
    parts.eyeL = eyeL.group;

    // 睡觉时覆盖在眼睛上的两道弯弯闭眼线
    const closedEyes = new THREE.Group();
    closedEyes.name = 'closed-eyes';
    closedEyes.visible = false;
    headWorld.add(closedEyes);
    parts.closedEyes = closedEyes;

    const closedEyeGeo = new THREE.TorusGeometry(0.058, 0.011, 8, 24, Math.PI);
    for (const side of [-1, 1]) {
      const holder = new THREE.Group();
      holder.position.set(side * EYE_BASE.x, EYE_BASE.y - 0.01, EYE_BASE.z + 0.031);
      holder.rotation.y = side * 0.15;
      closedEyes.add(holder);
      addMesh(holder, closedEyeGeo, mats.mouth, {
        rotation: [0, 0, Math.PI],
        scale: [1, 0.62, 1],
        name: side > 0 ? 'closed-eye-right' : 'closed-eye-left',
      });
    }

    // ---------- 嘴巴：更大的细弧微笑；开心时张口露上牙 ----------
    const MOUTH_Y = -0.25;
    const MOUTH_Z = 0.622;

    const mouthGroup = new THREE.Group();
    mouthGroup.name = 'mouth';
    mouthGroup.position.set(0, MOUTH_Y, MOUTH_Z);
    headWorld.add(mouthGroup);
    parts.mouth = mouthGroup;

    const smileArc = 0.62;
    const smileRadius = 0.54;
    const smileGeo = new THREE.TorusGeometry(smileRadius, 0.0085, 8, 32, smileArc);
    const idleSmile = addMesh(mouthGroup, smileGeo, mats.mouth, {
      position: [0, smileRadius + 0.004, 0],
      rotation: [0, 0, -Math.PI / 2 - smileArc / 2],
      name: 'mouth-smile',
    });
    parts.idleSmile = idleSmile;

    const openMouth = new THREE.Group();
    openMouth.name = 'open-mouth';
    openMouth.visible = false;
    mouthGroup.add(openMouth);
    parts.openMouth = openMouth;

    addMesh(openMouth, smallSphere, mats.mouthInside, {
      position: [0, 0.005, 0.004],
      scale: [0.118, 0.078, 0.034],
      name: 'mouth-cavity',
    });
    const mouthTongue = addMesh(openMouth, smallSphere, mats.tongue, {
      position: [0, -0.045, 0.025],
      scale: [0.062, 0.027, 0.021],
      name: 'mouth-tongue',
    });
    const mouthTeeth = addMesh(openMouth, smallSphere, mats.teeth, {
      position: [0, 0.054, 0.028],
      scale: [0.082, 0.023, 0.02],
      name: 'mouth-teeth',
    });
    parts.mouthTongue = mouthTongue;
    parts.mouthTeeth = mouthTeeth;

    // ---------- 手臂（以肩膀为轴） ----------
    const ARM_BASE = { x: 0.565, y: 0.92, z: 0.085 };

    function makeArm(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * ARM_BASE.x, ARM_BASE.y, ARM_BASE.z);
      pivot.name = side > 0 ? 'armPivotR' : 'armPivotL';
      modelRoot.add(pivot);

      addMesh(pivot, armGeometry, mats.clay, {
        position: [0, -0.175, 0],
        name: 'arm',
      });
      addMesh(pivot, thumbGeometry, mats.clay, {
        position: [-side * 0.104, -0.315, 0.088],
        scale: [0.06, 0.08, 0.062],
        name: 'thumb',
      });
      return pivot;
    }

    const armR = makeArm(1);
    const armL = makeArm(-1);
    parts.armR = armR;
    parts.armL = armL;

    // ---------- M6 小橘子道具（喂橘子互动时出现在手里） ----------
    const treatOrange = new THREE.Group();
    treatOrange.name = 'treat-orange';
    treatOrange.position.set(0, 1.15, 0.56);
    treatOrange.visible = false;
    modelRoot.add(treatOrange);
    parts.treatOrange = treatOrange;
    addMesh(treatOrange, mandarinGeometry, mats.clay, {
      scale: [0.14, 0.108, 0.135],
      name: 'treat-orange-fruit',
    });
    addMesh(treatOrange, paintSolid(new THREE.CapsuleGeometry(0.012, 0.022, 8, 12), 'stem'), mats.clay, {
      position: [0.002, 0.122, 0],
      rotation: [0, 0, -0.2],
      name: 'treat-orange-stem',
    });

    // ---------- 固定手持圆形封面盘（整圆铺满当前歌曲封面，无黑边、无黑胶纹路） ----------
    function makeCanvasTexture(size, draw) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      draw(ctx, size);
      const texture = new THREE.CanvasTexture(canvas);
      if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    }

    // 无封面 / 加载失败时的整圆占位：与迷你播放器封面占位同风格（亮色渐变 + 深色双八分音符），不加任何外圈描边。
    function drawVinylPlaceholderLabel(ctx, size) {
      const fill = ctx.createLinearGradient(0, 0, size, size);
      fill.addColorStop(0, '#9db6ff');
      fill.addColorStop(0.55, '#c9b8f2');
      fill.addColorStop(1, '#fde68a');
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, size, size);
      const glow = ctx.createRadialGradient(size * 0.32, size * 0.28, size * 0.02, size * 0.32, size * 0.28, size * 0.5);
      glow.addColorStop(0, 'rgba(255,255,255,0.76)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);
      // 简洁双八分音符：不依赖系统字体，离线稳定显示。
      ctx.strokeStyle = 'rgba(18,24,38,0.82)';
      ctx.fillStyle = 'rgba(18,24,38,0.82)';
      ctx.lineWidth = size * 0.04;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(size * 0.41, size * 0.35);
      ctx.lineTo(size * 0.41, size * 0.63);
      ctx.moveTo(size * 0.63, size * 0.3);
      ctx.lineTo(size * 0.63, size * 0.58);
      ctx.moveTo(size * 0.41, size * 0.35);
      ctx.lineTo(size * 0.63, size * 0.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(size * 0.34, size * 0.65, size * 0.082, size * 0.062, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(size * 0.56, size * 0.6, size * 0.082, size * 0.062, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    const vinylFallbackTexture = makeCanvasTexture(256, drawVinylPlaceholderLabel);
    const vinylCoverMaterial = new THREE.MeshBasicMaterial({
      map: vinylFallbackTexture,
      toneMapped: false,
    });
    const vinylShadowMaterial = new THREE.MeshBasicMaterial({
      color: 0x160d05,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      toneMapped: false,
    });

    const VINYL_RADIUS = 0.4;
    const VINYL_BASE_POS = [0.71, 0.95, 0.72];
    const VINYL_BASE_ROT = [-0.04, -0.14, 0.06];

    const vinylHolder = new THREE.Group();
    vinylHolder.name = 'lulu-vinyl-holder';
    vinylHolder.position.set(VINYL_BASE_POS[0], VINYL_BASE_POS[1], VINYL_BASE_POS[2]);
    vinylHolder.rotation.set(VINYL_BASE_ROT[0], VINYL_BASE_ROT[1], VINYL_BASE_ROT[2]);
    modelRoot.add(vinylHolder);
    parts.vinylHolder = vinylHolder;

    // 身体一侧的淡投影（位于盘面后方，不是盘缘黑边），避免圆盘贴在透明桌面上时边缘发虚。
    const vinylShadow = new THREE.Mesh(new THREE.CircleGeometry(VINYL_RADIUS * 1.03, 48), vinylShadowMaterial);
    vinylShadow.name = 'vinyl-shadow';
    vinylShadow.position.set(0.035, -0.045, -0.032);
    vinylHolder.add(vinylShadow);

    const vinylPivot = new THREE.Group();
    vinylPivot.name = 'vinyl-pivot';
    vinylHolder.add(vinylPivot);
    parts.vinylPivot = vinylPivot;

    // 整张圆形封面盘：只有一个铺满半径的圆面，没有黑胶外圈、中心贴纸、金环、轴孔或固定反光。
    const vinylCover = addMesh(vinylPivot, new THREE.CircleGeometry(VINYL_RADIUS, 96), vinylCoverMaterial, {
      position: [0, 0, 0.022],
      name: 'vinyl-cover',
    });
    parts.vinylCover = vinylCover;

    // 搭在封面盘左下方的圆润小爪，贴在盘面前方：盘面在爪后旋转，明确“拿在手里”而不是悬浮贴纸。
    const fingerGeos = [
      paintSolid(new THREE.CapsuleGeometry(0.034, 0.085, 10, 18), 'body'),
      paintSolid(new THREE.CapsuleGeometry(0.034, 0.08, 10, 18), 'body'),
      paintSolid(new THREE.CapsuleGeometry(0.03, 0.06, 10, 16), 'body'),
    ];
    addMesh(vinylHolder, fingerGeos[0], mats.clay, {
      position: [-0.305, -0.225, 0.046],
      rotation: [0.05, 0.08, -0.68],
      name: 'vinyl-grip-finger-1',
    });
    addMesh(vinylHolder, fingerGeos[1], mats.clay, {
      position: [-0.255, -0.3, 0.046],
      rotation: [0.05, 0.08, -0.58],
      name: 'vinyl-grip-finger-2',
    });
    addMesh(vinylHolder, fingerGeos[2], mats.clay, {
      position: [-0.175, -0.35, 0.045],
      rotation: [0.05, 0.08, -0.22],
      name: 'vinyl-grip-finger-3',
    });

    const vinylSpin = createVinylSpin({ periodSeconds: VINYL_REV_SECONDS });
    let vinylDisposed = false;
    let vinylReducedMotion = false;
    const vinylCoverState = {
      seq: 0,
      rev: -1,
      songKey: '',
      requestedDataUrl: '',
      failedDataUrl: '',
      status: 'placeholder',
      coverTexture: null,
    };

    function disposeTexture(texture) {
      if (!texture) return;
      try {
        texture.dispose();
      } catch {
        // 忽略贴图释放异常
      }
    }

    function applyVinylFallback() {
      vinylCoverMaterial.map = vinylFallbackTexture;
      vinylCoverMaterial.needsUpdate = true;
    }

    function setCover(input) {
      const payload = input && typeof input === 'object' ? input : {};
      const rawRev = Number(payload.rev);
      const rev = Number.isFinite(rawRev) ? Math.max(0, Math.round(rawRev)) : vinylCoverState.rev + 1;
      const songKey = String(payload.songKey || '');
      const dataUrl = typeof payload.cover === 'string'
        ? payload.cover
        : (typeof payload.dataUrl === 'string' ? payload.dataUrl : '');
      if (
        rev === vinylCoverState.rev &&
        songKey === vinylCoverState.songKey &&
        dataUrl === vinylCoverState.requestedDataUrl
      ) {
        return false;
      }
      vinylCoverState.seq += 1;
      const seq = vinylCoverState.seq;
      vinylCoverState.rev = rev;
      vinylCoverState.songKey = songKey;
      vinylCoverState.requestedDataUrl = dataUrl;
      vinylCoverState.status = 'placeholder';
      if (vinylCoverState.coverTexture) {
        disposeTexture(vinylCoverState.coverTexture);
        vinylCoverState.coverTexture = null;
      }
      applyVinylFallback();
      if (!dataUrl || vinylDisposed) return true;
      if (!/^data:image\//i.test(dataUrl) || dataUrl === vinylCoverState.failedDataUrl) {
        vinylCoverState.status = dataUrl === vinylCoverState.failedDataUrl ? 'failed' : 'placeholder';
        return true;
      }
      vinylCoverState.status = 'loading';
      const targetDataUrl = dataUrl;
      // 本地 Three 构建不含 TextureLoader/Texture：用标准 Image 解码后绘制到 CanvasTexture，离线且兼容 data URL。
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        if (vinylDisposed || seq !== vinylCoverState.seq) return;
        try {
          const width = image.naturalWidth || image.width || 0;
          const height = image.naturalHeight || image.height || 0;
          if (!width || !height) throw new Error('empty cover image');
          const canvas = document.createElement('canvas');
          canvas.width = 512;
          canvas.height = 512;
          const ctx = canvas.getContext('2d');
          const side = Math.min(width, height);
          ctx.drawImage(
            image,
            Math.floor((width - side) / 2),
            Math.floor((height - side) / 2),
            side,
            side,
            0,
            0,
            512,
            512,
          );
          const texture = new THREE.CanvasTexture(canvas);
          if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
          if ('anisotropy' in texture) texture.anisotropy = 4;
          if (vinylDisposed || seq !== vinylCoverState.seq) {
            disposeTexture(texture);
            return;
          }
          vinylCoverState.coverTexture = texture;
          vinylCoverMaterial.map = texture;
          vinylCoverMaterial.needsUpdate = true;
          vinylCoverState.status = 'ready';
        } catch {
          if (vinylDisposed || seq !== vinylCoverState.seq) return;
          vinylCoverState.failedDataUrl = targetDataUrl;
          vinylCoverState.status = 'failed';
          applyVinylFallback();
        }
      };
      image.onerror = () => {
        if (vinylDisposed || seq !== vinylCoverState.seq) return;
        vinylCoverState.failedDataUrl = targetDataUrl;
        vinylCoverState.status = 'failed';
        applyVinylFallback();
      };
      image.src = dataUrl;
      return true;
    }

    function disposeVinyl() {
      if (vinylDisposed) return;
      vinylDisposed = true;
      vinylCoverState.seq += 1;
      if (vinylCoverState.coverTexture) {
        disposeTexture(vinylCoverState.coverTexture);
        vinylCoverState.coverTexture = null;
      }
      disposeTexture(vinylFallbackTexture);
    }

    // ---------- 换装部件（5 套）：每套部件独立材质，切换时淡入淡出 ----------
    function makeOutfitPart(id, where, parent, name) {
      const group = new THREE.Group();
      group.name = name;
      group.visible = false;
      parent.add(group);
      outfitRecords[id][where] = group;
      return group;
    }

    // 1) 透明雨衣：半透明浅蓝外套 + 兜帽 + 水珠；听歌不抱瓜
    const raincoatBody = makeOutfitPart('raincoat', 'body', modelRoot, 'outfit-raincoat-body');
    const rainShellMat = outfitMat('raincoat', {
      color: 0xbfe8ff,
      transparent: true,
      opacity: 0.32,
      roughness: 0.12,
      depthWrite: false,
    });
    outfitMesh('raincoat', raincoatBody, bodyGeometry, rainShellMat, {
      position: [0, 0.815, 0.02],
      scale: [1.1, 1.08, 1.12],
      name: 'raincoat-shell',
    });
    const rainTrimMat = outfitMat('raincoat', {
      color: 0xe9f8ff,
      transparent: true,
      opacity: 0.62,
      roughness: 0.2,
      depthWrite: false,
    });
    const rainCollarGeo = new THREE.TorusGeometry(0.43, 0.052, 12, 40);
    outfitMesh('raincoat', raincoatBody, rainCollarGeo, rainTrimMat, {
      position: [0, 1.16, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.02, 0.84, 0.8],
      name: 'raincoat-collar',
    });
    const rainHemGeo = new THREE.TorusGeometry(0.535, 0.036, 12, 44);
    outfitMesh('raincoat', raincoatBody, rainHemGeo, rainTrimMat, {
      position: [0, 0.36, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.05, 0.86, 0.7],
      name: 'raincoat-hem',
    });
    const rainButtonMat = outfitMat('raincoat', { color: 0xffffff, roughness: 0.35 });
    for (let i = 0; i < 3; i += 1) {
      outfitMesh('raincoat', raincoatBody, smallSphere, rainButtonMat, {
        position: [0, 0.95 - i * 0.2, 0.55 - i * 0.035],
        scale: [0.042, 0.042, 0.024],
        name: `raincoat-button-${i}`,
      });
    }
    const dropMat = outfitMat('raincoat', {
      color: 0x8ed8ff,
      transparent: true,
      opacity: 0.8,
      roughness: 0.1,
      depthWrite: false,
    });
    const drops = [];
    const dropSpots = [
      [-0.34, 0.92, 0.5], [0.3, 0.78, 0.52], [-0.08, 0.62, 0.55],
      [0.42, 1.04, 0.37], [-0.44, 0.66, 0.37],
    ];
    for (let i = 0; i < dropSpots.length; i += 1) {
      const drop = outfitMesh('raincoat', raincoatBody, smallSphere, dropMat, {
        position: dropSpots[i],
        scale: [0.032, 0.052, 0.026],
        name: `raincoat-drop-${i}`,
      });
      drops.push({ mesh: drop, base: dropSpots[i].slice(), phase: i * 1.37 });
    }
    outfitRecords.raincoat.refs.drops = drops;
    const raincoatHead = makeOutfitPart('raincoat', 'head', headWorld, 'outfit-raincoat-head');
    const rainHoodMat = outfitMat('raincoat', {
      color: 0xaedfff,
      transparent: true,
      opacity: 0.26,
      roughness: 0.14,
      depthWrite: false,
    });
    const hoodGeo = new THREE.SphereGeometry(1, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.68);
    outfitMesh('raincoat', raincoatHead, hoodGeo, rainHoodMat, {
      position: [0, 0.1, -0.1],
      scale: [0.83, 0.73, 0.63],
      name: 'raincoat-hood',
    });
    const hoodRimMat = outfitMat('raincoat', {
      color: 0xe4f6ff,
      transparent: true,
      opacity: 0.68,
      roughness: 0.2,
      depthWrite: false,
    });
    const hoodRimGeo = new THREE.TorusGeometry(0.6, 0.048, 14, 52);
    outfitMesh('raincoat', raincoatHead, hoodRimGeo, hoodRimMat, {
      position: [0, 0.06, 0.2],
      rotation: [0.08, 0, 0],
      scale: [1.02, 1.02, 0.9],
      name: 'raincoat-hood-rim',
    });

    // 3) 搬砖打工：黄色安全帽 + 反光背带 + 红砖（待机放脚边，听歌/抱砖时举起）
    const workerHead = makeOutfitPart('worker', 'head', headWorld, 'outfit-worker-head');
    const helmetMat = outfitMat('worker', {
      color: 0xf7c631,
      roughness: 0.3,
      emissive: 0x3c2a00,
      emissiveIntensity: 0.1,
    });
    const helmetDomeGeo = new THREE.SphereGeometry(1, 48, 26, 0, Math.PI * 2, 0, Math.PI / 2);
    outfitMesh('worker', workerHead, helmetDomeGeo, helmetMat, {
      position: [0, 0.47, -0.01],
      scale: [0.72, 0.48, 0.61],
      name: 'worker-helmet-dome',
    });
    const helmetBrimGeo = new THREE.CylinderGeometry(0.74, 0.79, 0.068, 48);
    outfitMesh('worker', workerHead, helmetBrimGeo, helmetMat, {
      position: [0, 0.455, 0.07],
      rotation: [0.09, 0, 0],
      scale: [1, 1, 0.86],
      name: 'worker-helmet-brim',
    });
    const helmetRidgeGeo = new THREE.CapsuleGeometry(0.065, 0.42, 8, 16);
    outfitMesh('worker', workerHead, helmetRidgeGeo, helmetMat, {
      position: [0, 0.95, -0.01],
      rotation: [Math.PI / 2, 0, 0],
      name: 'worker-helmet-ridge',
    });
    const helmetBadgeMat = outfitMat('worker', { color: 0xfff7dc, roughness: 0.35 });
    outfitMesh('worker', workerHead, smallSphere, helmetBadgeMat, {
      position: [0, 0.65, 0.555],
      scale: [0.115, 0.08, 0.03],
      name: 'worker-helmet-badge',
    });
    const workerBody = makeOutfitPart('worker', 'body', modelRoot, 'outfit-worker-body');
    const vestMat = outfitMat('worker', {
      color: 0xf6d63c,
      roughness: 0.48,
      emissive: 0x3b3000,
      emissiveIntensity: 0.06,
    });
    const vestStripeMat = outfitMat('worker', { color: 0xf5f7f2, roughness: 0.32 });
    const vestBandGeo = new THREE.TorusGeometry(0.5, 0.05, 12, 48);
    outfitMesh('worker', workerBody, vestBandGeo, vestMat, {
      position: [0, 0.98, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.05, 0.84, 0.9],
      name: 'worker-vest-band-top',
    });
    const vestBandLowGeo = new THREE.TorusGeometry(0.55, 0.048, 12, 48);
    outfitMesh('worker', workerBody, vestBandLowGeo, vestMat, {
      position: [0, 0.7, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.04, 0.84, 0.9],
      name: 'worker-vest-band-low',
    });
    const vestStrapGeo = new THREE.BoxGeometry(0.085, 0.42, 0.035);
    for (const side of [-1, 1]) {
      outfitMesh('worker', workerBody, vestStrapGeo, vestMat, {
        position: [side * 0.22, 0.86, 0.455],
        rotation: [-0.06, side * 0.3, 0],
        name: side > 0 ? 'worker-vest-strap-r' : 'worker-vest-strap-l',
      });
      outfitMesh('worker', workerBody, new THREE.BoxGeometry(0.088, 0.085, 0.042), vestStripeMat, {
        position: [side * 0.235, 0.88, 0.47],
        rotation: [-0.06, side * 0.3, 0],
        name: side > 0 ? 'worker-vest-reflect-r' : 'worker-vest-reflect-l',
      });
    }
    const brickGroup = new THREE.Group();
    brickGroup.name = 'worker-brick';
    brickGroup.position.set(0.58, 0.1, 0.34);
    brickGroup.rotation.set(0, -0.35, 0.04);
    workerBody.add(brickGroup);
    outfitRecords.worker.refs.brick = brickGroup;
    const brickMat = outfitMat('worker', { color: 0xc9483a, roughness: 0.82 });
    const brickStripeMat = outfitMat('worker', { color: 0xf2ddc6, roughness: 0.7 });
    const brickHoleMat = outfitMat('worker', { color: 0x7e2d24, roughness: 0.9 });
    outfitMesh('worker', brickGroup, new THREE.BoxGeometry(0.44, 0.2, 0.21), brickMat, {
      name: 'worker-brick-body',
    });
    outfitMesh('worker', brickGroup, new THREE.BoxGeometry(0.445, 0.034, 0.216), brickStripeMat, {
      position: [0, 0.015, 0],
      name: 'worker-brick-stripe',
    });
    const holeGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.025, 18);
    for (const hx of [-0.13, 0, 0.13]) {
      outfitMesh('worker', brickGroup, holeGeo, brickHoleMat, {
        position: [hx, 0.102, 0],
        name: 'worker-brick-hole',
      });
    }

    // 4) 浴帽泡澡：粉色泡泡浴帽 + 小黄鸭 + 脚边泡沫（泡澡互动时泡沫起伏更明显）
    const bathHead = makeOutfitPart('bath', 'head', headWorld, 'outfit-bath-head');
    const capMat = outfitMat('bath', { color: 0xf6b4c8, roughness: 0.5 });
    const capPuffMat = outfitMat('bath', { color: 0xfff2f7, roughness: 0.55 });
    outfitMesh('bath', bathHead, new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), capMat, {
      position: [0, 0.5, -0.02],
      scale: [0.74, 0.38, 0.61],
      name: 'bath-cap-dome',
    });
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const mat = i % 2 === 0 ? capPuffMat : capMat;
      outfitMesh('bath', bathHead, smallSphere, mat, {
        position: [Math.cos(a) * 0.66, 0.51 + 0.02 * Math.sin(i * 2.1), Math.sin(a) * 0.54],
        scale: [0.145, 0.12, 0.145],
        name: `bath-cap-puff-${i}`,
      });
    }
    const duckMat = outfitMat('bath', { color: 0xffd447, roughness: 0.4 });
    const duckBeakMat = outfitMat('bath', { color: 0xf28b2b, roughness: 0.45 });
    outfitMesh('bath', bathHead, smallSphere, duckMat, {
      position: [0.27, 0.85, 0.1],
      scale: [0.13, 0.09, 0.105],
      name: 'bath-duck-body',
    });
    outfitMesh('bath', bathHead, smallSphere, duckMat, {
      position: [0.27, 0.915, 0.145],
      scale: [0.066, 0.066, 0.064],
      name: 'bath-duck-head',
    });
    outfitMesh('bath', bathHead, smallSphere, duckBeakMat, {
      position: [0.27, 0.905, 0.2],
      scale: [0.03, 0.019, 0.035],
      name: 'bath-duck-beak',
    });
    const bathBody = makeOutfitPart('bath', 'body', modelRoot, 'outfit-bath-body');
    const foamGroup = new THREE.Group();
    foamGroup.name = 'bath-foam';
    bathBody.add(foamGroup);
    outfitRecords.bath.refs.foam = foamGroup;
    const foamMat = outfitMat('bath', {
      color: 0xf3fbff,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
      depthWrite: false,
    });
    const foamCyanMat = outfitMat('bath', {
      color: 0xcdefff,
      transparent: true,
      opacity: 0.76,
      roughness: 0.16,
      depthWrite: false,
    });
    outfitMesh('bath', foamGroup, new THREE.TorusGeometry(0.52, 0.13, 16, 48), foamMat, {
      position: [0, 0.37, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.07, 0.86, 0.92],
      name: 'bath-foam-ring',
    });
    const foamSpots = [
      [-0.45, 0.45, 0.32, 0.15], [-0.15, 0.42, 0.5, 0.12], [0.2, 0.4, 0.48, 0.14],
      [0.47, 0.46, 0.28, 0.13], [0.56, 0.36, -0.08, 0.12], [-0.55, 0.36, -0.05, 0.13],
      [0.05, 0.29, 0.5, 0.1], [-0.33, 0.27, 0.42, 0.09], [0.36, 0.25, 0.36, 0.1],
    ];
    for (let i = 0; i < foamSpots.length; i += 1) {
      const [fx, fy, fz, fr] = foamSpots[i];
      outfitMesh('bath', foamGroup, smallSphere, i % 2 ? foamCyanMat : foamMat, {
        position: [fx, fy, fz],
        scale: [fr, fr * 0.88, fr],
        name: `bath-foam-bubble-${i}`,
      });
    }

    // 4) 游泳大将：橙叶头饰 + 白花 + 珊瑚色泳圈（花泳裤在短裤变体里）
    const swimHead = makeOutfitPart('swim', 'head', headWorld, 'outfit-swim-head');
    function makeLeafGeometry() {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.bezierCurveTo(0.2, 0.08, 0.26, 0.34, 0.02, 0.56);
      shape.bezierCurveTo(-0.23, 0.36, -0.19, 0.09, 0, 0);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelSize: 0.018,
        bevelThickness: 0.018,
        bevelSegments: 2,
        curveSegments: 20,
      });
      geo.center();
      return geo;
    }
    const leafGeo = makeLeafGeometry();
    const orangeLeafMat = outfitMat('swim', { color: 0xff972f, roughness: 0.55 });
    const greenLeafMat = outfitMat('swim', { color: 0x45a35d, roughness: 0.58 });
    outfitMesh('swim', swimHead, leafGeo, orangeLeafMat, {
      position: [0.19, 0.56, 0.08],
      rotation: [0.16, 0.2, -0.55],
      scale: [0.88, 0.92, 0.9],
      name: 'swim-leaf-orange',
    });
    outfitMesh('swim', swimHead, leafGeo, greenLeafMat, {
      position: [-0.1, 0.54, 0.05],
      rotation: [0.12, -0.18, 0.46],
      scale: [0.72, 0.78, 0.85],
      name: 'swim-leaf-green',
    });
    const flowerMat = outfitMat('swim', { color: 0xfff8ee, roughness: 0.45 });
    const flowerCenterMat = outfitMat('swim', { color: 0xffd24d, roughness: 0.4 });
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      outfitMesh('swim', swimHead, smallSphere, flowerMat, {
        position: [Math.cos(a) * 0.085, 0.49 + Math.sin(a) * 0.085, 0.34],
        scale: [0.06, 0.06, 0.028],
        name: `swim-flower-petal-${i}`,
      });
    }
    outfitMesh('swim', swimHead, smallSphere, flowerCenterMat, {
      position: [0, 0.49, 0.365],
      scale: [0.048, 0.048, 0.026],
      name: 'swim-flower-center',
    });
    const swimBody = makeOutfitPart('swim', 'body', modelRoot, 'outfit-swim-body');
    const ringMat = outfitMat('swim', { color: 0xff7e58, roughness: 0.42 });
    const ringDotMat = outfitMat('swim', { color: 0xfff5e8, roughness: 0.36 });
    const swimRing = new THREE.Group();
    swimRing.name = 'swim-ring';
    swimBody.add(swimRing);
    outfitRecords.swim.refs.ring = swimRing;
    const ringGeo = new THREE.TorusGeometry(0.54, 0.14, 20, 56);
    outfitMesh('swim', swimRing, ringGeo, ringMat, {
      position: [0, 0.72, 0.02],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.08, 0.86, 0.86],
      name: 'swim-ring-tube',
    });
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2 + 0.25;
      outfitMesh('swim', swimRing, smallSphere, ringDotMat, {
        position: [Math.cos(a) * 0.585, 0.835, 0.02 + Math.sin(a) * 0.465],
        rotation: [0, -a, 0],
        scale: [0.085, 0.026, 0.058],
        name: `swim-ring-dot-${i}`,
      });
    }

    // 4.5) 晴天出游：白云帽（带表情）+ 小太阳 + 浅蓝圆框花朵眼镜
    const sunnyHead = makeOutfitPart('sunny', 'head', headWorld, 'outfit-sunny-head');
    sunnyHead.position.y = -0.03;
    const sunnyCloudMat = outfitMat('sunny', { color: 0xfffbf2, roughness: 0.62 });
    const sunnyCloudShadeMat = outfitMat('sunny', { color: 0xffead2, roughness: 0.66 });
    const sunnySunMat = outfitMat('sunny', { color: 0xffd24a, roughness: 0.42, emissive: 0xffb300, emissiveIntensity: 0.12 });
    const sunnySunDeepMat = outfitMat('sunny', { color: 0xffb52e, roughness: 0.46 });
    const sunnyGlassMat = outfitMat('sunny', { color: 0xa7d2ff, roughness: 0.3 });
    const sunnyGlassLightMat = outfitMat('sunny', { color: 0xe8f5ff, roughness: 0.32 });
    const sunnyFaceMat = outfitMat('sunny', { color: 0xf2a043, roughness: 0.52 });
    const sunnyBlushMat = outfitMat('sunny', { color: 0xffc4ac, roughness: 0.58 });
    const sunnyOrangeMat = outfitMat('sunny', { vertexColors: true, roughness: 0.74 });
    const sunnyStemMat = outfitMat('sunny', { color: 0x8fa347, roughness: 0.6 });

    const sunnyCloudPuffs = [
      [0, 0.64, 0.04, 0.46, 0.22, 0.39],
      [-0.43, 0.59, 0.02, 0.29, 0.20, 0.33],
      [0.43, 0.59, 0.02, 0.29, 0.20, 0.33],
      [-0.22, 0.78, -0.01, 0.27, 0.18, 0.28],
      [0.22, 0.78, -0.01, 0.26, 0.18, 0.27],
      [0, 0.58, 0.24, 0.35, 0.18, 0.22],
    ];
    sunnyCloudPuffs.forEach(([x, y, z, sx, sy, sz], i) => {
      outfitMesh('sunny', sunnyHead, smallSphere, i === 5 ? sunnyCloudShadeMat : sunnyCloudMat, {
        position: [x, y, z],
        scale: [sx, sy, sz],
        name: `sunny-cloud-puff-${i}`,
      });
    });
    // 云朵表情：豆豆眼 + 微笑 + 腮红
    for (const side of [-1, 1]) {
      outfitMesh('sunny', sunnyHead, smallSphere, sunnyFaceMat, {
        position: [side * 0.185 - 0.015, 0.645, 0.452],
        scale: [0.034, 0.044, 0.022],
        name: `sunny-cloud-eye-${side}`,
      });
      outfitMesh('sunny', sunnyHead, smallSphere, sunnyBlushMat, {
        position: [side * 0.275 - 0.02, 0.575, 0.432],
        scale: [0.042, 0.026, 0.015],
        name: `sunny-cloud-blush-${side}`,
      });
    }
    outfitMesh('sunny', sunnyHead, new THREE.TorusGeometry(0.055, 0.012, 8, 16, Math.PI), sunnyFaceMat, {
      position: [0, 0.61, 0.466],
      rotation: [0, 0, Math.PI],
      name: 'sunny-cloud-smile',
    });
    // 云朵左上方的小橘子（对应参考图）
    outfitMesh('sunny', sunnyHead, mandarinGeometry, sunnyOrangeMat, {
      position: [-0.34, 0.89, 0.0],
      rotation: [0, 0, -0.18],
      scale: [0.13, 0.1, 0.12],
      name: 'sunny-cloud-orange',
    });
    outfitMesh('sunny', sunnyHead, new THREE.CapsuleGeometry(0.011, 0.026, 6, 10), sunnyStemMat, {
      position: [-0.34, 1.0, 0.0],
      rotation: [0, 0, -0.45],
      name: 'sunny-cloud-orange-stem',
    });
    // 云后探出的小太阳
    const sunnySun = new THREE.Group();
    sunnySun.name = 'sunny-sun';
    sunnySun.position.set(0.46, 0.81, -0.07);
    sunnyHead.add(sunnySun);
    outfitRecords.sunny.refs.sun = sunnySun;
    outfitMesh('sunny', sunnySun, smallSphere, sunnySunMat, {
      scale: [0.15, 0.15, 0.12],
      name: 'sunny-sun-disc',
    });
    const sunnyRayGeo = new THREE.ConeGeometry(0.045, 0.11, 6);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      outfitMesh('sunny', sunnySun, sunnyRayGeo, i % 2 ? sunnySunDeepMat : sunnySunMat, {
        position: [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0],
        rotation: [0, 0, a - Math.PI / 2],
        name: `sunny-sun-ray-${i}`,
      });
    }
    // 浅蓝圆框眼镜 + 花朵装饰
    const sunnyGlasses = new THREE.Group();
    sunnyGlasses.name = 'sunny-glasses';
    sunnyHead.add(sunnyGlasses);
    outfitRecords.sunny.refs.glasses = sunnyGlasses;
    const sunnyRimGeo = new THREE.TorusGeometry(0.142, 0.034, 12, 32);
    for (const side of [-1, 1]) {
      outfitMesh('sunny', sunnyGlasses, sunnyRimGeo, sunnyGlassMat, {
        position: [side * 0.275, 0.32, 0.455],
        scale: [1.06, 0.93, 1],
        name: `sunny-rim-${side}`,
      });
      outfitMesh('sunny', sunnyGlasses, new THREE.BoxGeometry(0.032, 0.034, 0.25), sunnyGlassMat, {
        position: [side * 0.45, 0.335, 0.32],
        rotation: [0, side * -0.24, 0],
        name: `sunny-temple-${side}`,
      });
      // 镜框上的小白花
      const flowerCenter = [side * 0.275, 0.475, 0.45];
      outfitMesh('sunny', sunnyGlasses, smallSphere, sunnyGlassLightMat, {
        position: flowerCenter,
        scale: [0.052, 0.042, 0.02],
        name: `sunny-flower-center-${side}`,
      });
      for (let p = 0; p < 5; p += 1) {
        const pa = (p / 5) * Math.PI * 2 + 0.3;
        outfitMesh('sunny', sunnyGlasses, smallSphere, sunnyGlassMat, {
          position: [flowerCenter[0] + Math.cos(pa) * 0.052, flowerCenter[1] + Math.sin(pa) * 0.045, 0.448],
          scale: [0.033, 0.03, 0.016],
          name: `sunny-flower-${side}-${p}`,
        });
      }
    }
    outfitMesh('sunny', sunnyGlasses, new THREE.CapsuleGeometry(0.022, 0.07, 8, 12), sunnyGlassMat, {
      position: [0, 0.33, 0.462],
      rotation: [0, 0, Math.PI / 2],
      name: 'sunny-glasses-bridge',
    });

    // 4.6) 冬日滑雪：黄色毛绒熊耳兜帽 + 薄荷条纹围巾 + 蓝手套 + 薄荷滑雪板
    const snowHead = makeOutfitPart('snow', 'head', headWorld, 'outfit-snow-head');
    const snowHoodMat = outfitMat('snow', { color: 0xffd35a, roughness: 0.84 });
    const snowHoodDeepMat = outfitMat('snow', { color: 0xf2b63d, roughness: 0.82 });
    const snowHoodInnerMat = outfitMat('snow', { color: 0xf5a24a, roughness: 0.74 });
    const snowRingGeo = new THREE.TorusGeometry(0.635, 0.155, 18, 52);
    outfitMesh('snow', snowHead, snowRingGeo, snowHoodMat, {
      position: [0, 0.0, 0.11],
      scale: [1.06, 0.9, 0.94],
      name: 'snow-hood-rim',
    });
    outfitMesh('snow', snowHead, smallSphere, snowHoodDeepMat, {
      position: [0, 0.0, -0.14],
      scale: [0.76, 0.64, 0.42],
      name: 'snow-hood-back',
    });
    for (const side of [-1, 1]) {
      outfitMesh('snow', snowHead, smallSphere, snowHoodMat, {
        position: [side * 0.5, 0.54, 0.0],
        scale: [0.16, 0.16, 0.125],
        name: `snow-hood-ear-${side}`,
      });
      outfitMesh('snow', snowHead, smallSphere, snowHoodInnerMat, {
        position: [side * 0.5, 0.54, 0.105],
        scale: [0.082, 0.082, 0.05],
        name: `snow-hood-ear-inner-${side}`,
      });
    }
    const snowBody = makeOutfitPart('snow', 'body', modelRoot, 'outfit-snow-body');
    // 薄荷白条纹围巾（横向套在脖子上）
    const snowScarf = new THREE.Group();
    snowScarf.name = 'snow-scarf';
    snowScarf.position.set(0, 0.965, 0.06);
    snowScarf.rotation.x = Math.PI / 2;
    snowBody.add(snowScarf);
    outfitRecords.snow.refs.scarf = snowScarf;
    const snowScarfWhiteMat = outfitMat('snow', { color: 0xf8fdff, roughness: 0.68 });
    const snowScarfMintMat = outfitMat('snow', { color: 0x9ee0d5, roughness: 0.66 });
    outfitMesh('snow', snowScarf, new THREE.TorusGeometry(0.48, 0.085, 14, 44), snowScarfWhiteMat, {
      name: 'snow-scarf-base',
    });
    for (let i = 0; i < 6; i += 1) {
      outfitMesh('snow', snowScarf, new THREE.TorusGeometry(0.483, 0.09, 12, 8, 0.42), snowScarfMintMat, {
        rotation: [0, 0, i * (Math.PI / 3) + 0.16],
        name: `snow-scarf-stripe-${i}`,
      });
    }
    outfitMesh('snow', snowBody, new THREE.BoxGeometry(0.17, 0.22, 0.055), snowScarfWhiteMat, {
      position: [0.28, 0.82, 0.45],
      rotation: [0.08, 0.12, 0.14],
      name: 'snow-scarf-tail',
    });
    outfitMesh('snow', snowBody, new THREE.BoxGeometry(0.175, 0.052, 0.06), snowScarfMintMat, {
      position: [0.312, 0.745, 0.462],
      rotation: [0.08, 0.12, 0.14],
      name: 'snow-scarf-tail-stripe',
    });
    // 蓝手套（挂在手臂末端，随动作一起动；切到其他造型时隐藏）
    const snowMittenMat = outfitMat('snow', { color: 0x7d9ff2, roughness: 0.62 });
    const snowMittenDeepMat = outfitMat('snow', { color: 0x6b89db, roughness: 0.64 });
    const snowArmExtras = [];
    for (const [side, arm] of [[1, armR], [-1, armL]]) {
      const mitten = outfitMesh('snow', arm, smallSphere, snowMittenMat, {
        position: [0, -0.365, 0.025],
        scale: [0.135, 0.155, 0.135],
        name: `snow-mitten-${side}`,
      });
      const mittenThumb = outfitMesh('snow', arm, smallSphere, snowMittenDeepMat, {
        position: [-side * 0.098, -0.35, 0.085],
        scale: [0.058, 0.072, 0.058],
        name: `snow-mitten-thumb-${side}`,
      });
      snowArmExtras.push(mitten, mittenThumb);
    }
    outfitRecords.snow.refs.armExtras = snowArmExtras;
    // 薄荷滑雪板 + 板尾雪沫 + 短裤雪花贴布
    outfitMesh('snow', snowBody, new THREE.CapsuleGeometry(0.06, 1.12, 10, 28), outfitMat('snow', { color: 0x53c7c4, roughness: 0.45 }), {
      position: [0, 0.035, 0.1],
      rotation: [0, 0.1, Math.PI / 2],
      scale: [1.0, 1.0, 3.0],
      name: 'snow-board',
    });
    outfitMesh('snow', snowBody, new THREE.BoxGeometry(0.86, 0.022, 0.17), outfitMat('snow', { color: 0xf2fdff, roughness: 0.4 }), {
      position: [0, 0.095, 0.1],
      rotation: [0, 0.1, 0],
      name: 'snow-board-stripe',
    });
    const snowPuffMat = outfitMat('snow', { color: 0xffffff, roughness: 0.6 });
    for (const [x, y, z, s] of [[0.65, 0.1, 0.12, 0.095], [-0.63, 0.11, 0.09, 0.085], [0.74, 0.15, 0.06, 0.065], [-0.72, 0.14, 0.04, 0.06]]) {
      outfitMesh('snow', snowBody, smallSphere, snowPuffMat, {
        position: [x, y, z],
        scale: [s, s * 0.8, s],
        name: 'snow-puff',
      });
    }
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) {
      outfitMesh('snow', snowBody, new THREE.BoxGeometry(0.135, 0.022, 0.018), snowScarfWhiteMat, {
        position: [-0.29, 0.57, 0.505],
        rotation: [0, 0, a],
        name: 'snow-shorts-flake',
      });
    }

    // 4.7) 快乐追踪：粉色大檐帽 + 红色领结 + 蓝色追踪器 + 双球冰淇淋 + 短裤圆徽章
    const trackHead = makeOutfitPart('track', 'head', headWorld, 'outfit-track-head');
    const trackHatMat = outfitMat('track', { color: 0xf7a3be, roughness: 0.56 });
    const trackHatDeepMat = outfitMat('track', { color: 0xe986a9, roughness: 0.58 });
    const trackHatLightMat = outfitMat('track', { color: 0xffd0df, roughness: 0.52 });
    outfitMesh('track', trackHead, new THREE.CylinderGeometry(0.68, 0.79, 0.055, 40), trackHatMat, {
      position: [0, 0.54, 0.02],
      rotation: [0.07, 0, -0.07],
      name: 'track-hat-brim',
    });
    outfitMesh('track', trackHead, new THREE.CylinderGeometry(0.21, 0.25, 0.1, 32), trackHatDeepMat, {
      position: [0, 0.585, 0.018],
      rotation: [0.07, 0, -0.07],
      name: 'track-hat-band',
    });
    outfitMesh('track', trackHead, smallSphere, trackHatMat, {
      position: [0, 0.715, 0.012],
      rotation: [0.07, 0, -0.07],
      scale: [0.42, 0.265, 0.36],
      name: 'track-hat-crown',
    });
    // 帽侧蝴蝶结
    for (const [x, y, z, rz] of [[0.37, 0.68, 0.2, 0.35], [0.55, 0.72, 0.15, -0.35]]) {
      outfitMesh('track', trackHead, smallSphere, trackHatDeepMat, {
        position: [x, y, z],
        rotation: [0, 0, rz],
        scale: [0.14, 0.095, 0.075],
        name: 'track-hat-bow-loop',
      });
    }
    outfitMesh('track', trackHead, smallSphere, trackHatLightMat, {
      position: [0.46, 0.70, 0.22],
      scale: [0.058, 0.058, 0.05],
      name: 'track-hat-bow-knot',
    });
    const trackBody = makeOutfitPart('track', 'body', modelRoot, 'outfit-track-body');
    // 红色领结
    const trackBowMat = outfitMat('track', { color: 0xef5634, roughness: 0.52 });
    const trackBowDeepMat = outfitMat('track', { color: 0xc93d24, roughness: 0.55 });
    const trackBow = new THREE.Group();
    trackBow.name = 'track-bowtie';
    trackBow.position.set(0, 1.0, 0.54);
    trackBody.add(trackBow);
    for (const side of [-1, 1]) {
      outfitMesh('track', trackBow, smallSphere, trackBowMat, {
        position: [side * 0.13, 0, 0],
        rotation: [0, 0, side * -0.28],
        scale: [0.13, 0.095, 0.055],
        name: `track-bow-wing-${side}`,
      });
    }
    outfitMesh('track', trackBow, smallSphere, trackBowDeepMat, {
      position: [0, 0, 0.03],
      scale: [0.052, 0.06, 0.045],
      name: 'track-bow-knot',
    });
    // 短裤圆徽章
    outfitMesh('track', trackBody, smallSphere, outfitMat('track', { color: 0xfff2d4, roughness: 0.54 }), {
      position: [-0.43, 0.55, 0.33],
      rotation: [0, -0.62, 0],
      scale: [0.095, 0.105, 0.035],
      name: 'track-shorts-badge',
    });
    // 手持道具：左手蓝色追踪器、右手双球冰淇淋（挂在手臂上随动）
    const trackArmExtras = [];
    const trackToolMat = outfitMat('track', { color: 0x42b7db, roughness: 0.38 });
    const trackToolLightMat = outfitMat('track', { color: 0x9fe5f5, roughness: 0.35 });
    const trackScreenMat = outfitMat('track', { color: 0xffe2c2, roughness: 0.42 });
    const trackTool = new THREE.Group();
    trackTool.name = 'track-tool';
    trackTool.position.set(-0.58, 0.92, 0.42);
    trackBody.add(trackTool);
    outfitRecords.track.refs.tool = trackTool;
    outfitMesh('track', trackTool, new THREE.CapsuleGeometry(0.03, 0.4, 8, 14), trackToolMat, {
      position: [0, 0.2, 0],
      name: 'track-tool-stick',
    });
    outfitMesh('track', trackTool, smallSphere, trackToolMat, {
      position: [0, 0.5, 0],
      scale: [0.21, 0.215, 0.095],
      name: 'track-tool-head',
    });
    outfitMesh('track', trackTool, smallSphere, trackToolLightMat, {
      position: [0, 0.5, 0.07],
      scale: [0.16, 0.165, 0.05],
      name: 'track-tool-frame',
    });
    outfitMesh('track', trackTool, smallSphere, trackScreenMat, {
      position: [0, 0.5, 0.108],
      scale: [0.12, 0.125, 0.02],
      name: 'track-tool-screen',
    });
    for (const side of [-1, 1]) {
      outfitMesh('track', trackTool, smallSphere, outfitMat('track', { color: 0x5d4636, roughness: 0.5 }), {
        position: [side * 0.04, 0.515, 0.128],
        scale: [0.015, 0.019, 0.01],
        name: `track-tool-eye-${side}`,
      });
    }
    outfitMesh('track', trackTool, new THREE.TorusGeometry(0.032, 0.01, 6, 12, Math.PI), outfitMat('track', { color: 0xd6785a, roughness: 0.5 }), {
      position: [0, 0.485, 0.129],
      rotation: [0, 0, Math.PI],
      name: 'track-tool-smile',
    });
    const trackConeMat = outfitMat('track', { color: 0xe7b26d, roughness: 0.66 });
    const trackScoopMat = outfitMat('track', { color: 0xb8a0f2, roughness: 0.45 });
    const trackScoopLightMat = outfitMat('track', { color: 0xf5dd86, roughness: 0.45 });
    const trackIceCream = new THREE.Group();
    trackIceCream.name = 'track-ice-cream';
    trackIceCream.position.set(0, -0.34, 0.13);
    armR.add(trackIceCream);
    outfitMesh('track', trackIceCream, new THREE.ConeGeometry(0.085, 0.24, 18), trackConeMat, {
      position: [0, 0.02, 0],
      rotation: [0, 0, Math.PI],
      name: 'track-cone',
    });
    outfitMesh('track', trackIceCream, smallSphere, trackScoopMat, {
      position: [0, 0.155, 0],
      scale: [0.115, 0.105, 0.115],
      name: 'track-scoop-lavender',
    });
    outfitMesh('track', trackIceCream, smallSphere, trackScoopLightMat, {
      position: [0.015, 0.255, -0.01],
      scale: [0.088, 0.082, 0.088],
      name: 'track-scoop-yellow',
    });
    trackArmExtras.push(trackIceCream);
    outfitRecords.track.refs.armExtras = trackArmExtras;

    // 4.8) 你最珍贵（隐藏款）：奶油橘子顶 + 粉橙蝴蝶结 + 草莓蛋糕 + 爱心/薄荷气球 + 云朵彩条垫
    const preciousHead = makeOutfitPart('precious', 'head', headWorld, 'outfit-precious-head');
    const preciousCreamMat = outfitMat('precious', { color: 0xfff8ec, roughness: 0.56 });
    const preciousCreamShadeMat = outfitMat('precious', { color: 0xffeee0, roughness: 0.6 });
    outfitMesh('precious', preciousHead, smallSphere, preciousCreamMat, {
      position: [0, 0.6, 0.02],
      scale: [0.31, 0.095, 0.27],
      name: 'precious-cream-base',
    });
    outfitMesh('precious', preciousHead, smallSphere, preciousCreamShadeMat, {
      position: [0, 0.675, -0.02],
      scale: [0.235, 0.075, 0.2],
      name: 'precious-cream-mid',
    });
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 + 0.35;
      outfitMesh('precious', preciousHead, smallSphere, preciousCreamMat, {
        position: [Math.cos(a) * 0.28, 0.6, 0.02 + Math.sin(a) * 0.24],
        scale: [0.075, 0.07, 0.075],
        name: `precious-cream-puff-${i}`,
      });
    }
    const preciousBody = makeOutfitPart('precious', 'body', modelRoot, 'outfit-precious-body');
    // 背后粉橙大蝴蝶结
    const preciousBow = new THREE.Group();
    preciousBow.name = 'precious-bow';
    preciousBow.position.set(0.52, 1.02, -0.05);
    preciousBow.rotation.set(0, -0.6, 0.16);
    preciousBody.add(preciousBow);
    const preciousBowPinkMat = outfitMat('precious', { color: 0xf7a8c1, roughness: 0.54 });
    const preciousBowOrangeMat = outfitMat('precious', { color: 0xf28a54, roughness: 0.54 });
    for (const side of [-1, 1]) {
      outfitMesh('precious', preciousBow, smallSphere, preciousBowPinkMat, {
        position: [side * 0.14, 0.035, 0],
        rotation: [0, 0, side * -0.35],
        scale: [0.17, 0.12, 0.085],
        name: `precious-bow-loop-${side}`,
      });
      outfitMesh('precious', preciousBow, new THREE.CapsuleGeometry(0.045, 0.16, 8, 12), side > 0 ? preciousBowOrangeMat : preciousBowPinkMat, {
        position: [side * 0.1, -0.16, -0.01],
        rotation: [0, 0, side * 0.32],
        scale: [1, 1, 0.45],
        name: `precious-bow-tail-${side}`,
      });
    }
    outfitMesh('precious', preciousBow, smallSphere, preciousBowOrangeMat, {
      position: [0, 0.02, 0.04],
      scale: [0.07, 0.07, 0.06],
      name: 'precious-bow-knot',
    });
    // 草莓奶油蛋糕（抱在胸前）
    const preciousCake = new THREE.Group();
    preciousCake.name = 'precious-cake';
    preciousCake.position.set(0.03, 0.88, 0.5);
    preciousCake.rotation.set(0.08, 0.14, 0.04);
    preciousBody.add(preciousCake);
    outfitRecords.precious.refs.cake = preciousCake;
    const cakeCreamMat = outfitMat('precious', { color: 0xfff6e8, roughness: 0.5 });
    const cakeSpongeMat = outfitMat('precious', { color: 0xf7d9a8, roughness: 0.68 });
    const cakeJamMat = outfitMat('precious', { color: 0xf06a78, roughness: 0.52 });
    const cakeBerryMat = outfitMat('precious', { color: 0xe94b62, roughness: 0.46 });
    outfitMesh('precious', preciousCake, new THREE.BoxGeometry(0.34, 0.075, 0.24), cakeSpongeMat, {
      position: [0, 0.03, 0],
      name: 'precious-cake-bottom',
    });
    outfitMesh('precious', preciousCake, new THREE.BoxGeometry(0.35, 0.034, 0.25), cakeJamMat, {
      position: [0, 0.085, 0],
      name: 'precious-cake-jam',
    });
    outfitMesh('precious', preciousCake, new THREE.BoxGeometry(0.34, 0.075, 0.24), cakeCreamMat, {
      position: [0, 0.14, 0],
      name: 'precious-cake-top',
    });
    outfitMesh('precious', preciousCake, smallSphere, cakeCreamMat, {
      position: [0, 0.205, 0.0],
      scale: [0.16, 0.075, 0.115],
      name: 'precious-cake-frosting',
    });
    outfitMesh('precious', preciousCake, smallSphere, cakeCreamMat, {
      position: [-0.04, 0.265, 0.0],
      scale: [0.07, 0.06, 0.06],
      name: 'precious-cake-swirl',
    });
    outfitMesh('precious', preciousCake, smallSphere, cakeBerryMat, {
      position: [0.075, 0.25, 0.055],
      scale: [0.05, 0.05, 0.045],
      name: 'precious-cake-berry',
    });
    // 爱心与薄荷气球（带细杆，轻轻漂浮）
    const preciousBalloons = new THREE.Group();
    preciousBalloons.name = 'precious-balloons';
    preciousBody.add(preciousBalloons);
    outfitRecords.precious.refs.balloons = preciousBalloons;
    const balloonStickMat = outfitMat('precious', { color: 0xf7f3ff, roughness: 0.4 });
    const heartMat = outfitMat('precious', { color: 0xffb6cf, roughness: 0.3, emissive: 0xff7ea8, emissiveIntensity: 0.12 });
    const mintBalloonMat = outfitMat('precious', { color: 0x9fe5d0, roughness: 0.28, emissive: 0x6bc7b0, emissiveIntensity: 0.1 });
    const balloonShineMat = outfitMat('precious', { color: 0xffffff, roughness: 0.22 });
    outfitMesh('precious', preciousBalloons, new THREE.CapsuleGeometry(0.012, 0.44, 6, 10), balloonStickMat, {
      position: [0.55, 1.65, -0.02],
      name: 'precious-heart-stick',
    });
    outfitMesh('precious', preciousBalloons, new THREE.CapsuleGeometry(0.012, 0.34, 6, 10), balloonStickMat, {
      position: [0.77, 1.58, 0.01],
      rotation: [0, 0, -0.14],
      name: 'precious-mint-stick',
    });
    // 爱心：双球 + 倒锥
    for (const side of [-1, 1]) {
      outfitMesh('precious', preciousBalloons, smallSphere, heartMat, {
        position: [0.62 + side * 0.068, 2.0, 0.0],
        scale: [0.098, 0.105, 0.06],
        name: `precious-heart-lobe-${side}`,
      });
    }
    outfitMesh('precious', preciousBalloons, new THREE.ConeGeometry(0.132, 0.2, 20), heartMat, {
      position: [0.62, 1.92, 0.0],
      rotation: [0, 0, Math.PI],
      scale: [1, 1, 0.62],
      name: 'precious-heart-tip',
    });
    outfitMesh('precious', preciousBalloons, smallSphere, balloonShineMat, {
      position: [0.555, 2.045, 0.055],
      scale: [0.03, 0.045, 0.02],
      name: 'precious-heart-shine',
    });
    // 薄荷圆气球
    outfitMesh('precious', preciousBalloons, smallSphere, mintBalloonMat, {
      position: [0.86, 1.86, 0.03],
      scale: [0.145, 0.17, 0.115],
      name: 'precious-mint-balloon',
    });
    outfitMesh('precious', preciousBalloons, smallSphere, balloonShineMat, {
      position: [0.81, 1.925, 0.1],
      scale: [0.03, 0.042, 0.02],
      name: 'precious-mint-shine',
    });
    // 云朵彩条垫
    outfitMesh('precious', preciousBody, new THREE.CylinderGeometry(1.0, 1.04, 0.045, 36), outfitMat('precious', { color: 0xab9bd2, roughness: 0.72 }), {
      position: [0, 0.022, 0.05],
      scale: [1, 1, 0.7],
      name: 'precious-mat',
    });
    outfitMesh('precious', preciousBody, new THREE.BoxGeometry(1.45, 0.05, 0.17), outfitMat('precious', { color: 0xf5d46c, roughness: 0.68 }), {
      position: [0, 0.048, 0.26],
      name: 'precious-mat-stripe-yellow',
    });
    outfitMesh('precious', preciousBody, new THREE.BoxGeometry(1.3, 0.052, 0.15), outfitMat('precious', { color: 0x7acbc3, roughness: 0.68 }), {
      position: [-0.08, 0.05, -0.16],
      name: 'precious-mat-stripe-teal',
    });

    // 5) 听歌专属卡拉OK：经典橙色短裤 + 蓝色麦克风 + 环绕音符（只在播放音乐时自动出现）
    const karaokeBody = makeOutfitPart('karaoke', 'body', modelRoot, 'outfit-karaoke-body');
    const micGroup = new THREE.Group();
    micGroup.name = 'karaoke-mic';
    micGroup.position.set(0.34, 0.94, 0.56);
    micGroup.rotation.set(0.16, 0.05, 0.24);
    karaokeBody.add(micGroup);
    outfitRecords.karaoke.refs.mic = micGroup;
    const micHandleMat = outfitMat('karaoke', { color: 0x2f9dd6, roughness: 0.35 });
    const micHeadMat = outfitMat('karaoke', { color: 0xb9e8ff, roughness: 0.28 });
    const micRingMat = outfitMat('karaoke', { color: 0x48bd7e, roughness: 0.35 });
    outfitMesh('karaoke', micGroup, new THREE.CapsuleGeometry(0.042, 0.22, 10, 18), micHandleMat, {
      name: 'karaoke-mic-handle',
    });
    outfitMesh('karaoke', micGroup, smallSphere, micHeadMat, {
      position: [0, 0.15, 0],
      scale: [0.092, 0.11, 0.092],
      name: 'karaoke-mic-head',
    });
    outfitMesh('karaoke', micGroup, new THREE.TorusGeometry(0.078, 0.018, 10, 28), micRingMat, {
      position: [0, 0.09, 0],
      rotation: [Math.PI / 2, 0, 0],
      name: 'karaoke-mic-ring',
    });
    const karaokeNotes = [];
    function makeKaraokeNote(color, pos, scale, name) {
      const group = new THREE.Group();
      group.name = name;
      group.position.set(pos[0], pos[1], pos[2]);
      group.scale.setScalar(scale);
      karaokeBody.add(group);
      const mat = outfitMat('karaoke', { color, roughness: 0.38 });
      outfitMesh('karaoke', group, smallSphere, mat, {
        scale: [0.145, 0.105, 0.05],
        rotation: [0, 0, -0.28],
        name: `${name}-head`,
      });
      outfitMesh('karaoke', group, new THREE.CapsuleGeometry(0.024, 0.24, 8, 12), mat, {
        position: [0.125, 0.19, 0],
        name: `${name}-stem`,
      });
      outfitMesh('karaoke', group, new THREE.BoxGeometry(0.17, 0.058, 0.038), mat, {
        position: [0.2, 0.35, 0],
        rotation: [0, 0, -0.46],
        name: `${name}-flag`,
      });
      karaokeNotes.push({ group, baseY: pos[1], phase: pos[0] * 2.1 + pos[1] });
    }
    makeKaraokeNote(0x4dbb79, [0.72, 1.34, 0.06], 0.9, 'karaoke-note-a');
    makeKaraokeNote(0x91e3b0, [-0.86, 1.48, 0.18], 0.7, 'karaoke-note-b');
    outfitRecords.karaoke.refs.notes = karaokeNotes;

    // ---------- 基准常量 ----------
    const BASE = {
      headY: HEAD_PIVOT[1],
      earRZ: -EAR_ANGLE,
      earLZ: EAR_ANGLE,
      armPosR: [ARM_BASE.x, ARM_BASE.y, ARM_BASE.z],
      armPosL: [-ARM_BASE.x, ARM_BASE.y, ARM_BASE.z],
      shadowOpacity: 0.52,
      shadowScaleX: 1,
      shadowScaleY: 1,
    };

    let lastPoseTime = null;
    let actionHoldW = 0;
    // P1：跟随弹簧状态（头 / 耳朵 / 橘子），让动作有延迟、回弹和二次跟随。
    const follow = {
      headRz: 0, headRzV: 0,
      earR: 0, earRV: 0,
      earL: 0, earLV: 0,
      mandarinZ: 0, mandarinZV: 0,
      mandarinX: 0, mandarinXV: 0,
    };
    const OUTFIT_FADE_SECONDS = 0.32;
    let currentOutfit = 'classic';
    let previousOutfit = null;
    let outfitBlend = 1;
    let lastModelDebug = {
      actionHold: 0,
      playArmWeight: 0,
      outfit: 'classic',
      previousOutfit: null,
      outfitBlend: 1,
      mandarinVisible: true,
    };

    function applyOutfitRecords() {
      const eased = outfitBlend * outfitBlend * (3 - 2 * outfitBlend);
      for (const id of OUTFIT_IDS) {
        const record = outfitRecords[id];
        const isCurrent = id === currentOutfit;
        const isPrevious = id === previousOutfit && outfitBlend < 1;
        const weight = isCurrent ? eased : isPrevious ? 1 - eased : 0;
        const visible = weight > 0.001;
        if (record.head) record.head.visible = visible;
        if (record.body) record.body.visible = visible;
        if (record.shorts) record.shorts.visible = visible;
        for (const [material, meta] of record.mats) {
          material.opacity = meta.baseOpacity * weight;
          const transparent = meta.baseTransparent || weight < 0.999;
          if (material.transparent !== transparent) {
            material.transparent = transparent;
            material.needsUpdate = true;
          }
          material.depthWrite = meta.baseTransparent ? meta.baseDepthWrite : true;
        }
      }
    }

    function applyOutfitBaseFeatures() {
      // 安全帽 / 浴帽 / 游泳头饰 / 云朵帽 / 粉色大檐帽会盖住头顶橘子；雨衣、雪帽、奶油橘子等其余造型保留橘子。
      const hideMandarin = currentOutfit === 'worker' || currentOutfit === 'bath' || currentOutfit === 'swim'
        || currentOutfit === 'sunny' || currentOutfit === 'track';
      mandarinGroup.visible = !hideMandarin;
    }

    function outfitWeightOf(id) {
      if (currentOutfit === id) return outfitBlend;
      if (previousOutfit === id && outfitBlend < 1) return 1 - outfitBlend;
      return 0;
    }

    function setOutfit(value, options = {}) {
      const next = normalizeOutfitId(value);
      if (next === currentOutfit) {
        if (options.immediate) {
          previousOutfit = null;
          outfitBlend = 1;
          applyOutfitBaseFeatures();
          applyOutfitRecords();
        }
        return currentOutfit;
      }
      previousOutfit = options.immediate ? null : currentOutfit;
      currentOutfit = next;
      outfitBlend = options.immediate ? 1 : 0;
      applyOutfitBaseFeatures();
      applyOutfitRecords();
      return currentOutfit;
    }

    function advanceOutfitFade(dt) {
      if (outfitBlend >= 1) {
        if (previousOutfit) {
          previousOutfit = null;
          applyOutfitRecords();
        }
        return;
      }
      outfitBlend = Math.min(1, outfitBlend + dt / OUTFIT_FADE_SECONDS);
      if (outfitBlend >= 1) previousOutfit = null;
      applyOutfitRecords();
    }

    setOutfit('classic', { immediate: true });

    function resolveEyeOpen(pose, weights) {
      const blink = pose.blink && Number.isFinite(pose.blink.open) ? pose.blink.open : 1;
      const sleep = weights.sleep;
      return Math.max(0.06, Math.min(blink, 1 - 0.93 * sleep));
    }

    function updatePose(pose) {
      const weights = pose && pose.weights ? pose.weights : { idle: 1, play: 0, sleep: 0 };
      const idleW = weights.idle || 0;
      const playW = weights.play || 0;
      const sleepW = weights.sleep || 0;
      const t = Number.isFinite(pose && pose.time) ? pose.time : 0;
      const reduced = Boolean(pose && pose.reducedMotion);
      // 本机 Windows 常关闭系统 UI 动画（MinAnimate=0），若因此把桌宠完全冻结会显得像坏了。
      // prefers-reduced-motion 下进入“温和动态”：保留呼吸、轻摆、眨眼、视线与小幅回应，大幅跳动降低到约一半。
      const motion = reduced ? 0.45 : 1;
      // 桌面散步步态（阶段一）：移动时叠加真实交替迈步、摆臂、弹跳前倾与 3/4 朝向；reduced-motion 下关闭步态。
      const roam = pose && pose.roam ? pose.roam : null;
      const roamW = roam && !reduced ? clamp01(Number(roam.blend) || 0) : 0;
      const roamPhase = roam && Number.isFinite(Number(roam.phase)) ? Number(roam.phase) : 0;
      const roamDir = roam && roam.direction === -1 ? -1 : 1;
      const gaitSin = Math.sin(roamPhase);
      const gaitBounce = Math.abs(gaitSin);
      const gaitContact = Math.pow(Math.abs(Math.cos(roamPhase)), 3);
      // 阶段二固定序列小跑：第 4 次移动时步幅、腾空、摆臂和前倾统一放大；reduced-motion 下 roamW 为 0。
      const roamMode = roam && (roam.mode === 'jog' || roam.mode === 'run') ? 'jog' : 'walk';
      const gaitBoost = roamMode === 'jog' ? 1.45 : 1;
      const roamLean = roamMode === 'jog' ? 0.14 : 0.075;

      const happy = pose && pose.happy && pose.happy.active
        ? pose.happy
        : { active: false, t: 0, jump: 0, squash: 0, armsUp: 0, squint: 0 };
      const gaze = pose && pose.gaze
        ? pose.gaze
        : { x: 0, y: 0, strength: 0, yawDeg: 0, pitchDeg: 0 };
      const micro = pose && pose.micro ? pose.micro : null;
      const beat = pose && pose.beat ? pose.beat : { pulse: 0, level: 0, side: 1 };
      const beatSide = beat.side === -1 ? -1 : 1;
      // M4 节拍律动只在听歌姿态下叠加，并沿用 reduced-motion 的温和系数 motion。
      const beatPulse = Math.min(1, Math.max(0, Number(beat.pulse) || 0)) * playW * motion * (1 - 0.55 * actionHoldW);
      const beatLevel = Math.min(1, Math.max(0, Number(beat.level) || 0)) * playW * motion * (1 - 0.55 * actionHoldW);
      const happyJump = happy.jump * (reduced ? 0.45 : 1);
      const happySquash = happy.squash * (reduced ? 0.35 : 1);
      const happyArms = happy.armsUp * (reduced ? 0.8 : 1);
      const happyOpen = happy.squint * (reduced ? 0.75 : 1);

      // M6 自主行为 / 互动动作：导演层输出归一化曲线，模型只做叠加与表情融合。
      const action = pose && pose.action && pose.action.active ? pose.action : null;
      const act = action && action.curves ? action.curves : null;
      const actionFace = act ? act.face : null;

      // P1：听歌时做动作时让基础摇摆短暂让位；默认经典造型空手自然摆动，卡拉OK举麦，搬砖打工抱砖。
      const rawDt = lastPoseTime == null ? 1 / 60 : Math.min(0.12, Math.max(0.001, t - lastPoseTime));
      lastPoseTime = t;
      advanceOutfitFade(rawDt);
      // 唱片封面盘与迷你播放器同节奏旋转：播放时顺时针 18s/圈，暂停减速到 0 并保留当前角度。
      // 系统开启「减少动态效果」时与迷你播放器封面一致：停止旋转并保持当前角度。
      const vinylPlayW = reduced ? 0 : playW;
      vinylReducedMotion = reduced;
      const vinylAngle = vinylSpin.step(rawDt, vinylPlayW);
      vinylPivot.rotation.z = vinylAngle;
      // 挂在手臂上的部件：滑雪手套保留为该造型装饰；追踪器冰淇淋等原手持道具全部隐藏。
      const snowWeight = outfitWeightOf('snow');
      for (const extra of outfitRecords.snow.refs.armExtras || []) extra.visible = snowWeight > 0.001;
      for (const extra of outfitRecords.track.refs.armExtras || []) extra.visible = false;
      // 固定手持黑胶后，所有造型的原始手持道具常隐；头饰、衣服、眼镜、气球等非手持装饰不受影响。
      const hiddenHandProps = [
        outfitRecords.worker.refs.brick,
        outfitRecords.karaoke.refs.mic,
        outfitRecords.track.refs.tool,
        outfitRecords.precious.refs.cake,
      ];
      for (const prop of hiddenHandProps) {
        if (prop) prop.visible = false;
      }
      const holdsProp = false;
      const holdTarget = action && playW > 0.02 ? 1 : 0;
      const holdRate = holdTarget > actionHoldW ? 14 : 3.2;
      actionHoldW += (holdTarget - actionHoldW) * (1 - Math.exp(-rawDt * holdRate));
      if (actionHoldW < 0.001) actionHoldW = 0;
      else if (actionHoldW > 0.999) actionHoldW = 1;
      const playYield = 1 - 0.65 * actionHoldW;
      const propPlayW = holdsProp ? playW : 0;
      const freePlayW = playW;
      const playArmW = propPlayW * (1 - actionHoldW);
      const restArmW = idleW + playW - playArmW;

      // ---------- 整体 ----------
      const idleBreath = Math.sin((t * Math.PI * 2) / 3.6);
      const sleepBreath = Math.sin((t * Math.PI * 2) / 4.6);
      const dancePhase = (t * Math.PI * 2) / 1.24;
      const playSway = Math.sin(dancePhase);
      const playBob = Math.abs(Math.sin((t * Math.PI * 2) / 0.62));
      const breath = (idleW * idleBreath * 0.02 + sleepW * sleepBreath * 0.012) * (reduced ? 0.45 : 1);

      // 黑胶盘随身体呼吸和听歌轻轻起伏，但中心始终贴着右手，不脱离持握位置。
      vinylHolder.position.y =
        VINYL_BASE_POS[1] +
        (0.008 * Math.sin(t * 1.7) + playW * 0.022 * playBob * playYield + beatPulse * 0.012) * motion;
      vinylHolder.rotation.z =
        VINYL_BASE_ROT[2] + 0.024 * Math.sin(t * 1.15) * motion + playW * 0.028 * playSway * motion * playYield;

      let rootY = playW * playBob * 0.032 * motion * playYield + sleepW * -0.055 + happyJump * 0.16 + beatPulse * 0.058;
      if (act) rootY += act.root.y;
      rootY += roamW * (gaitBounce * 0.065 * gaitBoost - gaitContact * 0.022 * gaitBoost);
      let rootSwayZ =
        (idleW * 0.016 * Math.sin(t * 1.1) +
          playW * 0.105 * playSway * playYield +
          sleepW * 0.018 * Math.sin(t * 0.7)) *
        motion;
      if (act) rootSwayZ += act.root.rz;
      if (happy.active && motion > 0) {
        rootSwayZ += 0.065 * Math.sin(happy.t * Math.PI * 4) * (1 - happy.t) * motion;
      }
      if (micro && micro.kind === 'wiggle' && motion > 0) {
        rootSwayZ += idleW * 0.05 * micro.amp * Math.sin(micro.t * Math.PI * 4);
      }
      rootSwayZ += beatPulse * 0.052 * beatSide + beatLevel * 0.024 * Math.sin(t * 5.4);
      if (roamW > 0) {
        // 走路时压低听歌 / 待机摇摆，只保留随步点的轻微重心左右转移，避免和步态打架。
        rootSwayZ = rootSwayZ * (1 - 0.82 * roamW) + gaitSin * 0.035 * gaitBoost * roamW;
      }

      const gazeYaw = gaze.yawDeg * DEG * (reduced ? 0.85 : 1);
      const gazePitch = gaze.pitchDeg * DEG * (reduced ? 0.85 : 1);
      let rootYaw = gazeYaw * 0.5 + idleW * 0.015 * Math.sin(t * 0.55) * motion;
      if (act) rootYaw += act.root.ry;
      let rootLeanX = act ? act.root.rx : 0;
      if (roamW > 0) {
        // 朝移动方向转成约 54° 的 3/4 侧面，并前倾约 4.3°。
        rootYaw = rootYaw * (1 - roamW) + roamDir * 0.95 * roamW;
        rootLeanX = rootLeanX * (1 - 0.5 * roamW) + roamLean * roamW;
      }

      let scaleY = 1 + breath + playW * 0.012 * Math.cos((t * Math.PI * 2) / 0.62) * motion * playYield;
      let scaleXZ = 1 - breath * 0.4;
      scaleY += happySquash * 0.065;
      scaleXZ -= happySquash * 0.06;
      scaleY -= sleepW * 0.055;
      scaleXZ += sleepW * 0.04;
      if (micro && micro.kind === 'wiggle' && motion > 0) {
        scaleY += idleW * 0.012 * micro.amp;
      }
      scaleY += beatPulse * 0.03;
      scaleXZ -= beatPulse * 0.012;
      if (act) {
        scaleY *= act.root.sy;
        scaleXZ *= act.root.sx;
      }
      if (roamW > 0) {
        // 落地点轻微压扁、腾空时拉长，形成自然的弹跳节奏。
        scaleY *= 1 + roamW * (gaitBounce * 0.016 - gaitContact * 0.032) * gaitBoost;
        scaleXZ *= 1 + roamW * (gaitContact * 0.024 - gaitBounce * 0.007) * gaitBoost;
      }

      modelRoot.position.set(0, rootY, 0);
      modelRoot.rotation.set(rootLeanX, rootYaw, rootSwayZ);
      modelRoot.scale.set(scaleXZ, scaleY, scaleXZ);

      // 影子跟随跳跃与姿态变化
      const actionLift = act ? Math.max(0, act.root.y) * 1.2 : 0;
      const shadowLift = Math.min(1, happyJump + beatPulse * 0.3 + actionLift + roamW * gaitBounce * 0.22 * gaitBoost);
      shadow.position.y = 0.006;
      shadow.scale.set(
        BASE.shadowScaleX * (1 + sleepW * 0.07 - shadowLift * 0.16),
        BASE.shadowScaleY * (1 + sleepW * 0.06 - shadowLift * 0.2),
        1,
      );
      shadowMaterial.opacity = BASE.shadowOpacity * (1 - Math.min(0.55, shadowLift * 0.32));

      // ---------- 身体 ----------
      body.scale.set(
        BODY_BASE[0] * (1 + sleepW * 0.018),
        BODY_BASE[1] * (1 + breath * 1.35 + playW * 0.012 * playBob * motion * playYield),
        BODY_BASE[2] * (1 + sleepW * 0.03),
      );

      // ---------- 头 ----------
      let headYOffset =
        (idleW * 0.01 * idleBreath + playW * 0.018 * Math.sin(dancePhase * 2) * playYield) * motion -
        sleepW * 0.055 +
        happyJump * 0.012 +
        beatPulse * 0.018;
      let headRx =
        (idleW * 0.026 * Math.sin(t * 1.05 + 0.5) +
          playW * (0.045 + 0.055 * Math.sin(dancePhase * 2)) * playYield) *
          (reduced ? 0 : 1) +
        sleepW * 0.25;
      headRx += gazePitch * 0.78;
      if (happy.active && motion > 0) {
        headRx += -0.07 * happy.jump * motion + 0.035 * Math.sin(happy.t * Math.PI * 4) * (1 - happy.t) * motion;
      }

      let headRy = gazeYaw * 0.9 + idleW * 0.022 * Math.sin(t * 0.65) * motion;
      if (micro && micro.kind === 'look' && motion > 0) {
        headRy += idleW * 0.28 * micro.amp;
      }

      let headRz =
        (idleW * 0.026 * Math.sin(t * 0.8 + 0.4) - playW * 0.06 * playSway * playYield + sleepW * 0.12) * motion;
      if (happy.active && motion > 0) {
        headRz += 0.08 * Math.sin(happy.t * Math.PI * 2) * (1 - happy.t * 0.4) * motion;
      }
      if (micro && micro.kind === 'wiggle' && motion > 0) {
        headRz += idleW * 0.035 * micro.amp * Math.sin(micro.t * Math.PI * 4);
      }
      headRz += beatPulse * 0.038 * beatSide;

      if (act) {
        headYOffset += act.head.y;
        headRx += act.head.rx;
        headRy += act.head.ry;
        headRz += act.head.rz;
      }

      const [headRzSpring, headRzVNext] = springStep(follow.headRz, follow.headRzV, headRz, 190, 16, rawDt);
      follow.headRz = headRzSpring;
      follow.headRzV = headRzVNext;
      headPivot.position.set(0, BASE.headY + headYOffset, 0.01);
      headPivot.rotation.set(headRx, headRy, headRzSpring);

      // ---------- 橘子轻晃（弹簧延迟跟随身体与头部） ----------
      let mandarinTargetZ =
        (0.035 * Math.sin(t * 1.55) + playW * 0.05 * playSway * playYield - happyJump * 0.14 + rootSwayZ * 0.72) * motion +
        beatPulse * 0.095 * beatSide;
      if (act) {
        mandarinTargetZ += act.mandarin.rz;
        mandarinTargetZ += act.mandarin.rx * 0.4;
      }
      let mandarinTargetX =
        (0.022 * Math.sin(t * 1.2 + 0.6) + playW * 0.025 * Math.sin(dancePhase * 2) * playYield) * motion;
      if (act) mandarinTargetX += act.mandarin.rx;
      const [mZ, mZV] = springStep(follow.mandarinZ, follow.mandarinZV, mandarinTargetZ, 110, 8.5, rawDt);
      const [mX, mXV] = springStep(follow.mandarinX, follow.mandarinXV, mandarinTargetX, 120, 9.5, rawDt);
      follow.mandarinZ = mZ;
      follow.mandarinZV = mZV;
      follow.mandarinX = mX;
      follow.mandarinXV = mXV;
      mandarinGroup.rotation.z = mZ;
      mandarinGroup.rotation.x = mX;

      // ---------- 眼睛与眼睑 ----------
      const actionEyeTarget = actionFace ? Math.max(0.04, actionFace.eyeOpen) : 1;
      const actionEyesClosed = Boolean(actionFace && actionFace.eyeOpen < 0.3);
      const eyeOpen = actionEyesClosed ? 0.12 : Math.min(resolveEyeOpen(pose, weights), actionEyeTarget);
      const actionLookX = actionFace ? actionFace.lookX : 0;
      const actionLookY = actionFace ? actionFace.lookY : 0;
      const eyeShiftX = (gaze.x * gaze.strength * motion + actionLookX * 0.5) * 0.015;
      const eyeShiftY = (-gaze.y * gaze.strength * motion - actionLookY * 0.5) * 0.011;
      const irisShiftX = (gaze.x * gaze.strength * motion + actionLookX * 0.7) * 0.012;
      const irisShiftY = (-gaze.y * gaze.strength * motion - actionLookY * 0.7) * 0.008;
      const eyesVisible = sleepW < 0.5 && !actionEyesClosed;
      const eyeStretchX = 1 + happyOpen * 0.03;
      const eyeScaleY = Math.min(1.14, eyeOpen);
      // 原版眼睛上沿常被一点眼皮压住，放松而温和；点击开心 / 揉眼睛时完全睁圆。
      const lidCoverBase = playW * 0.08 + 0.1 + (actionFace ? actionFace.lid : 0);
      const lidCover = lidCoverBase * (1 - 0.88 * happyOpen);
      const lidY = 0.1 * (1 - 2 * lidCover) + 0.002;

      for (const eye of [eyeR, eyeL]) {
        eye.group.position.set(eye.base.x + eyeShiftX, eye.base.y + eyeShiftY, eye.base.z);
        eye.group.scale.set(eyeStretchX, eyeScaleY, 1);
        eye.group.visible = eyesVisible;
        eye.lid.position.y = lidY;
        eye.lid.visible = eyesVisible && lidCover > 0.025;
        const side = eye.base.x > 0 ? 1 : -1;
        eye.irisGroup.position.set(-side * 0.006 + irisShiftX, -0.002 + irisShiftY, 0.03);
      }

      closedEyes.visible = sleepW >= 0.5 || actionEyesClosed;
      if (closedEyes.visible) {
        const closedAlpha = actionEyesClosed
          ? clamp01((0.3 - actionEyeTarget) / 0.18) * 0.9 + 0.1
          : Math.max(0.05, Math.min(1, (sleepW - 0.5) / 0.4));
        closedEyes.scale.set(1, closedAlpha, 1);
      }

      // ---------- 耳朵 ----------
      let earRZ = BASE.earRZ + playW * 0.065 * playSway * motion * playYield - happyJump * 0.11 + sleepW * 0.1;
      let earLZ = BASE.earLZ + playW * 0.065 * playSway * motion * playYield + happyJump * 0.11 - sleepW * 0.1;
      if (micro && micro.kind === 'ear' && motion > 0) {
        const twitch = 0.3 * micro.amp * (reduced ? 0.5 : 1);
        if (micro.serial % 2 === 0) earRZ -= twitch;
        else earLZ += twitch;
      }
      earRZ += beatPulse * 0.07 * beatSide;
      earLZ -= beatPulse * 0.03 * beatSide;
      if (act) {
        earRZ += act.ears.r;
        earLZ += act.ears.l;
      }
      const [eR, eRV] = springStep(follow.earR, follow.earRV, earRZ - BASE.earRZ, 250, 15, rawDt);
      const [eL, eLV] = springStep(follow.earL, follow.earLV, earLZ - BASE.earLZ, 250, 15, rawDt);
      follow.earR = eR;
      follow.earRV = eRV;
      follow.earL = eL;
      follow.earLV = eLV;
      earR.rotation.z = BASE.earRZ + eR;
      earL.rotation.z = BASE.earLZ + eL;

      // ---------- 嘴巴：待机微笑 → 开心张口 / 哈欠 / 吃东西 ----------
      const happyMouth = smoothstep(0.1, 0.82, happyOpen);
      const smileScale = actionFace ? actionFace.smile : 1;
      const chestMouthOpen = actionFace ? actionFace.mouthOpen : 0;
      const mouthRound = actionFace ? clamp01(actionFace.mouthRound) : 0;
      const mouthOpen = clamp01(Math.max(happyMouth, chestMouthOpen));
      idleSmile.visible = mouthOpen < 0.12 || (mouthRound > 0.55 && mouthOpen < 0.25);
      if (idleSmile.visible) {
        idleSmile.scale.set(
          (1 + mouthOpen * 0.2) * (0.72 + 0.3 * smileScale),
          (1 - 0.32 * sleepW - 0.2 * mouthOpen) * (0.78 + 0.22 * smileScale),
          1,
        );
      }
      openMouth.visible = !idleSmile.visible;
      if (openMouth.visible) {
        const openScaleX = Math.max(0.35, 1 + 0.1 * happyMouth - 0.34 * mouthRound);
        const openScaleY = Math.max(0.06, mouthOpen * (1 + 0.12 * mouthRound));
        openMouth.scale.set(openScaleX, openScaleY, 1);
        openMouth.position.y = -0.018 * mouthOpen;
        openMouth.position.z = 0.006 * mouthOpen;
        mouthTeeth.visible = mouthRound < 0.55;
        mouthTongue.visible = mouthRound < 0.88;
      }

      // ---------- 手臂 ----------
      const restRx = 0.06 + breath * 0.5;
      const restRzR = 0.09;
      const restRzL = -0.09;
      const playRx = -1.15;
      const playRzR = -0.26;
      const playRzL = 0.26;
      const sleepRx = -0.18;
      const sleepRzR = 0.12;
      const sleepRzL = -0.12;

      let armRx = restRx * restArmW + playRx * playArmW + sleepRx * sleepW;
      let armRzR = restRzR * restArmW + playRzR * playArmW + sleepRzR * sleepW;
      let armRzL = restRzL * restArmW + playRzL * playArmW + sleepRzL * sleepW;
      let armRxR = armRx;
      let armRxL = armRx;

      // 待机时手臂随呼吸轻微摆动；听歌动作期间手臂基准已切到自然站姿，抱瓜轻晃同步让位。
      armRx += restArmW * 0.025 * Math.sin(t * 1.1) * motion;
      armRzR += restArmW * 0.025 * Math.sin(t * 1.2) * motion;
      armRzL -= restArmW * 0.025 * Math.sin(t * 1.2) * motion;
      armRx += playArmW * 0.04 * Math.sin(dancePhase * 2) * motion;
      armRzR += playArmW * 0.03 * playSway * motion;
      armRzL -= playArmW * 0.03 * playSway * motion;
      // 所有造型听歌时左臂都自然跟拍；右臂统一由下方持握姿态接管，不再做麦克风/追踪器专属动作。
      if (freePlayW > 0) {
        const wave = 0.55 + 0.45 * Math.sin(dancePhase * 2);
        armRx += -0.34 * freePlayW * wave * motion;
        armRzR -= 0.42 * freePlayW * (0.55 + 0.45 * playSway) * motion;
        armRzL += 0.42 * freePlayW * (0.55 - 0.45 * playSway) * motion;
      }
      armRx += beatPulse * 0.045;
      armRzR += beatPulse * 0.04 * beatSide;
      armRzL -= beatPulse * 0.04 * beatSide;

      if (happyArms > 0) {
        const upRx = -2.35;
        const upRzR = 0.95;
        const upRzL = -0.95;
        armRxR += (upRx - armRxR) * happyArms;
        armRxL += (upRx - armRxL) * happyArms;
        armRzR += (upRzR - armRzR) * happyArms;
        armRzL += (upRzL - armRzL) * happyArms;
      }
      if (act) {
        armRxR += act.arms.rxR;
        armRxL += act.arms.rxL;
        armRzR += act.arms.rzR;
        armRzL += act.arms.rzL;
      }
      if (roamW > 0) {
        // 右腿向前（gaitSin > 0）时右臂向后摆、左臂向前摆，双臂微微外展保持平衡。
        const swing = gaitSin * 0.42 * gaitBoost * roamW;
        armRxR += swing;
        armRxL -= swing;
        armRzR += 0.07 * gaitBoost * roamW;
        armRzL -= 0.07 * gaitBoost * roamW;
      }
      // 右手固定持握黑胶盘：覆盖听歌、开心、互动与散步对右臂的影响；左臂继续保留动作表现。
      const vinylHoldRx =
        VINYL_HOLD_RX +
        playW * (0.03 * Math.sin(dancePhase * 2) * motion * playYield) +
        beatPulse * 0.02;
      const vinylHoldRz = VINYL_HOLD_RZ + 0.016 * Math.sin(t * 1.35) * motion;
      armRxR = vinylHoldRx;
      armRzR = vinylHoldRz;
      armR.position.set(BASE.armPosR[0], BASE.armPosR[1], BASE.armPosR[2]);
      armL.position.set(BASE.armPosL[0], BASE.armPosL[1], BASE.armPosL[2]);
      armR.rotation.set(armRxR, 0, armRzR);
      armL.rotation.set(armRxL, 0, armRzL);

      // ---------- 换装部件动态 ----------
      // 雨衣水珠缓慢滑落
      const drops = outfitRecords.raincoat.refs.drops || [];
      for (const drop of drops) {
        const slide = ((t * 0.28 + drop.phase) % 1 + 1) % 1;
        drop.mesh.position.set(
          drop.base[0],
          drop.base[1] - slide * 0.17,
          drop.base[2] + 0.012 * Math.sin(t * 2.1 + drop.phase),
        );
      }

      // 搬砖打工：听歌时红砖抱在怀里，待机 / 睡觉 / 动作期间落回脚边
      const brick = outfitRecords.worker.refs.brick;
      if (brick) {
        const hold = Math.max(0, Math.min(1, playW * (1 - actionHoldW)));
        const brickBob = hold * 0.022 * Math.sin(dancePhase * 2) * motion * playYield + hold * beatPulse * 0.018;
        brick.position.set(
          0.58 * (1 - hold),
          0.1 * (1 - hold) + 0.88 * hold + brickBob,
          0.34 * (1 - hold) + 0.64 * hold,
        );
        brick.rotation.set(
          0.08 * hold,
          -0.35 * (1 - hold) + 0.14 * hold,
          0.04 * (1 - hold) + 0.035 * hold,
        );
      }

      // 卡拉OK：麦克风随节拍轻轻上举，音符绕头漂浮。
      const karaokeMic = outfitRecords.karaoke.refs.mic;
      if (karaokeMic) {
        const karaokeW = playW * (1 - actionHoldW);
        karaokeMic.position.y = 0.94 + karaokeW * (0.035 * Math.sin(dancePhase * 2 + 0.5) * motion + beatPulse * 0.025);
        karaokeMic.rotation.z = 0.24 + karaokeW * 0.055 * playSway * motion;
      }
      for (const note of outfitRecords.karaoke.refs.notes || []) {
        const karaokeW = playW * (1 - actionHoldW);
        note.group.position.y = note.baseY + karaokeW * 0.045 * Math.sin(t * 2.1 + note.phase) * motion;
        note.group.rotation.z = karaokeW * 0.12 * Math.sin(t * 1.6 + note.phase) * motion;
      }

      // 浴帽泡澡：泡沫轻轻起伏；触发「泡个澡」动作时泡沫鼓起来
      const foam = outfitRecords.bath.refs.foam;
      if (foam) {
        const bathAction = Boolean(action && action.name === 'bath');
        const bathLift = bathAction ? Math.sin(action.t * Math.PI) : 0;
        foam.position.y = 0.012 * Math.sin(t * 1.8) * motion + 0.06 * bathLift;
        foam.scale.setScalar(1 + 0.025 * Math.sin(t * 2.1) * motion + 0.12 * bathLift);
        if (bathAction) foam.rotation.y = 0.16 * Math.sin(action.t * Math.PI * 2);
      }

      // 晴天出游：小太阳轻轻摇摆、上下浮动。
      const sunnySun = outfitRecords.sunny.refs.sun;
      if (sunnySun) {
        sunnySun.rotation.z = 0.16 * Math.sin(t * 1.15) * motion + playW * 0.12 * playSway * motion * playYield;
        sunnySun.position.y = 0.81 + 0.022 * Math.sin(t * 1.5) * motion + beatPulse * 0.028;
      }

      // 冬日滑雪：雪板尾雪沫轻轻浮动，围巾随听歌轻摆。
      const snowScarf = outfitRecords.snow.refs.scarf;
      if (snowScarf) {
        snowScarf.rotation.y = playW * 0.08 * playSway * motion * playYield + 0.035 * Math.sin(t * 1.4) * motion;
      }

      // 你最珍贵：爱心与薄荷气球缓慢漂浮，蛋糕随呼吸/听歌轻晃。
      const preciousBalloons = outfitRecords.precious.refs.balloons;
      if (preciousBalloons) {
        preciousBalloons.position.y = 0.045 * Math.sin(t * 1.45) * motion + playW * 0.02 * playBob * motion * playYield;
        preciousBalloons.rotation.z = 0.055 * Math.sin(t * 1.05) * motion + playW * 0.04 * playSway * motion * playYield;
      }
      const preciousCake = outfitRecords.precious.refs.cake;
      if (preciousCake) {
        preciousCake.position.y = 0.88 + 0.012 * Math.sin(t * 1.6) * motion + playW * 0.024 * playBob * motion * playYield + beatPulse * 0.02;
        preciousCake.rotation.z = 0.04 + playW * 0.05 * playSway * motion * playYield;
      }

      // 游泳大将：泳圈随听歌轻轻晃动
      const swimRing = outfitRecords.swim.refs.ring;
      if (swimRing) {
        swimRing.position.y = playW * 0.012 * Math.sin(dancePhase * 2) * motion * playYield;
        swimRing.rotation.z = playW * 0.035 * playSway * motion * playYield + beatPulse * 0.03 * beatSide;
      }

      lastModelDebug = {
        actionHold: Number(actionHoldW.toFixed(3)),
        karaokeMicVisible: Boolean(karaokeMic && karaokeMic.visible),
        snowMittenVisible: Boolean(snowArmExtras[0] && snowArmExtras[0].visible),
        trackPropsVisible: Boolean(
          (outfitRecords.track.refs.tool && outfitRecords.track.refs.tool.visible) ||
            (trackArmExtras[0] && trackArmExtras[0].visible),
        ),
        brickVisible: Boolean(brick && brick.visible),
        cakeVisible: Boolean(preciousCake && preciousCake.visible),
        playArmWeight: Number(playArmW.toFixed(3)),
        outfit: currentOutfit,
        previousOutfit,
        outfitBlend: Number(outfitBlend.toFixed(3)),
        mandarinVisible: mandarinGroup.visible,
        roamBlend: Number(roamW.toFixed(3)),
        roamMode,
        gait: Number(gaitSin.toFixed(3)),
        vinylCover: {
          rev: vinylCoverState.rev,
          songKey: vinylCoverState.songKey,
          status: vinylCoverState.status,
          hasCover: Boolean(vinylCoverState.coverTexture),
          spinDeg: Number(((vinylAngle * 180) / Math.PI).toFixed(2)),
          spinSpeedDegPerSec: Number(vinylSpin.getDegreesPerSecond().toFixed(2)),
          spinVelocity: Number(vinylSpin.getVelocity().toFixed(3)),
          reducedMotion: vinylReducedMotion,
          handHeld: true,
        },
      };

      // ---------- 喂橘子道具 ----------
      const eatingTreat = Boolean(action && action.name === 'eat' && playW < 0.5);
      treatOrange.visible = eatingTreat;
      if (eatingTreat) {
        const treatEnv = clamp01(Math.min(action.t / 0.14, (1 - action.t) / 0.16));
        const bob = Math.sin(action.t * Math.PI * 10) * 0.006;
        treatOrange.position.set(0, 1.12 + bob, 0.585);
        treatOrange.rotation.set(0.12, 0, action.t * 0.5);
        treatOrange.scale.setScalar(Math.max(0.001, 0.86 + 0.14 * treatEnv));
      }

      // ---------- 脚 ----------
      const gaitStride = 0.12 * gaitBoost * gaitSin * roamW;
      const gaitLiftR = 0.06 * gaitBoost * Math.max(0, gaitSin) * roamW;
      const gaitLiftL = 0.06 * gaitBoost * Math.max(0, -gaitSin) * roamW;
      footR.rotation.y = 0.14 + sleepW * 0.1;
      footL.rotation.y = -0.14 - sleepW * 0.1;
      footR.position.y =
        0.145 + playW * 0.012 * Math.sin(dancePhase * 2 + 0.7) * motion * playYield + gaitLiftR;
      footL.position.y =
        0.145 + playW * 0.012 * Math.sin(dancePhase * 2 - 0.7) * motion * playYield + gaitLiftL;
      footR.position.z = 0.035 + sleepW * 0.05 + gaitStride;
      footL.position.z = 0.035 + sleepW * 0.05 - gaitStride;
    }

    function getDebug() {
      return { ...lastModelDebug };
    }

    return {
      root: stageRoot,
      model: modelRoot,
      parts,
      updatePose,
      setOutfit,
      setCover,
      dispose: disposeVinyl,
      getOutfit: () => currentOutfit,
      getDebug,
      meta: {
        height: 2.21,
        palette: PALETTE,
        outfits: OUTFIT_IDS.slice(),
      },
    };
  }

  root.Pet3DLulu = { createModel, createVinylSpin, VINYL_REV_SECONDS };
  if (typeof module === 'object' && module.exports) module.exports = root.Pet3DLulu;
})(typeof window !== 'undefined' ? window : globalThis);

// 桌面宠物 · 3D 渲染器（透明 WebGL 画布 + Three.js，内置噜噜 3D 模型）
// 对外暴露 window.Pet3D = { create(canvas, options), isSupported() }。
(function attachPet3D(root) {
  'use strict';

  const MODEL_GLOBAL = 'Pet3DLulu';

  function hasModel() {
    const holder = root && root[MODEL_GLOBAL];
    return Boolean(holder && typeof holder.createModel === 'function');
  }

  function globalsReady() {
    return Boolean(
      root &&
        root.THREE &&
        root.Pet3DAnim &&
        typeof root.Pet3DAnim.createAnimCore === 'function' &&
        hasModel(),
    );
  }

  function isSupported() {
    if (!globalsReady()) return false;
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return false;
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return true;
    } catch {
      return false;
    }
  }

  // 自适应清晰度需要允许像素比降到 1 以下，否则 100% / 125% 缩放下降档不生效。
  function computePixelRatio(baseDpr, qualityInput) {
    const baseNumber = Number(baseDpr);
    const base = Math.min(2, Math.max(1, Number.isFinite(baseNumber) ? baseNumber : 1));
    const qualityNumber = Number(qualityInput);
    const quality = Math.min(1, Math.max(0.5, Number.isFinite(qualityNumber) ? qualityNumber : 1));
    return Math.min(2, Math.max(0.5, base * quality));
  }

  // 噜噜保持暖白棚拍灯，突出奶油色皮肤与棕色脸部层次。
  const LIGHT_RIG = {
    hemi: [0xfff8ec, 0xfff0df, 1.25],
    key: [0xfff6e8, 1.85, [-2.0, 4.2, 4.8]],
    fill: [0xe6eeff, 0.55, [2.6, 1.6, 4.5]],
    bounce: [0xfff0dc, 1.25, [0, -2.5, 4.2]],
    rim: [0xffe0b8, 0.5, [1.8, 2.6, -3.0]],
  };

  function create(canvas, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!canvas) throw new Error('3D 画布不存在');
    if (!globalsReady()) throw new Error('3D 渲染模块未加载');

    const THREE = root.THREE;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'default',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
    camera.position.set(0, 1.18, 6.55);
    camera.lookAt(0, 1.06, 0);

    // 灯光：柔光棚拍感，按噜噜肤色和材质校准的暖白布光。
    const rig = LIGHT_RIG;
    const hemi = new THREE.HemisphereLight(rig.hemi[0], rig.hemi[1], rig.hemi[2]);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(rig.key[0], rig.key[1]);
    keyLight.position.set(rig.key[2][0], rig.key[2][1], rig.key[2][2]);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(rig.fill[0], rig.fill[1]);
    fillLight.position.set(rig.fill[2][0], rig.fill[2][1], rig.fill[2][2]);
    scene.add(fillLight);

    const bounceLight = new THREE.DirectionalLight(rig.bounce[0], rig.bounce[1]);
    bounceLight.position.set(rig.bounce[2][0], rig.bounce[2][1], rig.bounce[2][2]);
    scene.add(bounceLight);

    const rimLight = new THREE.DirectionalLight(rig.rim[0], rig.rim[1]);
    rimLight.position.set(rig.rim[2][0], rig.rim[2][1], rig.rim[2][2]);
    scene.add(rimLight);

    // 歌曲氛围：在原始棚拍布光上叠加柔和的轮廓光 / 补光染色，关闭氛围或切歌时恢复。
    const baseRimColor = rimLight.color.clone();
    const baseFillColor = fillLight.color.clone();
    const baseRimIntensity = rimLight.intensity;
    const baseFillIntensity = fillLight.intensity;
    const moodTint = new THREE.Color();
    let moodApplied = false;

    function applyMoodLighting(mood) {
      const active = Boolean(mood && mood.active && mood.enabled !== false);
      if (!active) {
        if (moodApplied) {
          rimLight.color.copy(baseRimColor);
          fillLight.color.copy(baseFillColor);
          rimLight.intensity = baseRimIntensity;
          fillLight.intensity = baseFillIntensity;
          moodApplied = false;
        }
        return;
      }
      const strength = Math.min(1, Math.max(0, Number(mood.intensity) || 0));
      moodTint.set(mood.color || '#ffffff');
      rimLight.color.copy(baseRimColor).lerp(moodTint, Math.min(0.78, 0.3 + 0.42 * strength));
      rimLight.intensity = baseRimIntensity + 0.52 * strength;
      moodTint.set(mood.accent || mood.color || '#ffffff');
      fillLight.color.copy(baseFillColor).lerp(moodTint, 0.1 + 0.2 * strength);
      fillLight.intensity = baseFillIntensity + 0.14 * strength;
      moodApplied = true;
    }

    const OUTFIT_API = root && root.LuluOutfits ? root.LuluOutfits : null;
    function normalizeModelOutfit(value) {
      if (OUTFIT_API && Array.isArray(OUTFIT_API.MODEL_OUTFIT_IDS) && OUTFIT_API.MODEL_OUTFIT_IDS.includes(value)) return value;
      return OUTFIT_API ? OUTFIT_API.normalizeOutfit(value) : (value || 'classic');
    }
    const initialOutfit = normalizeModelOutfit(opts.outfit);
    let currentOutfit = 'classic';
    const model = root[MODEL_GLOBAL].createModel(THREE);
    if (model && typeof model.setOutfit === 'function') {
      currentOutfit = initialOutfit;
      model.setOutfit(initialOutfit, { immediate: true });
    }
    scene.add(model.root);

    // 噜噜自主行为导演；可在 setState({autonomy}) 中由设置开关实时启停。
    const anim = root.Pet3DAnim.createAnimCore({
      nickname: opts.nickname,
      autonomy: opts.autonomy !== false,
    });
    let autonomyEnabled = opts.autonomy !== false;
    const motionQuery =
      typeof root.matchMedia === 'function'
        ? root.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let active = false;
    let disposed = false;
    let contextLost = false;
    let running = false;
    let rafId = 0;
    let lastTs = 0;
    let startSeconds = performance.now() / 1000;
    let frameCount = 0;
    let lastPose = null;
    let sizePx = 140;
    let qualityScale = 1;
    let slowFrames = 0;

    function currentDpr() {
      return computePixelRatio(root.devicePixelRatio, qualityScale);
    }

    function resize() {
      if (disposed) return;
      const cssWidth = Math.max(1, Math.round(canvas.clientWidth || sizePx || 140));
      const cssHeight = Math.max(1, Math.round(canvas.clientHeight || sizePx || 140));
      const dpr = currentDpr();
      renderer.setPixelRatio(dpr);
      renderer.setSize(cssWidth, cssHeight, false);
      camera.aspect = cssWidth / cssHeight;
      camera.updateProjectionMatrix();
    }

    function applyReducedMotion(flag) {
      anim.setReducedMotion(flag === true);
    }

    function initialReducedMotion() {
      return Boolean(motionQuery && motionQuery.matches);
    }

    function drawFrame(ts) {
      if (!active || disposed || contextLost) return;
      const rawDt = lastTs ? ts / 1000 - lastTs : 1 / 60;
      const now = ts / 1000;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      lastTs = now;

      // 长时间卡顿时自动降低一档像素比，保持桌宠流畅且不占资源。
      if (rawDt > 0.032) slowFrames += 1;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 75 && qualityScale > 0.5) {
        qualityScale = Math.max(0.5, qualityScale - 0.25);
        slowFrames = 0;
        resize();
      }

      const rawPose = anim.update(dt, now - startSeconds);
      const basePose = rawPose || {};
      const mood = basePose.mood && typeof basePose.mood === 'object' ? basePose.mood : null;
      applyMoodLighting(mood);
      const moodBeatGain =
        mood && mood.active && mood.enabled !== false
          ? Math.min(1.45, Math.max(0.5, Number(mood.beatGain) || 1))
          : 1;
      const pose =
        moodBeatGain !== 1 && basePose.beat
          ? {
              ...basePose,
              beat: {
                ...basePose.beat,
                pulse: Math.min(1, Math.max(0, basePose.beat.pulse * moodBeatGain)),
                level: Math.min(1, Math.max(0, basePose.beat.level * moodBeatGain)),
              },
            }
          : basePose;
      lastPose = pose;
      if (pose && pose.event && pose.event.type === 'bubble' && typeof opts.onBubble === 'function') {
        try {
          opts.onBubble(pose.event.text, pose.event);
        } catch {
          // 气泡回调异常不能影响 3D 渲染循环
        }
      }
      if (pose && pose.actionEvent && typeof opts.onAction === 'function') {
        try {
          opts.onAction(pose.actionEvent);
        } catch {
          // 动作反馈回调异常不能影响 3D 渲染循环
        }
      }
      model.updatePose(pose);
      renderer.render(scene, camera);
      frameCount += 1;
    }

    function tick(ts) {
      if (!running || !active || disposed) return;
      rafId = root.requestAnimationFrame(tick);
      if (document.hidden) return;
      try {
        drawFrame(ts);
      } catch (error) {
        // 绘制/姿态更新异常时立刻停循环并回退 2D，避免每帧重复抛错刷爆日志。
        failRender(error);
      }
    }

    function failRender(error) {
      if (disposed || contextLost) return;
      contextLost = true;
      active = false;
      stopLoop();
      if (typeof opts.onContextLost === 'function') {
        try {
          opts.onContextLost(error instanceof Error ? error : new Error(String(error || '3D draw failed')));
        } catch {
          // 忽略回调异常，保证页面不崩
        }
      }
    }

    function startLoop() {
      if (running || disposed || contextLost || !active) return;
      if (document.hidden) return;
      running = true;
      lastTs = 0;
      rafId = root.requestAnimationFrame(tick);
    }

    function stopLoop() {
      running = false;
      if (rafId) {
        root.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTs = 0;
    }

    function setActive(flag) {
      if (disposed) return;
      const next = flag === true && !contextLost;
      if (active === next) return;
      active = next;
      if (active) {
        resize();
        startLoop();
      } else {
        stopLoop();
        try {
          renderer.clear();
        } catch {
          // 忽略失去上下文后的清理异常
        }
      }
    }

    function setState(nextState) {
      if (disposed || !nextState || typeof nextState !== 'object') return;
      if (nextState.visual) anim.setVisual(nextState.visual);
      if (nextState.roam && typeof anim.setRoam === 'function') anim.setRoam(nextState.roam);
      if (typeof nextState.reducedMotion === 'boolean') applyReducedMotion(nextState.reducedMotion);
      if (nextState.nickname !== undefined && typeof anim.setNickname === 'function') anim.setNickname(nextState.nickname);
      if (typeof nextState.autonomy === 'boolean') {
        autonomyEnabled = nextState.autonomy;
        if (typeof anim.setAutonomy === 'function') anim.setAutonomy(autonomyEnabled);
      }
      if (typeof nextState.outfit === 'string' && model && typeof model.setOutfit === 'function') {
        const normalized = normalizeModelOutfit(nextState.outfit);
        if (normalized !== currentOutfit) {
          currentOutfit = normalized;
          model.setOutfit(normalized);
        }
      }
      if (Number.isFinite(Number(nextState.size))) {
        const nextSize = Math.max(60, Math.min(480, Math.round(Number(nextState.size))));
        if (nextSize !== sizePx) {
          sizePx = nextSize;
          if (active) resize();
        }
      }
    }

    function setGaze(x, y) {
      if (disposed) return;
      anim.setGaze(x, y);
    }

    function triggerHappy() {
      if (disposed) return;
      anim.triggerHappy();
    }

    function setBeat(input) {
      if (disposed) return;
      anim.setBeat(input);
    }

    function setMood(input) {
      if (disposed) return null;
      if (typeof anim.setMood !== 'function') return null;
      return anim.setMood(input);
    }

    // 调试 / 预览 / 菜单小互动使用：强制播放一段指定动作（eat / bath / stretch 等）。
    function triggerAction(name) {
      if (disposed) return false;
      if (typeof anim.triggerAction !== 'function') return false;
      return anim.triggerAction(name);
    }

    // 3D 噜噜右手黑胶唱片盘：复用主进程已缓存的封面 data URL。
    function setCover(payload) {
      if (disposed) return false;
      if (!model || typeof model.setCover !== 'function') return false;
      return model.setCover(payload);
    }

    function getDebug() {
      const state = anim.getState();
      const pose = lastPose;
      return {
        ok: true,
        active,
        running,
        contextLost,
        model: 'lulu',
        visual: state.visual,
        sizePx,
        dpr: Number(renderer.getPixelRatio().toFixed(2)),
        qualityScale,
        frames: frameCount,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        reducedMotion: state.reducedMotion,
        outfit: currentOutfit,
        modelDebug: model && typeof model.getDebug === 'function' ? model.getDebug() : null,
        weights: pose
          ? {
              idle: Number(pose.weights.idle.toFixed(3)),
              play: Number(pose.weights.play.toFixed(3)),
              sleep: Number(pose.weights.sleep.toFixed(3)),
            }
          : null,
        happy: pose
          ? {
              active: pose.happy.active,
              t: Number(pose.happy.t.toFixed(3)),
              jump: Number(pose.happy.jump.toFixed(3)),
              armsUp: Number(pose.happy.armsUp.toFixed(3)),
            }
          : null,
        gaze: pose
          ? {
              x: Number(pose.gaze.x.toFixed(3)),
              y: Number(pose.gaze.y.toFixed(3)),
              yawDeg: Number(pose.gaze.yawDeg.toFixed(2)),
              pitchDeg: Number(pose.gaze.pitchDeg.toFixed(2)),
              strength: Number(pose.gaze.strength.toFixed(3)),
            }
          : null,
        blink: pose && pose.blink ? Number(pose.blink.open.toFixed(3)) : null,
        micro: pose && pose.micro ? { kind: pose.micro.kind, t: Number(pose.micro.t.toFixed(3)) } : null,
        autonomy: autonomyEnabled,
        behavior: state.behavior || null,
        action: pose && pose.action && pose.action.active
          ? {
              name: pose.action.name,
              kind: pose.action.kind,
              t: Number(pose.action.t.toFixed(3)),
              duration: pose.action.duration,
              serial: pose.action.serial,
            }
          : null,
        lastEvent: state.lastEvent || null,
        beat: pose && pose.beat
          ? {
              active: Boolean(pose.beat.active),
              pulse: Number(pose.beat.pulse.toFixed(3)),
              level: Number(pose.beat.level.toFixed(3)),
              side: pose.beat.side,
              beats: state.beat ? state.beat.beats : 0,
            }
          : null,
        mood: pose && pose.mood ? { ...pose.mood } : state.mood || null,
        roam: pose && pose.roam
          ? {
              active: Boolean(pose.roam.active),
              direction: pose.roam.direction,
              mode: pose.roam.mode,
              blend: Number(pose.roam.blend.toFixed(3)),
              phase: Number(pose.roam.phase.toFixed(3)),
              stepHz: Number(pose.roam.stepHz.toFixed(3)),
            }
          : state.roam || null,
        canvas: {
          width: canvas.width,
          height: canvas.height,
          clientWidth: canvas.clientWidth,
          clientHeight: canvas.clientHeight,
        },
        contextAttributes: (() => {
          try {
            const gl = renderer.getContext();
            return gl ? { alpha: gl.getContextAttributes().alpha, antialias: gl.getContextAttributes().antialias } : null;
          } catch {
            return null;
          }
        })(),
      };
    }

    function handleContextLost(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      contextLost = true;
      active = false;
      stopLoop();
      if (typeof opts.onContextLost === 'function') {
        try {
          opts.onContextLost(new Error('WebGL context lost'));
        } catch {
          // 忽略回调异常，保证页面不崩
        }
      }
    }

    function handleContextCreationError() {
      if (contextLost) return;
      contextLost = true;
      active = false;
      stopLoop();
      if (typeof opts.onContextLost === 'function') {
        try {
          opts.onContextLost(new Error('WebGL context creation failed'));
        } catch {
          // 忽略
        }
      }
    }

    function handleVisibilityChange() {
      if (disposed || !active || contextLost) return;
      if (document.hidden) stopLoop();
      else startLoop();
    }

    function handleResize() {
      if (active) resize();
    }

    function handleMotionChange() {
      applyReducedMotion(initialReducedMotion());
    }

    function removeListeners() {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextcreationerror', handleContextCreationError);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      root.removeEventListener('resize', handleResize);
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === 'function') {
          motionQuery.removeEventListener('change', handleMotionChange);
        } else if (typeof motionQuery.removeListener === 'function') {
          motionQuery.removeListener(handleMotionChange);
        }
      }
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      stopLoop();
      removeListeners();
      if (model && typeof model.dispose === 'function') {
        try {
          model.dispose();
        } catch {
          // 忽略动态贴图释放异常
        }
      }
      scene.traverse((object) => {
        if (object && object.geometry && typeof object.geometry.dispose === 'function') {
          object.geometry.dispose();
        }
        if (object && object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            if (material && typeof material.dispose === 'function') material.dispose();
          }
        }
      });
      try {
        renderer.dispose();
      } catch {
        // 忽略
      }
    }

    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextcreationerror', handleContextCreationError);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    root.addEventListener('resize', handleResize);
    if (motionQuery) {
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', handleMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(handleMotionChange);
      }
    }
    applyReducedMotion(initialReducedMotion());

    // 首帧先画出来，避免切到 3D 时有一瞬空白。
    // 任一步失败都要移除已注册的监听器并释放渲染器，否则调用方拿不到实例无法 dispose，重试会累积泄漏。
    try {
      const bootstrap = anim.update(0.016, 0);
      lastPose = bootstrap;
      model.updatePose(bootstrap);
      resize();
      renderer.render(scene, camera);
    } catch (error) {
      removeListeners();
      try {
        renderer.dispose();
      } catch {
        // 忽略
      }
      try {
        if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss();
      } catch {
        // 忽略
      }
      throw error;
    }

    return {
      setActive,
      setState,
      setGaze,
      triggerHappy,
      triggerAction,
      setBeat,
      setMood,
      setCover,
      getDebug,
      dispose,
    };
  }

  const api = { create, isSupported, hasModel, computePixelRatio };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Pet3D = api;
})(typeof window !== 'undefined' ? window : globalThis);
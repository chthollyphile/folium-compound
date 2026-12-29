'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const { createVinylSpin, VINYL_REV_SECONDS } = require('../pet3d/lulu-model.js');

test('3D 黑胶唱片与迷你播放器同节奏：18 秒/圈、顺时针，暂停定格且继续播放不重置', () => {
  assert.equal(VINYL_REV_SECONDS, 18);
  const spin = createVinylSpin();
  const dt = 1 / 60;

  // 播放 1 秒后达到稳态，角速度为 -20°/s（顺时针）。
  for (let i = 0; i < 180; i += 1) spin.step(dt, 1);
  assert.ok(Math.abs(spin.getVelocity() - 1) < 1e-6, '播放时旋转权重应收敛到 1');
  assert.ok(Math.abs(spin.getDegreesPerSecond() + 20) < 1e-6, '稳态应顺时针 20°/s');
  const startAngle = spin.getAngle();
  for (let i = 0; i < 60 * 18; i += 1) spin.step(dt, 1);
  const fullTurnDeg = Math.abs(((spin.getAngle() - startAngle) * 180) / Math.PI);
  assert.ok(Math.abs(fullTurnDeg - 360) < 0.1, `18 秒应转满一圈，实际 ${fullTurnDeg}`);

  // 暂停：减速到 0 后角度完全定格；继续播放从原位继续，不回到 0。
  for (let i = 0; i < 60 * 1.5; i += 1) spin.step(dt, 0);
  assert.equal(spin.getVelocity(), 0, '暂停后旋转权重应归零');
  const frozen = spin.getAngle();
  for (let i = 0; i < 120; i += 1) spin.step(dt, 0);
  assert.equal(spin.getAngle(), frozen, '暂停期间角度必须完全定格');

  for (let i = 0; i < 20; i += 1) spin.step(dt, 1);
  assert.ok(spin.getAngle() < frozen, '继续播放应保持顺时针且从暂停角度继续');
  assert.ok(spin.getAngle() - frozen > -0.2, '恢复播放不应跳变回 0');
});

test('黑胶封面链路：主进程复用封面缓存并经 preload 推给桌宠，切歌/停止先清空', () => {
  const main = read('main.cjs') + '\n' + read('main/cover-sync.cjs');
  for (const token of [
    'petPlaybackCoverLastSentKey',
    'function buildPetCoverPayload(snapshot)',
    'function pushPlaybackCoverToPet(snapshot)',
    'function syncPlaybackCover(snapshot)',
    'sendToPet(\'desktop-pet:cover\', payload)',
    'ipcMain.handle(\'desktop-pet:get-cover\', onIpcGetCover)',
    'ipcMain.removeHandler(\'desktop-pet:get-cover\')',
    'petPlaybackCoverLastSentKey = \'\'',
    'cover: belongs ? playbackControlsCover.dataUrl : \'\'',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少桌宠封面链路 ${token}`);
  }
  assert.match(
    main,
    /syncPlaybackCover\(state\.snapshot\);[\s\S]*?sendToPet\('desktop-pet:state', state\)/,
    '广播前应先同步封面，且不依赖迷你播放器窗口是否已加载',
  );

  const preload = read('preload.cjs');
  for (const token of ['desktop-pet:get-cover', 'desktop-pet:cover', 'onCover', 'getCover']) {
    assert.ok(preload.includes(token), `preload.cjs 缺少桌宠封面接口 ${token}`);
  }

  const pet = read('pet.js');
  for (const token of [
    'playbackCover:',
    'onCover',
    'getCover',
    'normalizePlaybackCover',
    'applyPlaybackCover',
    'pushPlaybackCoverTo3D',
    'instance.setCover',
    'pushPlaybackCoverTo3D();',
    '__petCoverDebug',
  ]) {
    assert.ok(pet.includes(token), `pet.js 缺少桌宠封面接线 ${token}`);
  }
});

test('3D 噜噜固定右手持整圆封面盘：圆形铺满、无黑边、隐藏全部原手持道具、暂停/切歌与释放安全', () => {
  const model = read('pet3d/lulu-model.js');
  for (const token of [
    'const VINYL_REV_SECONDS = 18;',
    'function createVinylSpin',
    'new THREE.CircleGeometry(VINYL_RADIUS, 96)',
    'drawVinylPlaceholderLabel',
    'coverTexture',
    'vinylCoverMaterial.map = texture',
    'vinylCoverMaterial.map = vinylFallbackTexture',
    'parts.vinylCover = vinylCover',
    'const vinylPlayW = reduced ? 0 : playW;',
    'vinylSpin.step(rawDt, vinylPlayW)',
    'vinylReducedMotion = reduced',
    'reducedMotion: vinylReducedMotion',
    'vinylPivot.rotation.z = vinylAngle',
    'hiddenHandProps',
    'outfitRecords.worker.refs.brick',
    'outfitRecords.karaoke.refs.mic',
    'outfitRecords.track.refs.tool',
    'outfitRecords.precious.refs.cake',
    'armRxR = vinylHoldRx',
    'disposeVinyl',
    'setCover,',
    'dispose: disposeVinyl',
  ]) {
    assert.ok(model.includes(token), `lulu-model.js 缺少黑胶实现 ${token}`);
  }
  assert.ok(!/new THREE\.CylinderGeometry\(VINYL_RADIUS/.test(model), '不应再有黑色黑胶圆柱盘体或黑边');
  for (const removed of ['vinyl-label-edge', 'vinyl-label-rim', 'vinyl-spindle-hole', 'vinyl-fixed-glare', 'vinyl-body', 'vinyl-face']) {
    assert.ok(!model.includes(removed), `整圆封面盘不应残留旧黑胶部件 ${removed}`);
  }
  assert.match(model, /addMesh\(vinylPivot, new THREE\.CircleGeometry\(VINYL_RADIUS, 96\), vinylCoverMaterial/, '封面盘应使用与盘面同半径的整圆，不再留中心小贴纸');
  assert.ok(!/ctx\.arc\(half, half, size \* 0\.43/.test(model), '无封面占位也不应绘制外圈描边');
  assert.ok(!/currentOutfit === 'karaoke' && playW > 0\.001/.test(model), '卡拉OK不应再抢右手举麦克风');
  assert.ok(!/currentOutfit === 'track' && \(idleW/.test(model), '快乐追踪不应再抢双手举原道具');
  assert.ok(!model.includes('THREE.RingGeometry'), '本地 Three 构建不含 RingGeometry，必须用已打包的几何体实现');
  assert.ok(!/=\s*new THREE\.TextureLoader/.test(model), '不得实例化不存在的 THREE.TextureLoader');
  assert.match(model, /image\.onload = \(\) => \{[\s\S]*?new THREE\.CanvasTexture\(canvas\)/, '封面应通过 Image 解码后转为 CanvasTexture');
  assert.match(
    model,
    /const hiddenHandProps = \[[\s\S]*?outfitRecords\.track\.refs\.tool,[\s\S]*?outfitRecords\.precious\.refs\.cake,[\s\S]*?\];/,
    '应集中隐藏全部原手持道具',
  );
  assert.match(model, /for \(const prop of hiddenHandProps\) \{\s*if \(prop\) prop\.visible = false;/, '原手持道具每帧保持隐藏');
  assert.match(model, /seq !== vinylCoverState\.seq[\s\S]*?disposeTexture\(texture\)/, '迟到的旧封面贴图应被丢弃并释放');
  assert.match(model, /if \(vinylDisposed \|\| seq !== vinylCoverState\.seq\) \{\s*disposeTexture\(texture\);/, '销毁/切歌后旧封面异步完成不得覆盖当前贴图');

  const pet3d = read('pet3d/pet3d.js');
  assert.ok(pet3d.includes('function setCover(payload)'), 'pet3d 应暴露 setCover');
  assert.ok(pet3d.includes('function setCover(payload)') && pet3d.includes('model.setCover(payload)'), '3D 噜噜接收封面');
  assert.ok(!pet3d.includes('modelId'), '渲染器不再按 modelId 分支，只保留 3D 噜噜');
  assert.match(pet3d, /if \(model && typeof model\.dispose === 'function'\)[\s\S]*?model\.dispose\(\)/, '3D 销毁时应释放封面贴图');
});

test('不重启 Folia 连续启停两次：desktop-pet:get-cover 每次都能重新注册并读取当前封面', async () => {
  const os = require('node:os');
  const Module = require('node:module');
  const { EventEmitter } = require('node:events');
  const coverLib = require('../lib/cover-art.cjs');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-reload-cover-'));
  const originalLoad = Module._load;
  try {
    const coverUrl = 'https://p1.music.126.net/reload-cover.jpg';
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const seed = new coverLib.CoverArtService({
      cacheDir: path.join(dataDir, coverLib.CACHE_DIR_NAME),
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => '',
        arrayBuffer: async () => jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength),
      }),
    });
    const seeded = await seed.resolve({ coverUrl });
    assert.ok(seeded && seeded.dataUrl.startsWith('data:image/jpeg;base64,'), '测试前应已写入封面缓存');

    const handlers = new Map();
    const ipcMain = {
      handle(channel, listener) {
        if (handlers.has(channel)) {
          throw new Error(`Attempted to register a second handler for '${channel}'`);
        }
        handlers.set(channel, listener);
      },
      removeHandler(channel) {
        handlers.delete(channel);
      },
      on() {},
      removeListener() {},
    };

    class FakeWebContents extends EventEmitter {
      constructor() {
        super();
        this.messages = [];
      }
      send(channel, payload) {
        this.messages.push({ channel, payload });
      }
      isLoading() {
        return false;
      }
      isDestroyed() {
        return false;
      }
      reload() {}
      setWindowOpenHandler() {}
    }

    const windows = [];
    class FakeBrowserWindow extends EventEmitter {
      constructor(options = {}) {
        super();
        this.options = options;
        this.bounds = {
          x: Number(options.x) || 0,
          y: Number(options.y) || 0,
          width: Number(options.width) || 360,
          height: Number(options.height) || 360,
        };
        this.webContents = new FakeWebContents();
        this.destroyed = false;
        this.visible = Boolean(options.show);
        windows.push(this);
      }
      static getAllWindows() {
        return windows.filter((win) => !win.destroyed);
      }
      isDestroyed() {
        return this.destroyed;
      }
      destroy() {
        this.destroyed = true;
      }
      getBounds() {
        return { ...this.bounds };
      }
      setBounds(next) {
        this.bounds = { ...this.bounds, ...next };
      }
      isVisible() {
        return this.visible;
      }
      showInactive() {
        this.visible = true;
      }
      show() {
        this.visible = true;
      }
      hide() {
        this.visible = false;
      }
      setIgnoreMouseEvents() {}
      setAlwaysOnTop() {}
      setVisibleOnAllWorkspaces() {}
      setMenuBarVisibility() {}
      setMenu() {}
      focus() {}
      moveTop() {}
      setPosition() {}
      setSize() {}
      isMinimized() {
        return false;
      }
      restore() {}
      loadFile() {
        return Promise.resolve();
      }
      loadURL() {
        return Promise.resolve();
      }
    }

    const display = {
      id: 1,
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      scaleFactor: 1,
    };
    const electronMock = {
      app: Object.assign(new EventEmitter(), { isPackaged: false }),
      BrowserWindow: FakeBrowserWindow,
      Menu: {
        buildFromTemplate: () => ({ popup() {}, closePopup() {} }),
        setApplicationMenu() {},
      },
      ipcMain,
      screen: {
        getAllDisplays: () => [display],
        getPrimaryDisplay: () => display,
        getDisplayMatching: () => display,
        getCursorScreenPoint: () => ({ x: 100, y: 100 }),
      },
      dialog: {
        showSaveDialog: async () => ({ canceled: true }),
        showMessageBox: async () => ({ response: 0 }),
      },
      shell: { openExternal: async () => {} },
    };
    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === 'electron') return electronMock;
      return originalLoad.apply(this, arguments);
    };
    const activate = require('../main.cjs');
    const snapshot = {
      state: 'playing',
      position: 1,
      duration: 10,
      song: {
        id: '190233',
        name: '重新启用测试',
        artists: [{ name: '歌手' }],
        source: 'netease',
        coverUrl,
      },
      lines: [],
    };

    const runCycle = async () => {
      const startIndex = windows.length;
      const disposeCallbacks = [];
      const api = {
        storage: { paths: { data: dataDir } },
        log: { info() {}, warn() {}, error() {}, debug() {} },
        runtime: { getPlaybackSnapshot: () => snapshot },
        rpc: { send() {}, handle() {} },
        onDispose(callback) {
          disposeCallbacks.push(callback);
        },
      };
      activate(api);
      await new Promise((resolve) => setImmediate(resolve));
      const petWindow = windows.slice(startIndex).find((win) => !win.destroyed);
      assert.ok(petWindow, '启用后应创建桌宠窗口');
      // 模拟 Folia 页面加载完成：ready-to-show 触发状态广播与封面同步。
      petWindow.emit('ready-to-show');
      const getCover = handlers.get('desktop-pet:get-cover');
      assert.equal(typeof getCover, 'function', '启用后应注册 desktop-pet:get-cover');
      const payload = getCover({ sender: petWindow.webContents });
      assert.ok(
        payload && String(payload.cover || '').startsWith('data:image/jpeg;base64,'),
        'desktop-pet:get-cover 应能读到当前歌曲封面',
      );
      for (const callback of disposeCallbacks) callback();
      assert.equal(handlers.has('desktop-pet:get-cover'), false, '停用后应移除 desktop-pet:get-cover');
    };

    await runCycle();
    await runCycle();
  } finally {
    Module._load = originalLoad;
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
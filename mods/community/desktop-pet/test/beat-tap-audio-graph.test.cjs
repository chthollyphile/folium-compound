'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const clientUrl = pathToFileURL(path.join(root, 'client.mjs')).href;
let importSeq = 0;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class FakeAudioNode {
  constructor(ctx, props = {}) {
    this.context = ctx;
    Object.assign(this, props);
    this.outgoing = new Set();
  }

  connect(dest) {
    this.outgoing.add(dest);
    return dest;
  }

  disconnect(...args) {
    if (!args.length || typeof args[0] === 'number') {
      this.outgoing.clear();
      return;
    }
    const target = args[0];
    if (!this.outgoing.has(target)) {
      const error = new Error('destination is not connected');
      error.name = 'InvalidAccessError';
      throw error;
    }
    this.outgoing.delete(target);
  }
}

function makeContext() {
  const destination = {};
  return { destination, state: 'running', sampleRate: 48000 };
}

function makeAnalyser(NativeNode, ctx, options = {}) {
  const { fftSize = 2048, smoothing = 0.6 } = options;
  const analyser = new NativeNode(ctx, {
    fftSize,
    frequencyBinCount: fftSize / 2,
    smoothingTimeConstant: smoothing,
    reads: 0,
    getFloatFrequencyData(buffer) {
      this.reads += 1;
      buffer.fill(-42);
    },
    getFloatTimeDomainData(buffer) {
      buffer.fill(0.15);
    },
    getByteFrequencyData(buffer) {
      buffer.fill(120);
    },
  });
  return analyser;
}

function makeFoliaChain(NativeNode, ctx, options = {}) {
  const filter = new NativeNode(ctx, {
    type: options.filterType || 'peaking',
    frequency: {},
    Q: {},
    gain: {},
  });
  const shaper = new NativeNode(ctx, { oversample: 'none', curve: new Float32Array(1) });
  const compressor = new NativeNode(ctx, {
    threshold: {},
    knee: {},
    ratio: {},
    attack: {},
    release: {},
  });
  const analyser = makeAnalyser(NativeNode, ctx, options);
  filter.connect(shaper);
  shaper.connect(compressor);
  compressor.connect(analyser);
  analyser.connect(ctx.destination);
  return { filter, shaper, compressor, analyser };
}

function makeCaptureAudio(options = {}) {
  const audio = {
    paused: options.paused ?? false,
    ended: false,
    readyState: options.readyState ?? 4,
    duration: options.duration ?? 180,
    currentSrc: options.currentSrc ?? 'https://m801.music.126.net/song.mp3',
    src: '',
    isConnected: true,
    captures: [],
  };
  if (options.captureStream !== false) {
    audio.captureStream = function captureStream() {
      const track = {
        readyState: 'live',
        stopCount: 0,
        stop() {
          this.readyState = 'ended';
          this.stopCount += 1;
        },
      };
      const stream = {
        track,
        getAudioTracks() {
          return [track];
        },
        getTracks() {
          return [track];
        },
      };
      audio.captures.push({ stream, track });
      return stream;
    };
  }
  return audio;
}

function makeFallbackAudioContextClass(NativeAudioNode) {
  function FakeAudioContext() {
    this.destination = {};
    this.state = 'running';
    this.sampleRate = 48000;
    this.closed = false;
    this.analysers = [];
    this.sources = [];
    FakeAudioContext.instances.push(this);
  }
  FakeAudioContext.instances = [];
  FakeAudioContext.prototype.createMediaStreamSource = function createMediaStreamSource(stream) {
    const source = new NativeAudioNode(this, { stream, kind: 'media-source' });
    this.sources.push(source);
    return source;
  };
  FakeAudioContext.prototype.createAnalyser = function createAnalyser() {
    const analyser = makeAnalyser(NativeAudioNode, this);
    this.analysers.push(analyser);
    return analyser;
  };
  FakeAudioContext.prototype.resume = function resume() {
    this.state = 'running';
    return Promise.resolve();
  };
  FakeAudioContext.prototype.close = function close() {
    this.state = 'closed';
    this.closed = true;
    return Promise.resolve();
  };
  return FakeAudioContext;
}

async function activateTap(options = {}) {
  const NativeAudioNode = FakeAudioNode;
  const originalConnect = NativeAudioNode.prototype.connect;
  const originalDisconnect = NativeAudioNode.prototype.disconnect;
  global.window = { AudioNode: NativeAudioNode, ...(options.window || {}) };
  if (Array.isArray(options.audios)) {
    global.document = {
      querySelectorAll(selector) {
        if (selector !== 'audio') return [];
        return options.audios.filter((audio) => audio.isConnected !== false);
      },
    };
  } else {
    delete global.document;
  }

  const rpcCalls = [];
  let dispose = null;
  const folium = {
    log: { warn() {}, info() {}, error() {} },
    registries: {
      settingsSections: {
        register() {
          return {
            settings: {
              get() {
                return {};
              },
              set() {},
              onChange() {
                return () => {};
              },
            },
          };
        },
      },
      commands: { register() {} },
    },
    rpc: {
      async call(name, ...args) {
        rpcCalls.push({ name, args });
        if (name === 'ping') return { ok: true };
        if (name === 'get-config') return { ok: true, config: {} };
        if (name === 'beat-frame') return { ok: true, beat: false };
        return { ok: true };
      },
      on() {
        return () => {};
      },
    },
    ui: { toast() {} },
    onDispose(fn) {
      dispose = fn;
    },
  };

  const moduleUrl = `${clientUrl}?test=${Date.now()}-${(importSeq += 1)}`;
  const mod = await import(moduleUrl);
  await mod.default(folium);
  return {
    NativeAudioNode,
    originalConnect,
    originalDisconnect,
    dispose,
    rpcCalls,
  };
}

function teardown(env) {
  try {
    if (typeof env.dispose === 'function') env.dispose();
  } finally {
    delete global.window;
    delete global.document;
  }
}

test('节拍采样只接管带 Folia 播放链拓扑签名的分析器', async (t) => {
  const env = await activateTap();
  t.after(() => teardown(env));

  const ctx = makeContext();
  const chain = makeFoliaChain(env.NativeAudioNode, ctx);
  await wait(90);

  const tap = global.window.__foliaPetBeatTap;
  assert.equal(tap.hooked, true, '真实播放链应触发节拍采样');
  assert.equal(tap.analysers, 1, '只应接管一个真实播放链分析器');
  assert.ok(chain.analyser.reads > 0, '被接管的分析器应被定时采样');

  const gain = new env.NativeAudioNode(ctx, { gain: {} });
  const otherAnalyser = makeAnalyser(env.NativeAudioNode, ctx, { smoothing: 0.6 });
  gain.connect(otherAnalyser);
  otherAnalyser.connect(ctx.destination);
  await wait(90);
  assert.equal(tap.analysers, 1, '其他模组的同规格分析器不应被接管');
  assert.equal(otherAnalyser.reads, 0, '不属于 Folia 播放链的分析器不应被读取');

  const wrongSmoothing = makeFoliaChain(env.NativeAudioNode, ctx, { smoothing: 0.8 });
  await wait(90);
  assert.equal(tap.analysers, 1, '平滑系数不符合 Folia 播放图的同规格分析器不应被接管');
  assert.equal(wrongSmoothing.analyser.reads, 0, '非 Folia 平滑参数的分析器不应被读取');
});

test('宿主断开分析器后立即释放，不再读取也不会在卸载时接回', async (t) => {
  const env = await activateTap();
  t.after(() => teardown(env));

  const ctx = makeContext();
  const chainA = makeFoliaChain(env.NativeAudioNode, ctx);
  const chainB = makeFoliaChain(env.NativeAudioNode, ctx);
  const tap = global.window.__foliaPetBeatTap;
  assert.equal(tap.analysers, 2, '两条真实播放链的分析器都应被接管');
  await wait(90);
  assert.ok(chainA.analyser.reads > 0 && chainB.analyser.reads > 0, '两条播放链的分析器都应被采样');

  chainA.analyser.disconnect(ctx.destination);
  assert.equal(tap.analysers, 1, '宿主断开一条路径后应立即从名单移除');
  const readsA = chainA.analyser.reads;
  const readsB = chainB.analyser.reads;
  await wait(120);
  assert.equal(chainA.analyser.reads, readsA, '已断开分析器不应继续被读取');
  assert.equal(chainA.analyser.outgoing.size, 0, '桌宠不应把已断开的路径重新接回');
  assert.ok(chainB.analyser.reads > readsB, '另一条仍连接的分析器应继续被采样');

  chainB.analyser.disconnect();
  assert.equal(tap.analysers, 0, '无参 disconnect 也应立即释放分析器');
  const readsBAfter = chainB.analyser.reads;
  await wait(120);
  assert.equal(chainB.analyser.reads, readsBAfter, '无参 disconnect 后不应再读取');
  assert.equal(chainB.analyser.outgoing.size, 0, '不应把已断开路径重新接回');

  const chainC = makeFoliaChain(env.NativeAudioNode, ctx);
  assert.equal(tap.analysers, 1, '新的真实播放链仍应正常接管');
  await wait(70);
  const readsC = chainC.analyser.reads;
  chainC.analyser.disconnect();
  assert.equal(tap.analysers, 0, '再次无参 disconnect 应立即释放');

  env.dispose();
  assert.equal(env.NativeAudioNode.prototype.connect, env.originalConnect, '卸载应还原 connect');
  assert.equal(env.NativeAudioNode.prototype.disconnect, env.originalDisconnect, '卸载应还原 disconnect');
  assert.equal(global.window.__foliaPetBeatTap, undefined, '卸载应清理调试状态');
  assert.equal(chainA.analyser.outgoing.size, 0, '卸载不应把断开的分析器接回 destination');
  assert.equal(chainC.analyser.outgoing.size, 0, '卸载不应把断开的分析器接回 destination');
  assert.equal(chainC.analyser.reads, readsC, '卸载后不应继续读取');
});

test('其他模组后包 connect 时，桌宠卸载后停止采样且最终能摘掉残留钩子', async (t) => {
  const env = await activateTap();
  t.after(() => teardown(env));

  const proto = env.NativeAudioNode.prototype;
  const petConnect = proto.connect;
  let outerCalls = 0;
  const outerConnect = function connect(dest, ...rest) {
    outerCalls += 1;
    return petConnect.apply(this, [dest, ...rest]);
  };
  proto.connect = outerConnect;

  const ctx = makeContext();
  const chain = makeFoliaChain(env.NativeAudioNode, ctx);
  assert.equal(global.window.__foliaPetBeatTap.analysers, 1, '外层包装存在时仍应正常识别播放链');

  env.dispose();
  assert.equal(proto.connect, outerConnect, '外层模组仍在时不应覆盖它的 connect');
  assert.equal(proto.disconnect, env.originalDisconnect, 'disconnect 应直接还原');

  const chainAfterDispose = makeFoliaChain(env.NativeAudioNode, ctx);
  assert.equal(outerCalls > 0, true);
  assert.equal(global.window.__foliaPetBeatTap, undefined, '卸载后不应重新暴露采样状态');
  assert.equal(chainAfterDispose.analyser.reads, 0, '卸载后不应继续读取新分析器');

  // 外层模组卸载并还原到桌宠的旧包装时，下一次 connect 应触发自愈，把旧包装摘掉。
  proto.connect = petConnect;
  const node = new env.NativeAudioNode(ctx, {});
  node.connect(ctx.destination);
  assert.equal(proto.connect, env.originalConnect, '外层还原后应自动摘除已停用的桌宠包装');
});

test('桌宠晚于 Folia 建播放图启用时，captureStream 兜底采样并能上报节拍帧', async (t) => {
  const FakeAudioContext = makeFallbackAudioContextClass(FakeAudioNode);
  const audio = makeCaptureAudio();
  const env = await activateTap({ window: { AudioContext: FakeAudioContext }, audios: [audio] });
  t.after(() => teardown(env));

  const tap = global.window.__foliaPetBeatTap;
  assert.equal(tap.nativeAnalysers, 0, '晚启用时拿不到已经建好的原生分析器');
  await wait(140);

  assert.equal(tap.hooked, true, '兜底捕获应视为已接上节拍采样');
  assert.equal(tap.fallbackBackend, 'audio-capture-stream');
  assert.equal(tap.fallbackAnalysers, 1);
  assert.equal(tap.analysers, 1);
  assert.equal(audio.captures.length, 1);
  assert.equal(FakeAudioContext.instances.length, 1);
  const ctx = FakeAudioContext.instances[0];
  const analyser = ctx.analysers[0];
  assert.ok(analyser.reads > 0, '兜底分析器应由定时器持续读取');
  assert.equal(analyser.outgoing.size, 0, '兜底分析器不应连接 destination，不能重复播放声音');
  assert.equal(ctx.sources.length, 1);
  assert.ok(
    env.rpcCalls.some((item) => item.name === 'beat-frame' && item.args[0].rms > 0),
    '兜底采样应上报非零节拍帧',
  );
  assert.equal(tap.lastError, '');

  env.dispose();
  assert.equal(audio.captures[0].track.readyState, 'ended', '卸载时应停止音频流捕获');
  assert.deepEqual(audio.captures[0].track.stopCount, 1);
  assert.equal(ctx.closed, true, '卸载时应关闭兜底 AudioContext');
});

test('原生播放图恢复后立即释放兜底；原生图断开后能重新接管', async (t) => {
  const FakeAudioContext = makeFallbackAudioContextClass(FakeAudioNode);
  const audio = makeCaptureAudio();
  const env = await activateTap({ window: { AudioContext: FakeAudioContext }, audios: [audio] });
  t.after(() => teardown(env));

  const tap = global.window.__foliaPetBeatTap;
  assert.equal(FakeAudioContext.instances.length, 0, '没有兜底需求时不应创建 AudioContext');
  await wait(140);
  assert.equal(tap.fallbackAnalysers, 1);
  const fallbackCtx = FakeAudioContext.instances[0];

  const ctx = makeContext();
  const chain = makeFoliaChain(env.NativeAudioNode, ctx);
  assert.equal(tap.nativeAnalysers, 1);
  assert.equal(tap.fallbackAnalysers, 0, '原生分析器接管后应立即释放兜底');
  assert.equal(tap.analysers, 1, '同一时刻只保留一份采样来源');
  assert.equal(audio.captures[0].track.readyState, 'ended', '兜底音频捕获应停止');
  assert.equal(fallbackCtx.closed, true, '兜底 AudioContext 应关闭');
  const reads = chain.analyser.reads;
  await wait(90);
  assert.ok(chain.analyser.reads > reads, '原生分析器应继续采样');

  chain.analyser.disconnect();
  assert.equal(tap.analysers, 0, '原生分析器断开后立即归零');
  await wait(260);
  assert.equal(tap.fallbackAnalysers, 1, '原生图断开后应自动恢复 captureStream 兜底');
  assert.equal(audio.captures.length, 2, '应为新一次兜底创建新的音频捕获');
  assert.equal(FakeAudioContext.instances.length, 2);
  assert.equal(FakeAudioContext.instances[1].closed, false);
});

test('兜底只采样当前正在播放的长音频，忽略暂停声部和短提示音', async (t) => {
  const FakeAudioContext = makeFallbackAudioContextClass(FakeAudioNode);
  const playingA = makeCaptureAudio({ paused: false, duration: 210 });
  const pausedB = makeCaptureAudio({ paused: true, duration: 190 });
  const shortSfx = makeCaptureAudio({ paused: false, duration: 1.2 });
  const env = await activateTap({
    window: { AudioContext: FakeAudioContext },
    audios: [playingA, pausedB, shortSfx],
  });
  t.after(() => teardown(env));

  const tap = global.window.__foliaPetBeatTap;
  await wait(140);
  assert.equal(tap.fallbackAnalysers, 1);
  assert.equal(playingA.captures.length, 1);
  assert.equal(pausedB.captures.length, 0, '暂停的备用声部不应创建捕获');
  assert.equal(shortSfx.captures.length, 0, '短提示音不应被当作 Folia 歌曲采样');
  const ctx = FakeAudioContext.instances[0];
  const analyserA = ctx.analysers[0];
  const readsA = analyserA.reads;

  playingA.paused = true;
  pausedB.paused = false;
  await wait(260);

  assert.equal(playingA.captures[0].track.readyState, 'ended', '暂停的旧声部应停止捕获');
  assert.equal(analyserA.reads, readsA, '暂停的声部不应继续被读取');
  assert.equal(pausedB.captures.length, 1, '切到另一路播放时应捕获新声部');
  assert.equal(tap.fallbackAnalysers, 1, '同一时刻仅保留活跃声部的兜底');
  assert.ok(ctx.analysers.length >= 2 && ctx.analysers[1].reads > 0, '新声部应被持续采样');
});

test('环境不支持 captureStream 时安全降级，不抛错也不创建假数据', async (t) => {
  const FakeAudioContext = makeFallbackAudioContextClass(FakeAudioNode);
  const audio = makeCaptureAudio({ captureStream: false });
  const env = await activateTap({ window: { AudioContext: FakeAudioContext }, audios: [audio] });
  t.after(() => teardown(env));

  const tap = global.window.__foliaPetBeatTap;
  await wait(140);
  assert.equal(tap.fallbackBackend, 'unavailable');
  assert.equal(tap.fallbackAnalysers, 0);
  assert.equal(tap.nativeAnalysers, 0);
  assert.equal(tap.analysers, 0);
  assert.equal(tap.hooked, false);
  assert.equal(tap.lastError, '');

  env.dispose();
  assert.equal(FakeAudioContext.instances[0].closed, true, '释放时仍应关闭为空创建的兜底上下文');
});
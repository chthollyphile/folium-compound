// mods/Just-Enough-Setting-Steam/lib/controller.mjs
// 附属模组的运行时总装：把宿主事件、歌词时钟与 Steam 桥串起来，对外只暴露一份状态与一组动作。
//
// 数据流是单向的：
//
//   宿主事件 / 歌词时钟 / 配置参数 ──→ state ──→ composed（「正在玩」文本）──→ steam.publish → main 侧连接器
//                                             └──→ notify() ──→ 界面重画
//
// 「正在玩」要连的是用户自己的 Steam 账号：配置里 steamEnabled 默认关闭，打开后才开始轮询、
// 并用刷新令牌恢复一次会话；关掉时先推一个空串清掉「正在玩」，随后取消登录、断开连接并停止重连，
// 同时重置恢复标记 —— 只有重新打开开关才会再次恢复会话。
//
// 只有「离散变化」（换歌、换行、改配置、播放状态、跳转）会走到 notify：歌词时钟自己做了边界去重，
// 进度条那种连续变化由下面的 1Hz ticker 自己重算，文本没变就不会重发（见 outputSignature）。
//
// 两个例外都有明确开关（见 syncClockModes）：
//   - 编排里有「逐词歌词」片段 → 歌词时钟启用词边界排期（clock.setWordPrecision）；
//   - 编排里有「播放时长」片段 → 起一个 1Hz 的 ticker 重算进度条。

// 同级导入带上入口的 ?v=<内容摘要>：渲染进程的 ES 模块表按完整 URL 缓存，相对导入解析出来的 URL
// 会丢掉查询串，改完代码重载模组时会命中旧模块。详见 client.mjs 顶部说明。
const VERSION = new URL(import.meta.url).search;

const {
  readConfig, toParamPatch, normalizeLayout, OPTION_DEFAULTS, DEFAULT_LAYOUT, findPreset,
} = await import(`./config.mjs${VERSION}`);
const { composeAll } = await import(`./compose.mjs${VERSION}`);
const { createLyricClock } = await import(`./clock.mjs${VERSION}`);
const { createSteamBridge } = await import(`./steam-bridge.mjs${VERSION}`);

/** 进度条片段的刷新间隔。1 秒够用：m:ss 秒针就是 1 秒一格，进度条格子只会更慢。 */
const PROGRESS_TICK_MS = 1000;

export const createSteamController = ({ folium, settings, log }) => {
  const listeners = new Set();
  const steam = createSteamBridge({ folium, log });

  /** 宿主版本，只给界面/诊断看；拿不到时退化成空值，不影响任何功能。 */
  const readHostInfo = () => {
    try {
      return { folium: folium.host?.folium ?? null, folia: folium.host?.folia ?? null };
    } catch {
      return { folium: null, folia: null };
    }
  };

  let started = false;
  let notifyHandle = null;
  let progressTimer = null;
  /** 每次打开开关用刷新令牌恢复会话只做一次；关闭开关会重置，下次重新打开再恢复。 */
  let steamRestoreRequested = false;
  /** 上一次真正发出去的文本 + 开关：进度条拖动会高频触发同步，内容没变就不该打扰 Steam。 */
  let outputSignature = null;

  const state = {
    song: null,
    lines: [],
    playbackState: 'stopped',
    position: 0,
    duration: 0,
    line: { index: -1, line: null, time: 0, source: 'estimated', hostIndex: -1, lineCount: 0, revealedWords: 0, wordCount: 0 },
    composed: { steamText: '' },
    config: { layout: normalizeLayout(null), options: { ...OPTION_DEFAULTS } },
  };

  const notify = () => {
    if (notifyHandle !== null) return;
    notifyHandle = setTimeout(() => {
      notifyHandle = null;
      listeners.forEach((listener) => {
        try {
          listener();
        } catch (error) {
          log?.error?.('panel listener failed', error);
        }
      });
    }, 0);
  };

  const readPlayback = () => {
    try {
      return folium.playback?.getState?.() ?? null;
    } catch (error) {
      log?.warn?.('playback state unavailable', error);
      return null;
    }
  };

  const refreshPlayback = () => {
    const playback = readPlayback();
    if (!playback) return;
    state.song = playback.song ?? state.song;
    state.playbackState = playback.state ?? 'stopped';
    state.position = Number.isFinite(playback.position) ? playback.position : 0;
    state.duration = Number.isFinite(playback.duration) ? playback.duration : 0;
  };

  const readSettings = () => {
    let values = {};
    try {
      values = settings.get() ?? {};
    } catch (error) {
      log?.warn?.('could not read the mod settings', error);
    }
    return readConfig(values);
  };

  /** 编排里用到某个片段类型没有。 */
  const layoutUses = (kind) => (state.config.layout.steamText ?? [])
    .some((fragment) => fragment && fragment.kind === kind);

  /** 编排与选项 → Steam「正在玩」文本。内容没变时跳过，避免重复打扰 Steam。 */
  const syncOutputs = () => {
    const composed = composeAll(state.config.layout, {
      song: state.song,
      line: state.line.line,
      // 逐词歌词按歌词时钟（手动偏移为 0）推进；播放时长按真实播放进度。
      wordTime: state.line.time,
      position: state.position,
      duration: state.duration,
    });
    state.composed = composed;

    // steamEnabled 一起进签名：关掉开关这一刻也要走一次，好把 Steam 上的状态清掉。
    const signature = [
      composed.steamText,
      String(state.config.options.steamEnabled),
    ].join('\u0000');

    if (signature !== outputSignature) {
      outputSignature = signature;
      // 关掉开关时推空串，让 main 侧把「正在玩」清掉，不留一个停在上一首歌的状态。
      steam.publish(state.config.options.steamEnabled ? composed.steamText : '');
    }

    notify();
  };

  const clock = createLyricClock({
    folium,
    log,
    getOffsetSeconds: () => 0,
    onLineChange: (next) => {
      state.line = next;
      syncOutputs();
    },
  });

  /**
   * 进度条片段的秒针：重读播放进度再拼一次；文本没变时 syncOutputs 自己会跳过，
   * 所以这里 1Hz 空转的代价只是算一遍字符串。暂停时不空转——位置不会动，醒了也白醒。
   */
  const tickProgress = () => {
    if (document.hidden || state.playbackState !== 'playing') return;
    refreshPlayback();
    syncOutputs();
  };

  /**
   * 编排里有没有「逐词歌词」/「播放时长」片段：决定歌词时钟要不要词精度、要不要起进度 ticker。
   * 不用这两个片段的人走的是最省的那条路。
   */
  const syncClockModes = () => {
    clock.setWordPrecision(layoutUses('word'));
    const wantsProgress = layoutUses('progress');
    if (wantsProgress && progressTimer === null) {
      progressTimer = setInterval(tickProgress, PROGRESS_TICK_MS);
    } else if (!wantsProgress && progressTimer !== null) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const upsertConfig = (patch) => {
    try {
      settings.set(patch);
    } catch (error) {
      log?.error?.('could not write the mod settings', error);
      return false;
    }
    state.config = readSettings();
    clock.poke();
    syncClockModes();
    syncOutputs();
    syncSteamEnabled();
    return true;
  };

  /**
   * Steam 开关：打开时开始轮询、并用刷新令牌恢复一次会话；关掉时取消登录 / 恢复 / 重连并断开连接，
   * 同时重置恢复标记（下次打开重新恢复）。「把 Steam 上的状态清掉」那一步在 syncOutputs 里 ——
   * 调用方先 syncOutputs 再 syncSteamEnabled，这样清空「正在玩」在断开前发出。
   */
  const syncSteamEnabled = () => {
    if (state.config.options.steamEnabled) {
      if (!steamRestoreRequested) {
        steamRestoreRequested = true;
        void steam.restore();
      }
      steam.start();
    } else {
      steamRestoreRequested = false;
      steam.stop();
    }
  };

  const handleSongChanged = (event) => {
    state.song = event?.song ?? null;
    // 上一首的歌词不能留着：宁可先空一拍，也不要让 Steam 上显示串台的歌词。
    state.lines = [];
    clock.setLines([]);
    refreshPlayback();
    clock.poke();
    syncOutputs();
  };

  const handleLyricsLoaded = (event) => {
    state.lines = Array.isArray(event?.lines) ? event.lines : [];
    if (event?.song) state.song = event.song;
    clock.setLines(state.lines);
    refreshPlayback();
    syncOutputs();
  };

  const handlePlaybackChanged = () => {
    refreshPlayback();
    clock.poke();
    syncOutputs();
  };

  const subscriptions = [];

  return {
    /** 订阅宿主事件、配置变化与连接状态（界面通过 subscribe 重画）。 */
    start() {
      if (started) return;
      started = true;
      state.config = readSettings();
      syncClockModes();
      refreshPlayback();
      subscriptions.push(
        folium.events.on('playback.songChanged', handleSongChanged),
        folium.events.on('lyrics.loaded', handleLyricsLoaded),
        folium.events.on('playback.stateChanged', handlePlaybackChanged),
        folium.events.on('playback.seeked', handlePlaybackChanged),
        settings.onChange(() => {
          state.config = readSettings();
          clock.poke();
          syncClockModes();
          syncOutputs();
          syncSteamEnabled();
        }),
        // Steam 的连接状态在 main 侧，这里只能等轮询拿回来；拿到了就让界面重画。
        steam.subscribe(() => notify()),
      );
      syncOutputs();
      syncSteamEnabled();
    },

    dispose() {
      subscriptions.splice(0).forEach((off) => {
        try {
          off();
        } catch (error) {
          log?.warn?.('could not unsubscribe', error);
        }
      });
      if (progressTimer !== null) {
        clearInterval(progressTimer);
        progressTimer = null;
      }
      clock.dispose();
      steam.dispose();
      if (notifyHandle !== null) {
        clearTimeout(notifyHandle);
        notifyHandle = null;
      }
      listeners.clear();
      started = false;
    },

    // ---- 配置读写
    getConfig() {
      return { layout: state.config.layout, options: { ...state.config.options } };
    },

    /** 单个选项：`settings.set` 会校验并落盘，随后 settings.onChange 会把配置重新读回来。 */
    setOption(key, value) {
      return upsertConfig({ [key]: value });
    },

    setLayout(layout) {
      return upsertConfig(toParamPatch({ layout, options: state.config.options }));
    },

    applyPreset(id) {
      const preset = findPreset(id);
      if (!preset) return false;
      return upsertConfig(toParamPatch({
        layout: { ...preset.layout },
        options: { ...state.config.options, ...preset.options },
      }));
    },

    resetConfig() {
      return upsertConfig(toParamPatch({ layout: DEFAULT_LAYOUT, options: OPTION_DEFAULTS }));
    },

    // ---- Steam
    //
    // 这一组动作都要过网络，全是异步的；调用方不用自己的返回值判断结果，轮询会把
    // main 侧的连接状态带回来（bridge 取到新状态就会让界面重画）。
    getSteamSnapshot() {
      return steam.getSnapshot();
    },

    steamLogin(details) {
      return steam.login(details);
    },

    steamSubmitGuard(code) {
      return steam.submitGuard(code);
    },

    steamLogout() {
      return steam.logout();
    },

    steamForget() {
      return steam.forget().then((result) => {
        if (result && result.ok === true) {
          // main 清掉了 pending、桥清掉了 wanted/applied；重置签名让当前编排重新排队，
          // 否则同一个账号 / 同曲目重新登录后，登录成功时没有待发的「正在玩」文本。
          outputSignature = null;
          syncOutputs();
        }
        return result;
      });
    },

    // ---- 只读快照
    getSnapshot() {
      const peek = clock.peek();
      return {
        song: state.song,
        lines: state.lines,
        lineIndex: peek.index,
        line: peek.line,
        lineTime: peek.time,
        lineSource: peek.source,
        lineCount: peek.lineCount,
        revealedWords: peek.revealedWords,
        wordCount: peek.wordCount,
        playbackState: state.playbackState,
        position: state.position,
        duration: state.duration,
        composed: state.composed,
        config: this.getConfig(),
        // Steam 在 main 侧，这里给的是最近一次轮询到的状态快照。
        steam: steam.getSnapshot(),
        host: readHostInfo(),
      };
    },

    /**
     * 片段编辑器预览用：片段真正读得到的那几样东西，与 syncOutputs 的 context 一致。
     */
    getContext() {
      const peek = clock.peek();
      return {
        song: state.song,
        line: peek.line,
        wordTime: peek.time,
        position: state.position,
        duration: state.duration,
      };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

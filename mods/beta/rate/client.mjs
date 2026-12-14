// mods/rate/client.mjs
//
// 播放倍速（极简悬窗版）：
//   - 控制栏里只有一个窄输入框（宽 40px，显示 1.00），点击/聚焦它，正上方弹出悬窗；
//   - 悬窗里只有固定的预设列表（0.50×–2.00×，1.00× 恒在列表正中），点一下就应用并回填；
//   - 输入框本身可以直接改数值，回车提交；
//   - 失焦 / 点外面不立刻关：先排 250ms 延迟，鼠标移进悬窗就取消（宿主胶囊收起会抢焦点），
//     离开悬窗再重新计时；Esc 立刻关。两种关闭都会把输入框回填成真实倍速；
//   - 所有倍速最终都写进宿主 <audio> 的 playbackRate，并强制 preservesPitch = false。
//
// 为什么要直接改 <audio>：
//   Folium 2.2 的公开 API（folium.playback）没有播放速率 / 音高读写接口，只能找到宿主自己的
//   <audio> 元素改属性。这里只改 playbackRate / preservesPitch，不动 detune，也不改宿主 DOM。
//
// 为什么不能只写一次 playbackRate：
//   1. 宿主在自动混音的交叉淡入淡出里会自己改 playbackRate 做变速对拍，过渡结束再复位成 1；
//      换歌、暂停后继续播放也可能把值重写。
//   2. 所以除了选值当下立即写入，还在换歌 / 播放状态变化 / 每次 <audio> 开始播放时补写，
//      并每 250ms 巡检一次。过渡对拍进行中（宿主设了 preservesPitch = true 且速率不是 1）
//      会先让位，避免弄坏宿主的交叉淡入淡出。
//
// 为什么悬窗要挂在 document.body 上：
//   输入框在宿主进度条的 ShadowRoot 里。悬窗若放进去，会被进度条自身的层叠上下文和 overflow
//   裁掉，贴着屏幕底边时还会被视口切掉。所以悬窗另建一个 ShadowRoot 挂到 body，用
//   position: fixed + 很高的 z-index，再按输入框的 getBoundingClientRect() 定位。

/** 倍速范围（需求：0.5–2.0，默认 1.0）。 */
const RATE_MIN = 0.5;
const RATE_MAX = 2;
const DEFAULT_RATE = 1;

/** 输入框的步进（可以敲到 0.01）。 */
const RATE_INPUT_STEP = 0.01;

/**
 * 悬窗里的固定预设，必须按升序写。
 * 渲染时反转一次，于是 DOM 从上到下是 2.00× → 0.50×，1.00×（第 5 项 / 共 11 项）正好在正中间：
 * 往上依次递增到 2.00×，往下依次递减到 0.50×。
 */
const PRESET_RATES = [0.5, 0.75, 0.8, 0.85, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2];

/** 列表最大高度：11 项 × 25px = 275px，超过 150px 后开始滚动。 */
const POPOVER_LIST_MAX_HEIGHT = 150;

/** 悬窗与输入框之间的间距、与视口边缘的最小距离。 */
const POPOVER_GAP = 6;
const POPOVER_EDGE_MARGIN = 8;

/**
 * 关闭悬窗前的缓冲时间。
 * 鼠标从输入框移到悬窗上要花时间，宿主胶囊又会在鼠标移出 100ms 后收起（展开态整棵卸载，
 * 输入框随之失焦）。立刻关就永远点不到预设，所以失焦、外部点击都先排一个延迟，
 * 期间鼠标进入悬窗就把延迟取消。
 */
const CLOSE_DELAY_MS = 250;

/** 悬窗层级：要压过进度条、歌词层和宿主的一切浮层。 */
const POPOVER_Z_INDEX = 2147483000;

/** 输入框里可以原样放行的编辑按键；其余可打印字符由下面的规则过滤。 */
const EDITING_CONTROL_KEYS = new Set([
  'Backspace', 'Delete', 'Tab', 'Enter', 'Escape',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
]);

/** 宿主两个播放 deck 的选择器；data-playback-deck 是宿主写在 <audio> 上的标记。 */
const DECK_SELECTOR = 'audio[data-playback-deck]';

const isChinese = () => /^zh/i.test(document.documentElement.lang || navigator.language || '');

/** 简单的双语文本选择：宿主界面是中文就用中文，否则用英文。 */
const uiText = (zh, en) => (isChinese() ? zh : en);

/** 列表项/提示里的倍速写法（带单位）。 */
const formatRate = (rate) => `${rate.toFixed(2)}×`;

/** 输入框里只放数字本身（type=number 里不能带 ×）。 */
const rateText = (rate) => rate.toFixed(2);

/**
 * 悬窗的样式。悬窗自己带 ShadowRoot，宿主的样式表进不来，所以全都写死在这里。
 * 颜色用一个 CSS 变量 --folium-rate-accent 从宿主进度条同步过来（换主题 / 换歌会变）。
 */
const POPOVER_STYLES = `
  .panel {
    box-sizing: border-box;
    width: 96px;
    padding: 6px 0;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 10px;
    background: rgba(24, 24, 28, 0.94);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
    color: #fff;
    font-family: system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif;
    font-size: 11px;
    line-height: 1;
    -webkit-user-select: none;
    user-select: none;
    outline: none;
  }

  .list {
    position: relative;
    display: flex;
    flex-direction: column;
    max-height: ${POPOVER_LIST_MAX_HEIGHT}px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.32) transparent;
  }
  /* 轨道 8px、可见滑块 4px：看着细，抓起来不费劲（transparent 边框 + padding-box 裁出来）。 */
  .list::-webkit-scrollbar { width: 8px; }
  .list::-webkit-scrollbar-track { background: transparent; }
  .list::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.32);
    background-clip: padding-box;
  }
  .list::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.55);
    background-clip: padding-box;
  }

  .item {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 25px;
    margin: 0;
    padding: 0 8px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: rgba(255, 255, 255, 0.76);
    font: inherit;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    cursor: pointer;
    outline: none;
  }
  .item:hover { background: rgba(255, 255, 255, 0.09); color: #fff; }
  /* 当前倍速：底色提亮 + 左侧主题色竖条，深浅主题下都不会糊成一团。 */
  .item[data-current='true'] {
    background: rgba(255, 255, 255, 0.14);
    box-shadow: inset 2px 0 0 var(--folium-rate-accent, #fff);
    color: #fff;
    font-weight: 600;
  }
`;

/**
 * 找到要改的 <audio> 元素。
 * 优先取宿主的两个播放 deck；选择器失效时退回“页面上正在播放、且没被隐藏的 <audio>”
 * （HiFi 路线那个 hidden 的静音保活元素会因此被排除）。
 * @returns {HTMLAudioElement[]}
 */
const findPlaybackElements = () => {
  const decks = Array.from(document.querySelectorAll(DECK_SELECTOR));
  if (decks.length > 0) return decks;
  return Array.from(document.querySelectorAll('audio')).filter(
    (element) => !element.hidden && element.isConnected && !element.paused && !element.ended && Boolean(element.currentSrc),
  );
};

/**
 * 宿主是否正在给这个元素做自动混音的变速对拍。
 * 宿主的 applyTempoBend() 会显式写 preservesPitch = true；我们自己写的是 false，
 * 所以“preservesPitch 为 true 且速率不是 1”只可能来自宿主（或另一个模组），这时先不要覆盖它。
 */
const isHostTempoBending = (element) => (
  element.preservesPitch === true && Math.abs(element.playbackRate - 1) > 0.001
);

/** 同一时间只允许一个悬窗打开：三处进度条都可能挂着这个控件。 */
let activePopover = null;

/**
 * 创建一个悬窗。DOM 建好了但不挂进文档，由调用方在首次打开时 append 到 body。
 * 悬窗自己不持有输入框：输入框在控制栏上，这里只负责列表和“点外部就关”。
 *
 * @param {object} options
 * @param {HTMLInputElement} options.trigger 控制栏上的输入框：定位锚点，也是焦点的归属。
 * @param {string} options.accent 初始强调色（来自宿主进度条）。
 * @param {() => number} options.getCurrent 读当前真实倍速。
 * @param {(rate: number) => void} options.onPick 点了某个预设。
 * @param {() => void} options.onDismiss 悬窗关闭（无论什么原因），调用方在这里回填输入框。
 * @param {() => void} options.focusTrigger 把焦点还给输入框（不重新打开悬窗）。
 */
const createRatePopover = ({ trigger, accent, getCurrent, onPick, onDismiss, focusTrigger }) => {
  // ---------------------------------------------------------------- DOM 结构
  const host = document.createElement('div');
  // position: fixed 让它相对视口定位，不受 body 里任何布局影响；
  // z-index 拉满，保证盖过进度条和屏幕底部的其它控件。
  host.style.cssText = [
    'position: fixed',
    'left: 0',
    'top: 0',
    `z-index: ${POPOVER_Z_INDEX}`,
    'display: none',
    'margin: 0',
    'padding: 0',
    'border: 0',
    'background: transparent',
  ].join(';');

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = POPOVER_STYLES;

  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', uiText('预设倍速', 'Preset speeds'));
  // 可聚焦（但不在 Tab 序列里）：点悬窗时把焦点留在悬窗内，
  // 输入框的 focusout 才不会把“点列表”误判成“点了外面”。
  panel.tabIndex = -1;

  const list = document.createElement('div');
  list.className = 'list';

  /** @type {Map<number, HTMLButtonElement>} */
  const itemByRate = new Map();

  // 反转升序数组：DOM 从上到下是 2.00× → 0.50×，1.00× 落在正中间。
  // （不用 flex-direction: column-reverse，因为反转后的滚动容器里 scrollTop 的方向会跟着翻，
  //   浏览器之间还不一致；直接反转 DOM 顺序更稳。）
  for (const preset of [...PRESET_RATES].reverse()) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'item';
    item.dataset.rate = String(preset);
    // 统一两位小数，和输入框的写法一致。
    item.textContent = formatRate(preset);
    list.appendChild(item);
    itemByRate.set(preset, item);
  }

  panel.appendChild(list);
  shadow.append(style, panel);

  // ---------------------------------------------------------------- 状态
  let isOpen = false;
  /** 拖拽列表之后紧跟的那次 click 不算选中，用它吞掉，避免误切换倍速。 */
  let suppressNextClick = false;
  /** @type {{ pointerId: number, startY: number, startScroll: number, moved: boolean } | null} */
  let drag = null;
  /** 挂 document 监听的延时器：打开悬窗的当轮事件还没走完，先别监听“点外面”。 */
  let listenerGate = 0;
  /** 延迟关闭的定时器。 */
  let closeTimer = 0;
  /** 指针是不是停在悬窗上：悬停期间一律不关。 */
  let hovered = false;
  /** 控件已经被宿主卸载、悬窗只剩自己：关闭时顺手把 DOM 收掉。 */
  let orphaned = false;

  // ---------------------------------------------------------------- 定位
  /**
   * 把悬窗摆到输入框的正上方：
   * - 横向以输入框为中心，再夹进视口，防止左右被切掉；
   * - 纵向优先贴在正上方，上方放不下就翻到下方，都不行就贴住视口边缘。
   * 面板尺寸要量出来再摆（高度由内容和列表上限决定，不能写死）。
   */
  const place = () => {
    if (!isOpen) return;
    if (!trigger.isConnected) {
      // 控件已经不在了，没有可以贴的锚点。孤儿悬窗保持最后的位置，等它自己关掉。
      if (!orphaned) close(false);
      return;
    }

    const anchor = trigger.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const { width, height } = box;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const maxLeft = Math.max(POPOVER_EDGE_MARGIN, viewportWidth - width - POPOVER_EDGE_MARGIN);
    const left = Math.min(
      Math.max(POPOVER_EDGE_MARGIN, anchor.left + anchor.width / 2 - width / 2),
      maxLeft,
    );

    let top = anchor.top - height - POPOVER_GAP;
    if (top < POPOVER_EDGE_MARGIN) {
      const below = anchor.bottom + POPOVER_GAP;
      top = below + height <= viewportHeight - POPOVER_EDGE_MARGIN ? below : POPOVER_EDGE_MARGIN;
    }
    top = Math.min(top, Math.max(POPOVER_EDGE_MARGIN, viewportHeight - height - POPOVER_EDGE_MARGIN));

    host.style.left = `${Math.round(left)}px`;
    host.style.top = `${Math.round(top)}px`;
  };

  /** 打开时把 1.00× 滚到列表可视区的正中间（列表比可视区高时才有内容可滚）。 */
  const centerOnDefault = () => {
    const item = itemByRate.get(DEFAULT_RATE);
    if (!item) return;
    // offsetTop 是相对 .list 的布局位置，不受当前滚动影响。
    const centered = item.offsetTop + item.offsetHeight / 2 - list.clientHeight / 2;
    list.scrollTop = Math.max(0, centered);
  };

  // ---------------------------------------------------------------- 状态同步
  /** 高亮当前倍速（外部改了值也会调到这里）。 */
  const setCurrent = (next) => {
    for (const [preset, item] of itemByRate) {
      const current = Math.abs(preset - next) < 0.001 ? 'true' : 'false';
      if (item.dataset.current !== current) item.dataset.current = current;
    }
  };

  /** 主题色从宿主进度条拿；换主题 / 换歌时由 mount 里的 paint() 再调一次。 */
  const setAccent = (color) => {
    panel.style.setProperty('--folium-rate-accent', color || '#ffffff');
  };
  setAccent(accent);

  // ---------------------------------------------------------------- 事件拦截
  /**
   * 滚轮：悬窗内的滚轮一律吃掉。
   * 因为 preventDefault 之后原生滚动也不会发生，所以自己把位移加给列表；
   * stopPropagation 让宿主页面收不到 wheel，歌词页 / 首页不会跟着滚。
   */
  const onWheel = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!list.contains(event.target)) return;
    // deltaMode：0 = 像素，1 = 行，2 = 页。
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= list.clientHeight;
    list.scrollTop += delta;
  };

  /**
   * 键盘：事件停在悬窗这一层，不再冒泡到 document / window。
   * 宿主的全局快捷键（空格暂停、方向键切歌等）都挂在后两者上，收不到就不会串扰。
   */
  const onHostKeyDown = (event) => {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }

    // 空格在按钮上才是“确认”，在面板空白处会滚页面，只对非按钮目标禁默认行为。
    if (event.key === ' ' || event.key === 'Spacebar') {
      const target = event.target;
      const isButton = target instanceof HTMLElement && target.tagName === 'BUTTON';
      if (!isButton) event.preventDefault();
    }
  };

  const onHostKeyUp = (event) => {
    event.stopPropagation();
  };

  // ---------------------------------------------------------------- 列表：点击 / 拖拽
  const onListClick = (event) => {
    // 这次抬手是拖拽的收尾，不是点选。
    if (suppressNextClick) {
      suppressNextClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const target = event.target;
    const item = target instanceof Element ? target.closest('.item') : null;
    if (!item || !(item instanceof HTMLElement) || !list.contains(item)) return;

    const next = Number.parseFloat(item.dataset.rate ?? '');
    if (!Number.isFinite(next)) return;

    onPick(next);
    close(true);
  };

  const onListPointerDown = (event) => {
    if (event.button !== 0) return;
    // 按在原生滚动条上时交给浏览器自己拖，别抢（偏移超过 clientWidth 就是滚动条那条）。
    if (event.offsetX > list.clientWidth) return;

    // 把焦点收进悬窗：输入框的 focusout 随之触发，但 relatedTarget 在悬窗内，
    // 不会被当成“点了外面”。不 preventDefault，原生 click 和滚动条拖拽才都照常工作。
    panel.focus({ preventScroll: true });

    suppressNextClick = false;
    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll: list.scrollTop,
      moved: false,
    };
  };

  const onListPointerMove = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const delta = drag.startY - event.clientY;
    if (!drag.moved) {
      // 抖两三个像素不算拖拽，保住正常点击。
      if (Math.abs(delta) < 4) return;
      drag.moved = true;
      // 只有真的开始拖了才捕获指针：普通点击不捕获，click 才能正常落到列表项上。
      try {
        list.setPointerCapture(event.pointerId);
      } catch {
        // 个别环境不支持指针捕获；不影响点击选中。
      }
    }
    list.scrollTop = drag.startScroll + delta;
  };

  const onListPointerUp = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) suppressNextClick = true;
    drag = null;
    try {
      list.releasePointerCapture(event.pointerId);
    } catch {
      // 没捕获成功时这里也会抛，无所谓。
    }
  };

  // ---------------------------------------------------------------- 外部点击
  /**
   * 判断事件是不是来自“自己人”：
   * - 悬窗内部（含它自己的 ShadowRoot）；
   * - 控制栏输入框本身，以及输入框所在的整个 ShadowRoot（封闭根里 target 会被 retarget 成宿主）。
   * 不这么做的话，点输入框/列表时冒泡到 document 的那次 pointerdown 会被当成“点了外面”。
   */
  const isOwnTarget = (event) => {
    const path = event.composedPath?.() ?? [];
    if (path.includes(host) || path.includes(trigger)) return true;

    const target = event.target;
    if (target instanceof Node) {
      if (host.contains(target) || trigger.contains(target)) return true;
      // 悬窗自己的 ShadowRoot：target 会被 retarget 成 host，contains 跨不过去，单独判一次。
      if (shadow.contains(target)) return true;
    }

    const root = trigger.getRootNode();
    if (root instanceof ShadowRoot) {
      if (target === root.host) return true;
      if (target instanceof Node && root.contains(target)) return true;
    }
    return false;
  };

  /** 点悬窗外面任何地方都排一次延迟关闭（不是立刻关）。 */
  const onDocumentPointerDown = (event) => {
    if (isOwnTarget(event)) return;
    scheduleClose();
  };

  const onViewportChange = () => {
    place();
  };

  const addGlobalListeners = () => {
    // 关键：不在打开悬窗的这一轮事件里挂 document 监听。
    // 触发悬窗的是输入框的 focus / click，而这一次交互里 pointerdown 可能还没派发完，
    // 宿主也可能在同一轮再补一个 pointerdown；立刻监听就会“刚开就关”。
    // 放到下一轮任务再挂，等这一轮交互彻底走完。
    listenerGate = window.setTimeout(() => {
      listenerGate = 0;
      document.addEventListener('pointerdown', onDocumentPointerDown, true);
    }, 0);
    window.addEventListener('resize', onViewportChange, { passive: true });
    // 捕获阶段收所有祖先的滚动：进度条跟着页面动时悬窗要重新贴上去。
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
  };

  const removeGlobalListeners = () => {
    if (listenerGate) {
      window.clearTimeout(listenerGate);
      listenerGate = 0;
    }
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, { capture: true });
  };

  // ---------------------------------------------------------------- 开 / 关
  const cancelClose = () => {
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
  };

  /** 排一次延迟关闭；鼠标若在这之前进入悬窗，onPanelEnter 会把这次取消掉。 */
  const scheduleClose = () => {
    cancelClose();
    closeTimer = window.setTimeout(() => {
      closeTimer = 0;
      if (!isOpen) return;
      // 指针还停在悬窗上就不关；离开时 mouseleave 会重新排一次。
      if (hovered) return;
      close(false);
    }, CLOSE_DELAY_MS);
  };

  /** @param {boolean} restoreFocus 关闭后是否把焦点还给输入框（点预设、按 Esc 时用）。 */
  const close = (restoreFocus = false) => {
    cancelClose();
    if (isOpen) {
      isOpen = false;
      // 悬窗收起来了，悬停状态跟着失效；否则下次打开时会误以为鼠标还在上面，
      // 延迟关闭永远等不到 mouseleave。
      hovered = false;
      host.style.display = 'none';
      removeGlobalListeners();
      if (activePopover === api) activePopover = null;
      trigger.setAttribute('aria-expanded', 'false');
      // 焦点可能正停在悬窗里的某个按钮上，关掉前先松开，别让它留在一个看不见的元素上。
      const active = shadow.activeElement;
      if (active) active.blur();
      // 关闭时一定要回填：没回车的半截输入在这一刻作废。
      onDismiss();
      if (restoreFocus) focusTrigger();
    }
    // 控件已经卸载过的悬窗，关闭就是终点，把 DOM 一起收掉。
    if (orphaned) host.remove();
  };

  const open = () => {
    if (isOpen) return;

    // 别的进度条上的悬窗先关掉，保证屏幕上同一时间只有一个。
    if (activePopover && activePopover !== api) activePopover.close(false);
    activePopover = api;
    orphaned = false;
    cancelClose();

    isOpen = true;
    setCurrent(getCurrent());

    // 先显示再量尺寸，最后定位；都在同一个任务里完成，不会闪。
    host.style.display = 'block';
    place();
    centerOnDefault();
    addGlobalListeners();
    trigger.setAttribute('aria-expanded', 'true');
  };

  /**
   * 控件被宿主卸载了（胶囊收起会把展开态整棵卸载）。
   * 此时不能立刻销毁悬窗：鼠标往往正走在“输入框 → 悬窗”的半路上，立刻收掉就前功尽弃。
   * 标记成孤儿交给延迟关闭，这期间点到的预设照常生效，关掉时才移除 DOM。
   */
  const detach = () => {
    if (!isOpen) {
      host.remove();
      return;
    }
    orphaned = true;
    scheduleClose();
  };

  // ---- 悬窗 hover：进来取消关闭，离开重新排队
  const onPanelEnter = (event) => {
    event.stopPropagation();
    hovered = true;
    cancelClose();
  };

  const onPanelLeave = (event) => {
    event.stopPropagation();
    hovered = false;
    scheduleClose();
  };

  // ---- 鼠标事件停在悬窗里：不冒泡到宿主，免得它的胶囊/进度条把这些当成对外的交互
  const stopBubbling = (event) => {
    event.stopPropagation();
  };

  // 悬窗自己处理滚轮和键盘：事件进来先被这里拦下。
  panel.addEventListener('wheel', onWheel, { passive: false });
  shadow.addEventListener('keydown', onHostKeyDown);
  shadow.addEventListener('keyup', onHostKeyUp);
  list.addEventListener('click', onListClick);
  list.addEventListener('pointerdown', onListPointerDown);
  list.addEventListener('pointermove', onListPointerMove);
  list.addEventListener('pointerup', onListPointerUp);
  list.addEventListener('pointercancel', onListPointerUp);
  panel.addEventListener('mouseenter', onPanelEnter);
  panel.addEventListener('mouseleave', onPanelLeave);

  // mousedown / mouseup / pointerdown / pointerup / click / dblclick 一律不外泄。
  // 注意：mouseenter / mouseleave 不冒泡，宿主胶囊会不会收起取决于它自己的命中测试，
  // stopPropagation 拦不住那一下；真正兜底的是上面的延迟 + hover 取消。
  for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick']) {
    panel.addEventListener(type, stopBubbling);
    host.addEventListener(type, stopBubbling);
  }

  const api = {
    host,
    open,
    close,
    detach,
    scheduleClose,
    setCurrent,
    setAccent,
    isOpen: () => isOpen,
  };
  return api;
};

/**
 * @param {import('../folium').FoliumClientApi} folium
 */
export default function activate(folium) {
  // 透明视频导出窗口没有控制栏，也不应该去动导出用的音频。
  if (folium.env.context !== 'main') return undefined;

  // ---------------------------------------------------------------- 共享状态
  /** 当前倍速。三个进度条（悬浮胶囊、Lattice 等）可能同时挂着控件，共用这一份值。 */
  let rate = DEFAULT_RATE;
  /** @type {Set<(rate: number) => void>} */
  const listeners = new Set();

  const onRateChange = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const notifyRateChange = () => {
    listeners.forEach((listener) => {
      // 一个控件出错不影响其他控件。
      try {
        listener(rate);
      } catch (error) {
        folium.log.warn('[rate] 播放速度控件刷新失败', error);
      }
    });
  };

  // ---------------------------------------------------------------- 应用到 <audio>
  /** 被我们改过、需要在模组停用时恢复的元素。不碰别的模组 / 宿主自己改的元素。 */
  const touched = new Set();

  /** 把单个元素恢复成宿主默认：原速、变速不变调。 */
  const restoreElement = (element) => {
    if (!touched.has(element)) return;
    touched.delete(element);
    element.playbackRate = 1;
    element.preservesPitch = true;
    if ('webkitPreservesPitch' in element) element.webkitPreservesPitch = true;
  };

  /** 把当前倍速写到现在所有播放用的 <audio> 上。 */
  const applyRate = () => {
    for (const element of findPlaybackElements()) {
      if (rate === DEFAULT_RATE) {
        restoreElement(element);   // 回到 1.0 时把自己改过的恢复掉，之后不再管宿主
        continue;
      }
      // 宿主正在做过渡对拍：这一下让位，过渡结束后巡检会补上。
      if (isHostTempoBending(element)) continue;

      // 关键：默认 true 是“变速不变调”。设成 false，playbackRate 才会同时改变速度与音调。
      if (element.preservesPitch !== false) element.preservesPitch = false;
      // 旧版 Chromium 的别名；存在就一起写，保证 Electron 里行为一致。
      if ('webkitPreservesPitch' in element && element.webkitPreservesPitch !== false) {
        element.webkitPreservesPitch = false;
      }
      // 不用 detune：需求就是只通过 playbackRate 改速度 + 音调。
      if (element.playbackRate !== rate) element.playbackRate = rate;

      touched.add(element);
    }
  };

  /** 改倍速并立刻应用（点预设、输入框回车时都会走这里）。 */
  const setRate = (next) => {
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(RATE_MAX, Math.max(RATE_MIN, next));
    if (clamped === rate) return;
    rate = clamped;
    notifyRateChange();
    applyRate();
  };

  // ---------------------------------------------------------------- 控制栏上的输入框
  /**
   * 控制栏里只有一个窄输入框：直接改数值（回车提交），点 / 聚焦它弹出预设悬窗。
   * @param {HTMLElement} container
   * @param {import('../folium').FoliumProgressContext} ctx
   */
  const mountSpeedControl = (container, ctx) => {
    const root = document.createElement('div');
    root.style.cssText = 'display:flex;align-items:center;height:22px;padding:0 2px;';

    // ShadowRoot 里宿主样式进不来，所以控件样式写在自己的 <style> 里。
    const style = document.createElement('style');
    style.textContent = `
      .folium-rate__input {
        box-sizing: border-box;
        width: 40px;
        height: 18px;
        margin: 0;
        padding: 0 2px;
        border: 1px solid transparent;
        border-radius: 4px;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 10px;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        text-align: center;
        outline: none;
        -moz-appearance: textfield;
        appearance: textfield;
      }
      .folium-rate__input:hover { background: rgba(127, 127, 127, 0.18); }
      .folium-rate__input:focus {
        border-color: var(--folium-rate-fill, #fff);
        background: rgba(127, 127, 127, 0.22);
      }
      /* 去掉 number 输入框自带的上下小箭头，40px 里放不下也不需要。 */
      .folium-rate__input::-webkit-outer-spin-button,
      .folium-rate__input::-webkit-inner-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }
    `;

    const value = document.createElement('input');
    value.type = 'number';
    value.className = 'folium-rate__input';
    value.min = String(RATE_MIN);
    value.max = String(RATE_MAX);
    value.step = String(RATE_INPUT_STEP);
    value.setAttribute('inputmode', 'decimal');
    value.setAttribute('autocomplete', 'off');
    value.setAttribute('aria-haspopup', 'dialog');
    value.setAttribute('aria-expanded', 'false');
    value.setAttribute('aria-label', uiText('播放倍速（0.5–2.0），回车应用', 'Playback speed (0.5–2.0), Enter to apply'));
    value.value = rateText(rate);

    root.append(style, value);
    container.appendChild(root);

    // ---- 悬窗：首次聚焦时才创建
    /** 宿主进度条的强调色，跟着 paint() 变。 */
    let accent = '#ffffff';
    /** @type {ReturnType<typeof createRatePopover> | null} */
    let popover = null;
    /** 用代码把焦点还给输入框时置位，防止 focus 处理器又把悬窗打开。 */
    let suppressNextOpen = false;

    /**
     * 输入框现在是不是聚焦状态。
     * 不用 `matches(':focus')`：输入框在 ShadowRoot 里，这个选择器在部分实现里不可靠；
     * 问各自根节点的 activeElement 更稳（Document 和 ShadowRoot 都支持）。
     */
    const isEditing = () => {
      const root = value.getRootNode();
      if (root instanceof ShadowRoot) return root.activeElement === value;
      return document.activeElement === value;
    };

    const focusTrigger = () => {
      if (!value.isConnected || isEditing()) return;
      suppressNextOpen = true;
      value.focus({ preventScroll: true });
    };

    const ensurePopover = () => {
      if (popover) return popover;
      popover = createRatePopover({
        trigger: value,
        accent,
        getCurrent: () => rate,
        onPick: (next) => { setRate(next); },
        // 每次关闭都回填真实倍速：半截输入（没按回车）在这里被丢掉。
        onDismiss: () => { value.value = rateText(rate); },
        focusTrigger,
      });
      document.body.appendChild(popover.host);
      return popover;
    };

    const openPopover = () => {
      ensurePopover().open();
    };

    // ---- 同步共享状态
    /** 把共享倍速刷到输入框上（另一个进度条上的控件改了值也会走到这里）。 */
    const sync = (next) => {
      // 用户正在输入框里编辑时别覆盖他敲的内容；失焦（或还没聚焦）时跟着真实倍速走。
      if (!isEditing()) value.value = rateText(next);
      popover?.setCurrent(next);
    };
    const offState = onRateChange(sync);

    /** 颜色跟随宿主进度条（换主题、换歌时颜色可能变）。 */
    const paint = () => {
      const colors = ctx.getColors();
      accent = colors.fill || '#ffffff';
      value.style.color = colors.text || '';
      root.style.setProperty('--folium-rate-fill', accent);
      popover?.setAccent(accent);
    };
    const offCtx = ctx.onChange(paint);
    paint();
    sync(rate);

    // ---- 输入框事件
    /** 聚焦就开悬窗（点进来、Tab 进来都算）。 */
    const onFocus = () => {
      if (suppressNextOpen) {
        suppressNextOpen = false;
        return;
      }
      openPopover();
    };

    /** 已经聚焦的输入框再点一下不会再触发 focus，这里补上“点它就开”。 */
    const onClick = () => {
      if (!popover?.isOpen()) openPopover();
    };

    /**
     * 失焦：不立刻关，排一次 250ms 的延迟关闭。
     * 鼠标从输入框移向悬窗时，宿主胶囊会先收起、输入框会先失焦——这段时间就是留给鼠标走过去的。
     * 期间进入悬窗会取消这次关闭；点预设则会立刻关闭并回填。
     */
    const onFocusOut = () => {
      popover?.scheduleClose();
    };

    /** 提交输入框里的值：解析不出数字就只回填；超出 0.5–2.0 夹到边界；保留两位小数。 */
    const commitInput = () => {
      const raw = value.value.trim().replace(/,/g, '.');
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed)) {
        const clamped = Math.min(RATE_MAX, Math.max(RATE_MIN, parsed));
        setRate(Math.round(clamped * 100) / 100);
      }
      // 关掉悬窗，onDismiss 会把输入框刷成真实倍速（夹过边界之后的值）。
      popover?.close(false);
    };

    /**
     * 输入框键盘过滤：
     * - Enter 提交并应用，Esc 取消并回填，两者都拦住，别让宿主的全局快捷键看到；
     * - 阻止 e / E（科学计数法）、+、-、字母等非法字符；
     * - 只允许一个小数点，允许先敲 ".5" 这种写法；
     * - Ctrl / Cmd 组合（复制、粘贴、全选）放行，粘贴内容由 onPaste 清洗。
     */
    const onKeyDown = (event) => {
      // 输入期间把键盘事件留在输入框里：宿主的全局快捷键（空格播放 / 暂停、方向键切歌等）
      // 监听在 document / window 上，不拦的话输入“1”时可能顺带触发播放器快捷键。
      event.stopPropagation();
      if (event.isComposing) return;

      if (event.key === 'Enter') {
        event.preventDefault();
        commitInput();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        // 关掉并回填：没回车的半截输入作废。
        popover?.close(false);
        value.value = rateText(rate);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (EDITING_CONTROL_KEYS.has(event.key)) return;
      if (event.key.length !== 1) return;
      if (event.key === '.') {
        if (value.value.includes('.') || value.value.includes(',')) event.preventDefault();
        return;
      }
      if (!/^\d$/.test(event.key)) event.preventDefault();
    };

    /** keyup 也拦住，防止只监听 keyup 的全局快捷键在输入时触发。 */
    const onKeyUp = (event) => {
      event.stopPropagation();
    };

    /** 粘贴时只取第一个数字：逗号按小数点处理，其它字符（字母、单位、多个小数点）直接丢掉。 */
    const onPaste = (event) => {
      const text = event.clipboardData?.getData('text') ?? '';
      const match = text.replace(/,/g, '.').match(/-?(?:\d+(?:\.\d+)?|\.\d+)/);
      event.preventDefault();
      if (!match) return;
      value.value = match[0];
      value.select();
    };

    // 点进输入框就全选，直接敲新值更顺手。
    const onSelectAll = () => {
      try {
        value.select();
      } catch {
        // 个别环境不支持 number 输入框的 select()；不影响手动输入。
      }
    };

    value.addEventListener('focus', onFocus);
    value.addEventListener('click', onClick);
    value.addEventListener('focusout', onFocusOut);
    value.addEventListener('keydown', onKeyDown);
    value.addEventListener('keyup', onKeyUp);
    value.addEventListener('paste', onPaste);
    value.addEventListener('focus', onSelectAll);

    // 卸载时把监听、悬窗和 DOM 都收掉；宿主管的 ctx 监听也在这里提前退订一次。
    return () => {
      offState();
      offCtx();
      // 悬窗开着时先别销毁：宿主胶囊收起会卸载整个展开态，这一刻鼠标多半正在移向悬窗。
      popover?.detach();
      popover = null;
      value.removeEventListener('focus', onFocus);
      value.removeEventListener('click', onClick);
      value.removeEventListener('focusout', onFocusOut);
      value.removeEventListener('keydown', onKeyDown);
      value.removeEventListener('keyup', onKeyUp);
      value.removeEventListener('paste', onPaste);
      value.removeEventListener('focus', onSelectAll);
      root.remove();
    };
  };

  // 进度条右侧插槽；hideWhenCollapsed 让收起的悬浮胶囊保持干净，只在展开的控制栏
  // 和 Lattice 的进度条上显示。
  folium.registries.progressButtons.register({
    id: 'playback-rate',
    slot: 'progress.trailing',
    order: 400,
    hideWhenCollapsed: true,
    mount: mountSpeedControl,
  });

  // ---------------------------------------------------------------- 保持倍速不丢
  // 1) <audio> 每次真正开始播放时补写一次（换歌、暂停后继续、自动混音交接都会触发 play）。
  const onMediaPlay = (event) => {
    if (!(event.target instanceof HTMLAudioElement)) return;
    if (rate !== DEFAULT_RATE) applyRate();
  };
  document.addEventListener('play', onMediaPlay, true);

  // 2) 换歌 / 播放状态变化时补写一次（此时新 deck 可能还没有 play 事件）。
  folium.events.on('playback.songChanged', () => { applyRate(); });
  folium.events.on('playback.stateChanged', () => { applyRate(); });

  // 3) 巡检：宿主在自动混音结束时会把 playbackRate 复位成 1，只靠事件会漏掉。
  //    folium.every 由宿主在模组停用时自动清掉。
  folium.every(250, () => { applyRate(); });

  // 模组被停用 / 重载时：恢复我们改过的元素，收回 DOM 监听。宿主会接着撤掉注册的控件和事件。
  return () => {
    document.removeEventListener('play', onMediaPlay, true);
    for (const element of [...touched]) restoreElement(element);
  };
}

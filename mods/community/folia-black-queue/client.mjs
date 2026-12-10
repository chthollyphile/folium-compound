// ============================================================
// folia-black-queue/client.mjs —— 纯黑播放队列页（模组渲染端入口）
//
// 这个模组只做一件事：给 folia 主页增加一个新页面。页面背景纯黑，
// 以多列网格展示「当前播放队列」里的全部歌曲（歌名 + 歌手名）：
// 列数加到铺满屏幕宽度，字号随屏幕（和歌曲总数）自适应，
// 尽量做到一眼看完所有歌曲；鼠标左键点击任意一格，就播放对应歌曲。
// 正在播放的歌曲文字被白色框住，下一首被浅白色框住，一眼分清当前与下一首。
//
// 用到的宿主 API（均来自 src/mods/folium/contract.ts，Folium 稳定接口）：
//   - folium.registries.homeTabs.register  注册一个首页页签（整页）
//   - folium.registries.commands.register  注册命令面板命令，用于打开该页
//   - folium.ui.openHomeTab(id)            打开上面注册的首页页签
//   - folium.playback.getQueue({...})      分页读取整个播放队列（只读，不需权限）
//   - folium.playback.getState()           读当前正在显示/播放的歌曲（高亮用）
//   - folium.playback.playQueueItem(i, r)  按队列下标播放指定歌曲（需要 playback.control 权限）
//   - folium.events.on('playback.*', ...)  订阅队列变化、切歌事件，自动刷新页面
//   - folium.playback.getLoopMode()        读循环模式，决定「下一首」怎么算（单曲循环无下一首、列表循环末尾回绕）
//   - 'playback.loopModeChanged' 事件      循环模式切换时重算下一首的浅白框
//   - folium.ui.toast(...)                 操作失败时的轻提示
//
// 权限说明：mod.json 里只声明了 playback.control。
//   getQueue / getState 是只读方法，不需要任何权限；
//   playQueueItem（点击播放）会改播放状态，所以才需要 playback.control。
//
// 布局算法（computeFit，见下方第 4 节，有完整注释）：
//   给定可用宽高和歌曲数，从「屏幕能给的最大字号」开始逐级减小试排：
//   字号 -> 每格需要的宽度（实测歌名文本宽）-> 列数 -> 行数 -> 总高度；
//   第一个能在一屏内排下的字号就是最终字号（即「装得下前提下最大」）。
//   每种字号都从最小字号开始也算过：全试完仍装不下（如几百首塞小窗），
//   就用最小字号并允许滚动 —— 此时多列布局对「找歌」仍然比单列有效。
// ============================================================

// 一个队列分页最多能读多少项。契约规定 getQueue 的 limit 上限就是 500，到顶即可。
const QUEUE_PAGE_SIZE = 500;

// 最多允许「读到一半队列被改了」的整队重读次数。
// 理论上队列正在被用户频繁增删时可能一直读不一致，重读有限次后就用手上已有的数据渲染，
// 免得在一个极端情况下死循环（宿主也不会允许无限循环卡住界面）。
const MAX_QUEUE_RESTARTS = 5;

// 字号的物理边界：最大 30px（大屏也不至于夸张到一格一行两首歌的程度），
// 最小 10px（歌手名会缩到约 8px，再小就不可读了，宁可滚动）—— 见 computeFit。
const MIN_FONT_PX = 10;
const MAX_FONT_PX = 30;

// 歌名 / 歌手名单行显示时最多保留的字数（超过就截断，后面的字用 … 代替）。
// 注意 CSS 仍有 text-overflow: ellipsis 兜底：即使截断后单字很宽、一行放不下，
// 浏览器也会再补省略号，两层配合保证永远单行（见 truncateText 的说明）。
const TEXT_MAX_CHARS = 8;

// 底部播放控制栏避让高度（px）：宿主底部播放控制栏是浮在页面之上的，
// 页面容器 absolute inset-0 不给它留位，不加避让时最后一行歌会被控制栏盖住。
// 取值与宿主常量对齐：展开胶囊高 132px + 底部偏移 32px + 16px 安全间隙。
// 只加在滚动区底部内边距上，并在 applyLayout 扣可用高时同步扣掉同一值，
// 这样 fits 的判定是按「避让后的可视区」算的，不会误以为最后一行在一屏内。
const BOTTOM_BAR_CLEARANCE_PX = 180;

// ------------------------------------------------------------
// 纯函数：把一个数夹在 [min, max] 区间内。
// ------------------------------------------------------------
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// ------------------------------------------------------------
// 纯函数：把整个播放队列分页读完，返回一个快照对象。
//
// 为什么要分页 + 校验 version：
//   getQueue 单页最多返回 QUEUE_PAGE_SIZE 项，长队列要多读几次；
//   每页快照都带 version（队列内容+顺序不变时 version 不变）。
//   读的过程中如果 version 变了，说明队列在中途被改过（用户加歌/删歌），
//   前面已经读到的页就不能再用了，必须整队重读 —— 这是契约文档明确的用法。
//   不带 offset 调用 getQueue 时，宿主默认以「当前歌曲为中心」返回一页，
//   所以这里必须显式从 offset = 0 开始一页页往后读，才能读全。
// ------------------------------------------------------------
function readAllQueue(folium) {
  let restarts = 0;

  // offset：下一页从队列的第几项开始（绝对下标）。
  // version：本次整队读取认定的版本号，第一页读到时定下，后续页必须与它一致。
  // items：已经读到的队列项（形如 { song: FoliumSong, index: number }）。
  let offset = 0;
  let version = null;
  const items = [];

  for (;;) {
    const page = folium.playback.getQueue({ offset: offset, limit: QUEUE_PAGE_SIZE });

    if (version === null) {
      version = page.version;
    } else if (page.version !== version) {
      // 读到一半队列被改了：放弃已读内容，整队重读（次数有限，见 MAX_QUEUE_RESTARTS）。
      if (restarts >= MAX_QUEUE_RESTARTS) {
        return { items: items, length: page.length, kind: page.kind, version: page.version, currentIndex: page.currentIndex };
      }
      restarts += 1;
      offset = 0;
      version = null;
      items.length = 0;
      continue;
    }

    for (const item of page.items) items.push(item);

    // 读完了：已读项数达到整队长度，或这页是空页（防御性写法，正常流程不会走到空页）。
    if (items.length >= page.length || page.items.length === 0) {
      return {
        items: items,
        length: page.length,
        kind: page.kind,
        version: page.version,
        currentIndex: page.currentIndex,
      };
    }

    offset += page.items.length;
  }
}

// ------------------------------------------------------------
// 纯函数：判断两首歌 DTO 是不是同一首（用于高亮「正在播放」的那一格）。
//
// 契约对歌曲身份的说明：
//   - ref 是宿主给的操作句柄，会话内有效，但同一首歌不同次读到的 ref 可能不同，
//     所以 ref 只能用来「操作」（播放/入队），不能当作身份来存或比较；
//   - 真正的身份键是 source + id（id 只在所属 source 内唯一）；
//   - 两者都没有时，只能退而用 title + artist 粗略对比。
// 这里按「ref 优先、其次 source+id、最后 title+artist」的顺序比较。
// ------------------------------------------------------------
function isSameSong(a, b) {
  if (!a || !b) return false;
  // ref 优先：两边都有 ref 且字符串相同，直接命中。
  if (a.ref && b.ref && a.ref === b.ref) return true;
  // ref 对不上时（宿主同一首歌不同次读取的 ref 可能不同，见 Folium 契约对 FoliumSong.ref 的说明），
  // 退回身份键比较：同 source + 同 id 是同一首歌；source 或 id 缺失时退而比标题+歌手。
  if (a.source && b.source && a.id !== null && a.id !== undefined && b.id !== null && b.id !== undefined) {
    return a.source === b.source && String(a.id) === String(b.id);
  }
  return a.title === b.title && a.artist === b.artist;
}

// ------------------------------------------------------------
// 纯函数：歌名 / 歌手名显示截断（需求：超过 8 个字后半截断为省略号）。
// 按 Unicode 代码点计数（Array.from），避免把 emoji / 代理对拆开；
// 恰好 8 字不截断，超过 8 字取前 8 字 + …。
// 完整文本仍保留在按钮的 aria-label 里（见 render），读屏时可读到全名。
// ------------------------------------------------------------
function truncateText(text) {
  const name = text || '';
  const chars = Array.from(name);
  if (chars.length <= TEXT_MAX_CHARS) return name;
  return chars.slice(0, TEXT_MAX_CHARS).join('') + '…';
}

// ------------------------------------------------------------
// 模组入口。宿主加载 client.mjs 后调用 activate(folium)，
// 返回值是一个清理函数；模组被禁用/重载/卸载时宿主会调用它，
// 我们在里面注销注册过的条目（宿主其实也会自动回收 folium.events 的订阅，
// 但显式返回清理函数是官方示例的写法，语义最清楚）。
// ------------------------------------------------------------
export default function activate(folium) {
  // ---- 运行环境守卫 -------------------------------------------------
  // 1) homeTabs 首页页签需要 Folium 1.5。当前宿主是 Folia 0.8.2，远高于这个要求，
  //    这里只是写给将来在旧宿主上加载时的兜底：给不出来就打一条日志直接退出，
  //    而不是抛错把整个模组标记成「加载失败」。
  if (folium.host.folium.minor < 5) {
    folium.log.warn('folia-black-queue 需要 Folium 1.5 或更高版本（homeTabs），已跳过注册');
    return undefined;
  }

  // 2) 首页页签只在主窗口有意义。导出窗口里界面类注册表是空实现，提前返回避免无谓注册。
  if (folium.env.context !== 'main') return undefined;

  // ---- 注册首页页签 -------------------------------------------------
  // handle 保存注册句柄。register 做成幂等函数（重复调用直接返回），
  // 这样命令面板里的「打开页面」命令可以先 register 再 openHomeTab，
  // 即使条目被注销过也能恢复（这是官方示例 sample-home-tab 的写法）。
  let handle = null;

  const register = () => {
    if (handle) return;

    handle = folium.registries.homeTabs.register({
      // 本地 id（注册后宿主会加命名空间，完整 id 形如 folia-black-queue:queue）。
      // folium.ui.openHomeTab 时传这个本地 id，不要传完整的命名空间 id。
      id: 'queue',

      // 页签在首页导航里显示的名字，支持双语，按界面语言自动切换。
      label: { 'zh-CN': '播放队列', en: 'Play Queue' },

      // 在首页导航中的排序（越小越靠前），原生页签保留各自的顺序。
      order: 300,

      // mount(container, ctx)：宿主创建隔离容器（ShadowRoot）后调用，
      // 我们在 container 里建自己的 DOM；返回清理函数，离开页面时宿主调用。
      // ctx 是 FoliumPanelContext：locale（界面语言）、getTheme()（当前主题）、
      // 以及 onChange / onFrame / onResize / every / onDispose 等辅助方法。
      // 本页背景固定纯黑、不跟随主题变化，所以不订阅 onChange。
      mount(container, ctx) {
        // 是否中文界面：页签文字、空状态提示、toast 等都按它切换中英文。
        const zh = ctx.locale.startsWith('zh');

        // 当前挂载是否已经结束。异步回调（播放点击）回来后先查这个标记，
        // 避免页面已经关掉后还去操作已脱离 DOM 的节点。
        let disposed = false;

        // ---- 1) 样式 -------------------------------------------------
        // 容器的样式必须写在这个 <style> 里：宿主把页面放在 ShadowRoot 中，
        // 外部样式表进不来。下面的类名都加了 bq- 前缀（black-queue），
        // 避免和宿主或其他模组的样式名撞车（虽然在 ShadowRoot 里本来就隔离）。
        //
        // 字号与间距不写死，改用 CSS 变量 --bq-title-size / --bq-artist-size / --bq-gap，
        // 由 applyLayout() 按 computeFit() 的试排结果写到根节点上（本节第 6 节）。
        // 变量的取值范围见 computeFit 里的公式注释。
        const style = document.createElement('style');
        style.textContent = [
          // 根：占满整页的纵向 flex。页眉固定高度在上，滚动区占剩余空间；
          // 背景纯黑写死在这里，与宿主主题无关。
          '.bq-root { height: 100%; display: flex; flex-direction: column; background: #000000; color: #ffffff; font-family: "MiSans", "Mi Sans", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; }',

          // 页眉：小标题 + 总数，一行带过，尽量少占纵向空间（布局计算时它属于
          // 不可分配的高度，见 computeFit 对可用高度的定义）。
          '.bq-heading { flex: 0 0 auto; display: flex; align-items: baseline; gap: 14px; padding: 18px 24px 6px 24px; }',
          '.bq-heading .bq-heading-label { font-size: 12px; letter-spacing: 2px; color: #666666; text-transform: uppercase; }',
          '.bq-heading .bq-heading-count { font-size: 12px; color: #888888; }',

          // 滚动区：唯一可以滚的区域，内边距即 --bq-gap（与网格间距同值，整体节奏统一）。
          // 它自己不设高度（由 flex:1 分配），ResizeObserver 监视的正是它 ——
          // 它的尺寸只由窗口决定，不受字号/列数影响，所以在回调里改字号不会触发回环。
          // padding-bottom 比其它三边多一段 --bq-bottom-clearance：宿主底部播放控制栏
          // 浮在页面上，不预留这段时最后一行歌会被它盖住（避让值见文件顶部 BOTTOM_BAR_CLEARANCE_PX）。
          '.bq-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; padding: var(--bq-gap, 16px) var(--bq-gap, 16px) calc(var(--bq-gap, 16px) + var(--bq-bottom-clearance, 180px)) var(--bq-gap, 16px); box-sizing: border-box; }',
          // 隐藏滚动条（WebKit 内核：Chrome/Edge/Electron 等）—— 只藏滑块/滑道，滚轮与触控滚动仍可用。
          '.bq-scroll::-webkit-scrollbar { display: none; width: 0; height: 0; }',

          // 列表本体：CSS Grid 多列。列模板不写死（由 JS 按试排结果设置
          // gridTemplateColumns / gridTemplateRows），这里只定间距与行为：
          //   gap 用 --bq-gap；justify-content 默认 stretch，列在整行内均分铺满。
          '.bq-list { list-style: none; display: grid; gap: var(--bq-gap, 16px); }',

          // 每一格是一个 <button>（见下方建 DOM 的代码）：
          //   - 用 button 而不是 div，是为了免费拿到键盘聚焦、回车/空格触发点击、
          //     以及屏幕阅读器的可达性语义；
          //   - all:unset 先清掉按钮默认样式，再逐项写回我们要的样子；
          //   - height:100% + flex 纵向居中：当行高被 1fr 拉伸铺满屏幕时，
          //     两行字在自己格子里垂直居中，而不是贴着顶边；
          //   - 悬停时整格微微提亮，点按时再亮一点，给出即时反馈。
          //   - 格内上下内边距按字号比例算（0.55em），这保证 computeFit 里
          //     「单格高度 = 字号 * 约 3.6」的公式与真实渲染一致。
          '.bq-row { width: 100%; height: 100%; all: unset; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; padding: calc(var(--bq-title-size, 16px) * 0.55) calc(var(--bq-title-size, 16px) * 1.1); border-radius: 10px; cursor: pointer; text-align: left; transition: background-color 120ms ease; }',
          '.bq-row:hover { background-color: #111111; }',
          '.bq-row:active { background-color: #1a1a1a; }',
          '.bq-row:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }',

          // 一格里的两行字：上面歌名（白色），下面歌手名（灰色、约 0.78 倍字号）。
          // 多列后每格宽度有限：一律单行 + 省略号截断（nowrap + ellipsis），
          // 保证所有格子同高、行数可预测 —— 这是 computeFit 能精确算高/宽的前提。
          // 字号本身由 --bq-title-size 控制（见 applyLayout）。
          // 文字外层 .bq-label：边框常驻 2px 透明占位，正在播放时变白色、下一首变浅白色，
          // 只改颜色不改宽度，所以加框/去框不会引起布局跳动；内边距给框与文字留呼吸距离。
          '.bq-label { display: block; min-width: 0; padding: calc(var(--bq-title-size, 16px) * 0.35) calc(var(--bq-title-size, 16px) * 0.6); border: 2px solid transparent; border-radius: 8px; transition: border-color 120ms ease; }',
          '.bq-label.is-current { border-color: #ffffff; }',
          '.bq-label.is-current .bq-title { font-weight: 700; }',
          '.bq-label.is-next { border-color: rgba(255, 255, 255, 0.45); }',
          '.bq-title { display: block; min-width: 0; font-size: var(--bq-title-size, 16px); line-height: 1.35; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
          '.bq-artist { display: block; min-width: 0; margin-top: calc(var(--bq-title-size, 16px) * 0.15); font-size: var(--bq-artist-size, 13px); line-height: 1.3; color: #888888; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',

          // 边框标记挂在文字外层 .bq-label 上（样式见上方）：正在播放=白色框，下一首=浅白色框，
          // 由 markCurrent() 按实时播放状态切换 .is-current / .is-next 类（见第 7 节）。

          // 空队列时的提示块：占满滚动区并居中（无歌曲时 computeFit 直接跳过）。
          '.bq-empty { height: 100%; display: none; align-items: center; justify-content: center; text-align: center; color: #666666; font-size: 14px; line-height: 1.8; }',
        ].join('\n');
        container.appendChild(style);

        // ---- 2) DOM 结构 ----------------------------------------------
        // 结构（自外向内）：
        //   container（宿主给的 ShadowRoot 容器）
        //   └─ .bq-root          纵向 flex 根节点，CSS 变量就挂在它上面
        //      ├─ .bq-heading    小标题 + 总数
        //      └─ .bq-scroll     滚动区（ResizeObserver 的监视对象）
        //         ├─ ul.bq-list  歌曲网格（JS 里填格子、设列模板）
        //         └─ .bq-empty   空队列提示（无歌曲时才显示）
        const rootEl = document.createElement('div');
        rootEl.className = 'bq-root';

        const headingEl = document.createElement('div');
        headingEl.className = 'bq-heading';

        const headingLabelEl = document.createElement('span');
        headingLabelEl.className = 'bq-heading-label';
        headingLabelEl.textContent = zh ? '播放队列' : 'Play Queue';

        // 总数文字单独一个节点，reload 时只改它的 textContent，不重建页眉。
        const headingCountEl = document.createElement('span');
        headingCountEl.className = 'bq-heading-count';

        headingEl.appendChild(headingLabelEl);
        headingEl.appendChild(headingCountEl);
        rootEl.appendChild(headingEl);

        const scrollEl = document.createElement('div');
        scrollEl.className = 'bq-scroll';
        rootEl.appendChild(scrollEl);

        const listEl = document.createElement('ul');
        listEl.className = 'bq-list';
        scrollEl.appendChild(listEl);

        const emptyEl = document.createElement('div');
        emptyEl.className = 'bq-empty';
        emptyEl.textContent = zh
          ? '播放队列是空的\n先去添加一些歌曲，再回到这里。'
          : 'The play queue is empty.\nAdd some songs first, then come back here.';
        scrollEl.appendChild(emptyEl);

        container.appendChild(rootEl);

        // ---- 3) 数据状态 ----------------------------------------------
        // snapshot：最近一次读到的整队快照（items / length / kind / version / currentIndex）。
        // rowEls：与 snapshot.items 一一对应的 <button> 元素数组，
        //         markCurrent 只切换它们的类名，不必重建整张列表。
        // 这两个变量都活在本次 mount 的闭包里，页面关掉时随清理函数一起释放。
        let snapshot = null;
        let rowEls = [];
        // labelEls：与 rowEls 一一对应的文字外层元素（.bq-label），白框/浅白框加在它们身上，
        // 与整格按钮的 .current 类是同一状态的两处呈现（外层给边框，按钮给 aria-current 与首开滚动定位）。
        let labelEls = [];

        // 离屏 Canvas 只用于量文字宽度（不显示）。量宽比按字符数估算准得多：
        // 中文每字约等于字号宽、英文约半字宽，估算误差会让列数算错位。
        const measureCtx = document.createElement('canvas').getContext('2d');

        // ---- 4) 布局试排：列数与字号自适应 -----------------------------
        // 目标：列铺满可用宽度；字号取「能在一屏内排下全部歌曲」的前提下的最大值。
        //
        // 输入：items（队列项）、可用宽 expW / 可用高 expH（已扣掉滚动区内边距）。
        // 输出：{ fontPx, gapPx, cols, rows, fits }
        //   fits = true 时 applyLayout 会把列表高度设为 100% 并让行用 1fr 拉伸，
        //   所以同字号下列表正好铺满一屏、没有滚动条；
        //   fits = false 表示最小字号都装不下，只能滚动（但仍是多列铺满宽）。
        //
        // 算法（从大到小逐个字号试，第一个装得下的就是答案）：
        //   (a) 字号上限由屏幕决定：宽/64 与 高/16 取小，再夹到 [13, MAX_FONT_PX]。
        //       例：1920 宽 -> 上限 30；1280 宽 -> 20；800 宽 -> 13（保底）。
        //       这样小窗第一格就不会有巨大的字，天然「随屏幕变」。
        //   (b) 对候选字号 F：歌手字号 = 0.78F，间距 gap = clamp(0.9F, 8, 24)。
        //   (c) 每首歌需要的列宽 = max(歌名宽, 歌手宽)，用离屏 Canvas 实测，
        //       每项封顶 24F（超长标题反正会被省略号截断，没必要为它占整列），
        //       最后取 80 分位值作为「代表宽度」—— 一两首超长歌名不至于把
        //       全局列数拖到 1 列；同时保底 8F，太短的歌名也不会挤成窄条。
        //   (d) 列数 cols = floor((可用宽 + gap) / (代表宽 + 2*1.1F + gap))，
        //       并夹在 [1, 总数]；这个除法正是「N 列能装下当且仅当
        //       N*格宽 + (N-1)*gap <= 可用宽」的等价变形。
        //   (e) 单格高度按 CSS 实际值算（见第 1 节 .bq-row / .bq-title / .bq-artist）：
        //         歌名行高 1.35F + 间距 0.15F + 歌手行高 1.3*(0.78F) + 上下内边距 2*0.55F
        //       总高 = 行数*单格高 + (行数-1)*gap；<= 可用高即 fits。
        //   e.g. 100 首、1920x1080：F 从 30 往下试，约在 18px 时 8 列 x 13 行
        //        的总高刚好 <= 可用高 -> 一屏看完，字号约 18px（歌手约 14px）。
        function computeFit(items, availW, availH) {
          const n = items.length;
          const fallbackCols = clamp(Math.floor(((window.innerWidth || 800) - 32) / 220), 1, Math.max(1, n));

          // 无歌曲、或滚动区还没布局出来（clientWidth 为 0）：先给一组保守值，
          // ResizeObserver 在布局完成后立刻会再触发 applyLayout 纠正。
          if (n === 0 || availW <= 0 || availH <= 0) {
            return { fontPx: 14, gapPx: 16, cols: Math.max(1, fallbackCols), rows: Math.max(1, Math.ceil(n / Math.max(1, fallbackCols))), fits: false };
          }

          const screenMax = clamp(Math.min(availW / 64, availH / 16), 13, MAX_FONT_PX);
          let lastFit = null;

          for (let fontPx = Math.floor(screenMax); fontPx >= MIN_FONT_PX; fontPx -= 1) {
            const artistPx = fontPx * 0.78;
            const gapPx = clamp(fontPx * 0.9, 8, 24);
            const padX = fontPx * 1.1;

            // (c) 实测每项所需内容宽度（封顶后取 80 分位；无 Canvas 时按字符估算兜底）。
            const widths = [];
            for (const item of items) {
              let need = 0;
              if (measureCtx) {
                measureCtx.font = '600 ' + fontPx + 'px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
                need = Math.max(need, measureCtx.measureText(truncateText(item.song.title || '')).width);
                measureCtx.font = artistPx + 'px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
                need = Math.max(need, measureCtx.measureText(truncateText(item.song.artist || '')).width);
              } else {
                need = Math.max(
                  truncateText(item.song.title || '').length * fontPx,
                  truncateText(item.song.artist || '').length * artistPx,
                );
              }
              widths.push(Math.min(need, fontPx * 24));
            }
            widths.sort((x, y) => x - y);
            const p80 = widths[Math.min(n - 1, Math.floor(0.8 * n))];
            const contentW = Math.max(p80, fontPx * 8);

            // (d) 列数：铺满可用宽所能容纳的列数。
            // 注：每格宽度还要加上 .bq-label 的左右内边距（0.6F*2）与边框（2px*2），否则试排以为能放下、实际被截断。
            const cols = clamp(Math.floor((availW + gapPx) / (contentW + (padX + fontPx * 0.6 + 2) * 2 + gapPx)), 1, n);
            const rows = Math.ceil(n / cols);

            // (e) 总高度试排。
            // 注：末尾 + 字号*0.7 + 4px 是 .bq-label 的上下内边距（0.35F*2）与边框（2px*2），不算进去 fits 时会差几像素溢出。
            const cellH = fontPx * 1.35 + fontPx * 0.15 + artistPx * 1.3 + fontPx * 1.1 + fontPx * 0.7 + 4;
            const totalH = rows * cellH + (rows - 1) * gapPx;

            lastFit = { fontPx: fontPx, gapPx: gapPx, cols: cols, rows: rows, fits: totalH <= availH };
            if (lastFit.fits) return lastFit;
          }

          // 所有字号都装不下：返回最小字号那次试排的结果，交给滚动区承接。
          return lastFit;
        }

        // ---- 5) 渲染：把快照画成格子 ----------------------------------
        function render() {
          if (disposed || !snapshot) return;

          // 计数文字：整队总数用 snapshot.length（whole queue 的长度），
          // 不用 items.length —— 万一分页没能读全时，前者才是队列真实规模。
          headingCountEl.textContent = snapshot.length > 0
            ? (zh ? '共 ' + snapshot.length + ' 首' : snapshot.length + ' songs')
            : '';

          // 清空旧格（replaceChildren 是最直接的做法；逐个建节点再 append）。
          listEl.replaceChildren();
          rowEls = [];
          labelEls = [];

          for (const item of snapshot.items) {
            const li = document.createElement('li');

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bq-row';

            // 歌名、歌手名一律用 textContent 写入：歌曲信息来自音源，属于不可信文本，
            // 这样写天然不会被当成 HTML 解析（防 XSS，也防止歌名里有 < > 时排版错乱）。
            const titleEl = document.createElement('span');
            titleEl.className = 'bq-title';
            // FoliumSong 契约里 title 恒有值、artist 恒有值（没有时是空串），这里再兜一层底显示。
            titleEl.textContent = truncateText(item.song.title) || (zh ? '未知歌曲' : 'Unknown song');

            const artistEl = document.createElement('span');
            artistEl.className = 'bq-artist';
            artistEl.textContent = truncateText(item.song.artist) || (zh ? '未知歌手' : 'Unknown artist');

            // 两行字先包进 .bq-label 内层：边框只框住文字区域，而不是整格按钮（见第 7 节上框逻辑）。
            const labelEl = document.createElement('span');
            labelEl.className = 'bq-label';
            labelEl.appendChild(titleEl);
            labelEl.appendChild(artistEl);
            btn.appendChild(labelEl);

            // 无障碍标签：屏幕阅读器读按钮时会读到「歌名，歌手名」。
            // aria-label 用未截断的完整歌名+歌手名：视觉上截断了，读屏时仍能读到全名。
            btn.setAttribute('aria-label', (item.song.title || '') + (item.song.artist ? '，' + item.song.artist : ''));

            // ---- 点击播放（本页面的核心动作）------------------------
            // 用 click 事件：浏览器只对鼠标左键（主键）触发 click，右键是 contextmenu、
            // 不会走到这里；键盘回车/空格在 button 上同样触发 click，所以两种操作都覆盖。
            btn.addEventListener('click', () => {
              void playItem(item);
            });

            li.appendChild(btn);
            listEl.appendChild(li);
            rowEls.push(btn);
            labelEls.push(labelEl);
          }

          // 空队列：显示提示块、隐藏列表。列表高度在 applyLayout 里按 fits 设，
          // 这里先把高度交回普通流，避免空列表还占着 100% 高把提示挤没。
          emptyEl.style.display = snapshot.items.length === 0 ? 'flex' : 'none';
          listEl.style.display = snapshot.items.length === 0 ? 'none' : 'grid';

          markCurrent();
          applyLayout();
        }

        // ---- 6) 把试排结果应用到 DOM ----------------------------------
        // 字号/间距通过 CSS 变量下发（根节点上设置，子代继承）；
        // 列模板与行模板直接写内联样式，因为列数每次都不同。
        // fits 时行高用 1fr 把每行拉伸到铺满可用高（格子内部 flex 再让两行字垂直居中）；
        // 不 fits 时行高回归内容高，超出的部分由滚动区承接。
        function applyLayout() {
          if (disposed || !snapshot) return;

          const gapPx = snapshot.gapPx || 16;
          // 可用宽高 = 滚动区内尺寸扣掉上下/左右内边距（内边距恒等于当前 gap）。
          // computeFit 内部试排用的也是同一组数，所以这里的扣除必须与它一致。
          const availW = Math.max(0, scrollEl.clientWidth - gapPx * 2);
          // 底部控制栏浮在页面上：可用高要再扣掉避让区（与 .bq-scroll 的 padding-bottom 同值），
          // 否则试排会以为最后一行在一屏内，实际被控制栏盖住。
          const availH = Math.max(0, scrollEl.clientHeight - gapPx * 2 - BOTTOM_BAR_CLEARANCE_PX);
          const fit = computeFit(snapshot.items, availW, availH);

          rootEl.style.setProperty('--bq-title-size', fit.fontPx + 'px');
          rootEl.style.setProperty('--bq-artist-size', (fit.fontPx * 0.78) + 'px');
          rootEl.style.setProperty('--bq-gap', fit.gapPx + 'px');
          rootEl.style.setProperty('--bq-bottom-clearance', BOTTOM_BAR_CLEARANCE_PX + 'px');

          listEl.style.gridTemplateColumns = 'repeat(' + fit.cols + ', minmax(0, 1fr))';
          if (fit.fits && fit.rows > 0) {
            listEl.style.height = '100%';
            listEl.style.gridTemplateRows = 'repeat(' + fit.rows + ', minmax(0, 1fr))';
          } else {
            listEl.style.height = 'auto';
            listEl.style.gridTemplateRows = '';
          }
        }

        // ---- 7) 高亮「正在播放」的那一格 ----------------------------
        // 不走 snapshot.currentIndex（那是读队列那一刻的位置，切歌后就过期了），
        // 而是每次对比实时状态：读当前歌曲，和每一格存的歌曲 DTO 用 isSameSong 比同一性。
        // ---- 7) 边框标记：正在播放（白色框）与下一首（浅白色框）----------------
        // 框加在每格的文字外层 .bq-label 上（不是整格）：
        //   - 正在播放：.is-current —— 2px 白色实线框，歌名加粗；
        //   - 下一首：  .is-next    —— 2px 浅白色（45% 不透明）框，弱一档，
        //     这样两框同屏时不会混淆，又都能一眼定位。若当前格同时也是「下一首」
        //     （单曲队列回绕等情况），优先按「正在播放」上白框。
        //
        // 判定顺序（先定正在播放的位置 currentPos，再算下一首 nextPos）：
        //   1) 优先 snapshot.currentIndex，但必须通过 isSameSong 本人确认
        //      （它能正确处理「同一首歌在队列里出现两次」的重复项）；
        //   2) 不通过就逐格 isSameSong 扫描（切歌后 currentIndex 已过期时走这条）；
        //   3) 两者都找不到（没在播、或当前歌曲不在队列里如电台/外部播放）则无框。
        // 下一首按循环模式算：单曲循环（one）没有下一首；其余模式顺延一格，
        // 到队尾时仅列表循环（all）才回绕到第一首，不循环（off）则没有下一首。
        function markCurrent() {
          if (disposed || !snapshot) return;
        
          const state = folium.playback.getState();
          const currentSong = state.song;
          const items = snapshot.items;
        
          // 第 1 步：定位正在播放的格子下标。
          let currentPos = -1;
          if (currentSong !== null && currentSong !== undefined && items.length > 0) {
            const ci = snapshot.currentIndex;
            if (Number.isInteger(ci) && ci >= 0 && ci < items.length && isSameSong(items[ci].song, currentSong)) {
              currentPos = ci;
            } else {
              for (let i = 0; i < items.length; i++) {
                if (isSameSong(items[i].song, currentSong)) { currentPos = i; break; }
              }
            }
          }
        
          // 第 2 步：按循环模式定位下一首。getLoopMode 老宿主可能没有，做能力探测兜底为 off；
          // 单曲队列只有一首时它的「下一首」就是自己，不重复上框。
          let nextPos = -1;
          if (currentPos >= 0 && items.length > 1) {
            let loopMode = 'off';
            try {
              if (typeof folium.playback.getLoopMode === 'function') loopMode = folium.playback.getLoopMode();
            } catch (error) { loopMode = 'off'; }
            if (loopMode !== 'one') {
              if (currentPos < items.length - 1) nextPos = currentPos + 1;
              else if (loopMode === 'all') nextPos = 0;
            }
          }
        
          // 第 3 步：上框。整格按钮保留 .current（首开滚动定位与 aria-current 用），
          // 文字外层切换 .is-current（白色框）/ .is-next（浅白色框）。
          for (let i = 0; i < rowEls.length; i++) {
            const isCur = i === currentPos;
            const isNext = i === nextPos;
            rowEls[i].classList.toggle('current', isCur);
            if (isCur) {
              rowEls[i].setAttribute('aria-current', 'true');
            } else {
              rowEls[i].removeAttribute('aria-current');
            }
            const labelEl = labelEls[i];
            if (labelEl) {
              labelEl.classList.toggle('is-current', isCur);
              labelEl.classList.toggle('is-next', isNext && !isCur);
              // 内联边框兜底：与上面的类名双保险，正在播放=白色框、下一首=浅白色框必然可见。
              labelEl.style.border = isCur ? '2px solid #ffffff' : (isNext ? '2px solid rgba(255, 255, 255, 0.45)' : '2px solid transparent');
            }
          }
        }

        // ---- 8) 点击播放的实现 ---------------------------------------
        async function playItem(item) {
          if (disposed) return;

          // playQueueItem(index, expectedRef)：
          //   index 是该项在队列里的绝对下标（FoliumQueueItem.index）；
          //   expectedRef 传这首歌的 ref 做「乐观校验」——如果读列表之后队列变了、
          //   这个下标已经不是这首歌了，宿主直接返回 false 不动播放，避免点错歌。
          //   ref 可能为 null（理论上队列里的歌都有），此时传 undefined 表示不校验。
          // 返回 Promise<boolean>：动作是否执行。外部 Stage 播放、越界等情况返回 false。
          let played = false;
          try {
            played = await folium.playback.playQueueItem(
              item.index,
              item.song.ref !== null && item.song.ref !== undefined ? item.song.ref : undefined,
            );
          } catch (error) {
            // 接口本身抛错（比如权限缺失、宿主还没就绪）：记到模组日志里，
            // 下面统一用 toast 告诉用户，不让异常冒泡成模组报错弹框。
            folium.log.error('playQueueItem failed', error);
          }

          if (disposed) return;

          if (!played) {
            folium.ui.toast(
              zh ? '无法播放这一项（队列可能已变化，或当前为外部播放）' : 'Could not play this item (the queue may have changed, or external playback is active)',
              { type: 'info', durationMs: 1800 },
            );
          }
          // 播放成功不需要 toast：宿主自己会显示切歌反馈，高亮也会跟着 songChanged 更新。
        }

        // ---- 9) 刷新：重新读整队并重渲染 -----------------------------
        function reload() {
          snapshot = readAllQueue(folium);
          render();
        }

        // ---- 10) 订阅宿主事件 -----------------------------------------
        // queueChanged：队列内容/顺序变了 → 整队重读 + 重渲染（事件负载里有 version，
        //   但直接重读 getQueue 最简单可靠，不依赖负载字段形状）。
        // songChanged：切歌了 → 只更新高亮，不重建列表（轻量）。
        // loopModeChanged：循环模式变了 → 只重算下一首的浅白框。
        // 窗口尺寸变化：ResizeObserver 监视滚动区（只受窗口尺寸影响的那个盒子），
        //   变化时只重排版（字号/列数），不重建格子。
        // 两个 folium.events 订阅的 disposer 保存下来，清理时调用
        //   （宿主在模组停用时也会替我们取消，但显式写全是好习惯）。
        const offQueueChanged = folium.events.on('playback.queueChanged', () => {
          reload();
        });
        const offSongChanged = folium.events.on('playback.songChanged', () => {
          markCurrent();
        });
        // 循环模式切换（单曲/列表/不循环）时，「下一首」的判定变了，只重算框、不重建列表。
        const offLoopModeChanged = folium.events.on('playback.loopModeChanged', () => {
          markCurrent();
        });

        const resizeObserver = new ResizeObserver(() => {
          applyLayout();
        });
        resizeObserver.observe(scrollEl);

        // ---- 11) 首次渲染 + 定位到当前歌曲 -----------------------------
        reload();

        // 页面打开时把当前歌曲那一格滚到视口中央，方便接着点。
        // 只在挂载时做这一次，且仅当列表确实发生了滚动（fits 时全部在一屏内，
        // scrollIntoView 只会是无操作，但这里显式判断免得在宿主页面上乱滚）。
        // 切歌时故意不自动滚动，免得打断用户正在翻看的列表。
        if (scrollEl.scrollHeight > scrollEl.clientHeight) {
          for (const btn of rowEls) {
            if (btn.classList.contains('current')) {
              btn.scrollIntoView({ block: 'center' });
              break;
            }
          }
        }

        // ---- 12) 清理函数 --------------------------------------------
        // 离开页面（或模组被禁用）时宿主调用这里返回的函数。
        return () => {
          disposed = true;
          resizeObserver.disconnect();
          offQueueChanged();
          offSongChanged();
          offLoopModeChanged();
          // DOM 由宿主回收容器时统一移除，这里不需要手动删节点。
        };
      },
    });
  }

  // 模组启用时先注册一次，首页导航里立刻出现入口。
  register();

  // ---- 命令面板入口 ---------------------------------------------------
  // 在命令面板（Ctrl/Cmd+K）里注册一条命令，方便不用鼠标翻页签也能打开本页。
  // run 里先 register 再 openHomeTab：register 是幂等的，重复调用无副作用。
  const command = folium.registries.commands.register({
    id: 'open',
    label: { 'zh-CN': '打开纯黑播放队列', en: 'Open Black Play Queue' },
    description: { 'zh-CN': '打开纯黑背景的播放队列页，多列铺满屏幕、字号随屏自适应，点击歌曲即可播放', en: 'Open the pure-black play queue page: multi-column full-screen grid with screen-adaptive text size; click a song to play it' },
    icon: 'list',
    keywords: ['queue', '播放队列', '纯黑', 'black'],
    run: () => {
      register();
      folium.ui.openHomeTab('queue');
    },
  });

  // ---- 模组级清理 -----------------------------------------------------
  // activate 返回的清理函数：模组停用/重载/卸载时执行。
  // 注销首页页签和命令后，宿主会自动关掉正在打开的页面并回收其挂载。
  return () => {
    handle?.unregister();
    handle = null;
    command.unregister();
  };
}

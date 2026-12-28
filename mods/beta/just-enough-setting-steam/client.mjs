// mods/Just-Enough-Setting-Steam/client.mjs
// Just-Enough-Setting Steam 的渲染入口（只做装配）。
//
// 它是 Just-Enough-Setting（JES）的附属模组：mod.json 的 depends 让宿主只在 JES 已启用时加载它；
// 界面主要出现在 JES 的设置里——通过 JES 公开的附加组件注册表（globalThis[Symbol.for('jes.addons.v1')]）
// 注册一栏「Steam」，由 JES 的设置面板把容器交过来挂载。同时自己也注册 settingsSections，
// 保证模组面板里它的那一行也能设置。
//
// 与 JES 的约定（见 JES README「配套模组 / 附加组件」）：一份通用注册表对象，里面按 id 注册
// { label, order?, mount(container, ctx) }；两个模组各带一份同样形状的 lib/addons.mjs，
// 惰性取同一个 globalThis 对象，谁先加载都可以。
//
// 同级导入都带上自己 URL 里的查询串：渲染进程的 ES 模块表按完整 URL 缓存，相对导入解析出来的 URL
// 会丢掉查询串，改完代码重载模组时会命中旧模块。详见 JES client.mjs 顶部的说明。

const VERSION = new URL(import.meta.url).search;

const { SETTINGS_SCHEMA } = await import(`./lib/config.mjs${VERSION}`);
const { createSteamController } = await import(`./lib/controller.mjs${VERSION}`);
const { createTranslator } = await import(`./lib/i18n.mjs${VERSION}`);
const { getAddonRegistry } = await import(`./lib/addons.mjs${VERSION}`);
const { mountSteamPage } = await import(`./ui/steam-page.mjs${VERSION}`);

export default function activate(folium) {
  // 只在主窗口挂界面：导出窗口里注册表是空实现、服务调用会抛错。
  if (folium.env.context !== 'main') return undefined;

  const log = folium.log;
  const translator = (locale) => createTranslator(locale || document.documentElement.lang || navigator.language);

  let controller = null;

  // 自己模组行里的设置分区：既是设置句柄的来源（Steam 选项住在本模组的宿主设置里），
  // 也让模组面板里能直接设置。
  const section = folium.registries.settingsSections.register({
    id: 'steam',
    label: { 'zh-CN': 'Steam', en: 'Steam' },
    description: {
      'zh-CN': 'Steam 登录、连接状态与「正在玩」的片段编排（Just-Enough-Setting 的附属模组；装了它，JES 设置里也会多出一栏「Steam」）。',
      en: 'Steam sign-in, connection status and the “playing” fragment layout (an add-on of Just-Enough-Setting; once installed, JES settings also get a “Steam” tab).',
    },
    settings: SETTINGS_SCHEMA,
    settingsPanel: (container, ctx) => mountSteamPage(container, {
      folium,
      controller,
      t: translator(ctx?.locale),
      variant: 'section',
    }),
  });

  controller = createSteamController({ folium, settings: section.settings, log });

  // 注册进 JES 的附加组件注册表：JES 的设置界面会多出一栏「Steam」，容器交给这边挂载。
  const addon = getAddonRegistry().register({
    id: 'steam',
    label: { 'zh-CN': 'Steam', en: 'Steam' },
    order: 10,
    mount: (container, ctx) => mountSteamPage(container, {
      folium,
      controller,
      t: translator(),
      variant: ctx?.variant ?? 'page',
    }),
  });

  // 命令面板里的开关（功能动作都要能从命令面板直接叫到）。
  try {
    folium.registries.commands.register({
      id: 'toggle-steam',
      label: { 'zh-CN': '开关 Steam 状态', en: 'Toggle Steam status' },
      description: { 'zh-CN': '把「正在玩」发到 Steam 好友列表，或停下来。', en: 'Report the “playing” line to Steam, or stop.' },
      keywords: ['steam', 'playing', '正在玩', '状态', '开关'],
      run: () => {
        const next = !controller.getConfig().options.steamEnabled;
        controller.setOption('steamEnabled', next);
        return { message: translator()(next ? 'message.steamEnabledOn' : 'message.steamEnabledOff') };
      },
    });
  } catch (error) {
    log?.warn?.('steam toggle command could not be registered', error);
  }

  controller.start();

  return () => {
    try {
      addon?.dispose?.();
    } catch { /* noop */ }
    controller.dispose();
  };
}

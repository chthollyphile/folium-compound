'use strict';

// 桌面宠物主进程 · 右键菜单模板（纯模板构造，点击回调由主进程注入）。
// 只保留高频快捷动作；低频设置项统一收口到「桌宠设置中心」，避免三处入口重复同步。
function buildPetContextMenuTemplate(ctx = {}) {
  const {
    config,
    restMode,
    companionInfo,
    nextSize,
    modVersion,
    skinLabel,
    triggerInteraction,
    triggerRandomEmote,
    fileLog,
    setRestMode,
    openManagerWindow,
    buildPlaybackMenu,
    setLocked,
    setAlwaysOnTop,
    setSize,
    resetPosition,
    setVisible,
  } = ctx;
  const interactionMenu = config.skin === 'lulu'
    ? {
        label: '和噜噜互动',
        submenu: [
          {
            label: '摸摸头',
            click: () => triggerInteraction('pat', 'menu'),
          },
          {
            label: '喂个橘子',
            click: () => triggerInteraction('orange', 'menu'),
          },
          {
            label: '泡个澡',
            click: () => triggerInteraction('bath', 'menu'),
          },
          {
            label: '随机表情动作',
            click: () => triggerRandomEmote('menu'),
          },
          { type: 'separator' },
          {
            label: restMode ? '结束歇息' : '陪我歇会儿',
            click: () => setRestMode(!restMode),
          },
        ],
      }
    : null;
  const items = [
    { label: `${skinLabel(config.skin)}${companionInfo && companionInfo.label ? ` · ${companionInfo.label}` : ''}`, enabled: false },
    {
      label: '桌宠设置中心…',
      click: () => {
        fileLog('menu manage-skins settings-center');
        openManagerWindow('settings');
      },
    },
    {
      label: '听歌陪伴周报…',
      click: () => {
        fileLog('menu open listening report');
        openManagerWindow('listening');
      },
    },
    buildPlaybackMenu(),
    ...(interactionMenu ? [interactionMenu] : []),
    { type: 'separator' },
    {
      label: '鼠标穿透',
      type: 'checkbox',
      checked: config.locked,
      click: (item) => setLocked(item.checked),
    },
    {
      label: '窗口置顶',
      type: 'checkbox',
      checked: config.alwaysOnTop,
      click: (item) => setAlwaysOnTop(item.checked),
    },
    {
      label: `大小：${config.size}px → ${nextSize}px`,
      click: () => {
        fileLog(`menu cycle-size ${config.size} -> ${nextSize}`);
        setSize(nextSize);
      },
    },
    {
      label: '重置位置到右下角',
      click: () => {
        fileLog('menu reset-position');
        resetPosition();
      },
    },
    { type: 'separator' },
    { label: '隐藏桌宠', click: () => setVisible(false) },
    { type: 'separator' },
    { label: `桌面宠物 v${modVersion}`, enabled: false },
  ];
  return items;
}

module.exports = { buildPetContextMenuTemplate };
(() => {
  'use strict';

  // 桌面宠物 · 桌宠设置中心（纯本地 DOM，无外部依赖）：桌宠设置 + 形象管理 + 听歌陪伴 三个标签页

  const api = window.desktopPetManager;
  const HEX_COLOR_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
  const STATES = [
    { state: 'idle', label: '待机', desc: '没有播放歌曲，或桌宠安静待机时显示。' },
    { state: 'play', label: '听歌', desc: 'Folia 正在播放时显示，会跟着节奏轻轻摆动。' },
    { state: 'sleep', label: '休息', desc: '暂停或停止播放时显示，并飘出 Zzz。' },
    { state: 'happy', label: '开心', desc: '用鼠标点一下桌宠时短暂显示，并冒小爱心。' },
  ];

  const els = {
    toast: document.getElementById('toast'),
    tabButtons: Array.from(document.querySelectorAll('.tabs [role="tab"]')),
    tabsNav: document.querySelector('.tabs'),
    panelSettings: document.getElementById('panelSettings'),
    panelSkins: document.getElementById('panelSkins'),
    panelListening: document.getElementById('panelListening'),
    listeningRefreshBtn: document.getElementById('listeningRefreshBtn'),
    listeningExportBtn: document.getElementById('listeningExportBtn'),
    listenGreeting: document.getElementById('listenGreeting'),
    listenSubtext: document.getElementById('listenSubtext'),
    listenCompanion: document.getElementById('listenCompanion'),
    listenTodayTime: document.getElementById('listenTodayTime'),
    listenTodayMeta: document.getElementById('listenTodayMeta'),
    listenWeekTime: document.getElementById('listenWeekTime'),
    listenWeekMeta: document.getElementById('listenWeekMeta'),
    listenAllTime: document.getElementById('listenAllTime'),
    listenAllTimeMeta: document.getElementById('listenAllTimeMeta'),
    listenWeekTitle: document.getElementById('listenWeekTitle'),
    listenWeekRange: document.getElementById('listenWeekRange'),
    listenPrevWeekBtn: document.getElementById('listenPrevWeekBtn'),
    listenNextWeekBtn: document.getElementById('listenNextWeekBtn'),
    listenBars: document.getElementById('listenBars'),
    listenActiveDays: document.getElementById('listenActiveDays'),
    listenActiveDaysSub: document.getElementById('listenActiveDaysSub'),
    listenAverage: document.getElementById('listenAverage'),
    listenPeakHour: document.getElementById('listenPeakHour'),
    listenPeakHourSub: document.getElementById('listenPeakHourSub'),
    listenLongest: document.getElementById('listenLongest'),
    listenTopSongs: document.getElementById('listenTopSongs'),
    listenTopArtists: document.getElementById('listenTopArtists'),
    listenWeekPlays: document.getElementById('listenWeekPlays'),
    listenWeekPauses: document.getElementById('listenWeekPauses'),
    listenWeekSkips: document.getElementById('listenWeekSkips'),
    listenWeekUnique: document.getElementById('listenWeekUnique'),
    listenCompanionDays: document.getElementById('listenCompanionDays'),
    listenAllDays: document.getElementById('listenAllDays'),
    listenAllPlays: document.getElementById('listenAllPlays'),
    listenAllActions: document.getElementById('listenAllActions'),
    settingsSaveState: document.getElementById('settingsSaveState'),
    settingControls: Array.from(document.querySelectorAll('[data-setting]')),
    skinSelect: document.getElementById('skinSelect'),
    lyricColorPicker: document.getElementById('lyricColorPicker'),
    lyricColorText: document.getElementById('lyricColorText'),
    lyricColorSwatches: document.getElementById('lyricColorSwatches'),
    importSingleBtn: document.getElementById('importSingleBtn'),
    resetSettingsBtn: document.getElementById('resetSettingsBtn'),
    openFolderBtn: document.getElementById('openFolderBtn'),
    closeBtn: document.getElementById('closeBtn'),
    skinCount: document.getElementById('skinCount'),
    skinList: document.getElementById('skinList'),
    emptyState: document.getElementById('emptyState'),
    editor: document.getElementById('editor'),
    previewShell: document.querySelector('.preview-shell'),
    previewArt: document.getElementById('previewArt'),
    activeRibbon: document.getElementById('activeRibbon'),
    nameInput: document.getElementById('nameInput'),
    saveNameBtn: document.getElementById('saveNameBtn'),
    builtinBadge: document.getElementById('builtinBadge'),
    modeBadge: document.getElementById('modeBadge'),
    customIdBadge: document.getElementById('customIdBadge'),
    editorDesc: document.getElementById('editorDesc'),
    activateBtn: document.getElementById('activateBtn'),
    copyBtn: document.getElementById('copyBtn'),
    deleteBtn: document.getElementById('deleteBtn'),
    deleteHint: document.getElementById('deleteHint'),
    builtinNotice: document.getElementById('builtinNotice'),
    editorBody: document.getElementById('editorBody'),
  };

  const store = {
    skins: [],
    activeSkin: 'lulu',
    selectedId: '',
    busy: false,
    confirmDeleteId: null,
    confirmTimer: null,
    confirmReset: false,
    confirmResetTimer: null,
    config: null,
    activeTab: 'settings',
    saveSeq: 0,
    saveChain: Promise.resolve(),
    saveStateTimer: null,
    pendingKeys: new Map(),
    listeningReport: null,
    listeningWeekOffset: 0,
    listeningSeq: 0,
    listeningPollTimer: null,
    listeningExporting: false,
  };
  let toastTimer = null;

  function currentSkin() {
    return store.skins.find((skin) => skin.id === store.selectedId) || null;
  }

  function showToast(message, kind = 'info', duration = 3200) {
    if (!els.toast || !message) return;
    if (toastTimer) clearTimeout(toastTimer);
    els.toast.textContent = String(message);
    els.toast.className = `toast show ${kind === 'error' ? 'error' : kind === 'success' ? 'success' : ''}`.trim();
    toastTimer = setTimeout(() => {
      toastTimer = null;
      els.toast.classList.remove('show');
    }, duration);
  }

  function setBusy(busy) {
    store.busy = Boolean(busy);
    document.body.classList.toggle('is-busy', store.busy);
  }

  function resetDeleteConfirm() {
    if (store.confirmTimer) {
      clearTimeout(store.confirmTimer);
      store.confirmTimer = null;
    }
    store.confirmDeleteId = null;
    if (els.deleteBtn) {
      els.deleteBtn.classList.remove('confirming');
      els.deleteBtn.textContent = '删除';
    }
    if (els.deleteHint) els.deleteHint.textContent = '';
  }

  function resetSettingsConfirm() {
    if (store.confirmResetTimer) {
      clearTimeout(store.confirmResetTimer);
      store.confirmResetTimer = null;
    }
    store.confirmReset = false;
    if (els.resetSettingsBtn) {
      els.resetSettingsBtn.classList.remove('btn-danger', 'confirming');
      els.resetSettingsBtn.classList.add('btn-ghost');
      els.resetSettingsBtn.textContent = '恢复默认';
    }
  }

  async function handleResetSettings() {
    if (!els.resetSettingsBtn) return;
    if (store.busy) return;
    if (!store.confirmReset) {
      store.confirmReset = true;
      els.resetSettingsBtn.classList.remove('btn-ghost');
      els.resetSettingsBtn.classList.add('btn-danger', 'confirming');
      els.resetSettingsBtn.textContent = '再点一次确认恢复';
      store.confirmResetTimer = setTimeout(resetSettingsConfirm, 4000);
      return;
    }
    resetSettingsConfirm();
    await perform(async () => {
      // 先等已排队的设置保存结束，再整体恢复默认，避免旧响应把默认值改回去。
      try {
        await store.saveChain;
      } catch {
        // 等待失败不阻挡恢复默认
      }
      const result = await api.resetSettings();
      store.pendingKeys.clear();
      applyPayload(result, {
        forceConfig: true,
        toast: '已恢复默认设置（保留当前形象与窗口位置）',
      });
      return result;
    });
  }

  async function perform(task) {
    if (store.busy) return null;
    setBusy(true);
    try {
      return await task();
    } catch (error) {
      showToast(String((error && error.message) || error || '操作失败'), 'error', 5000);
      return null;
    } finally {
      setBusy(false);
    }
  }

  // ---------- 标签页 ----------

  function normalizeTab(tab) {
    return tab === 'skins' || tab === 'listening' ? tab : 'settings';
  }

  function setActiveTab(tab, options = {}) {
    const next = normalizeTab(tab);
    const entering = store.activeTab !== next;
    store.activeTab = next;
    for (const button of els.tabButtons) {
      const active = button.dataset.tab === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
      if (active && options.focus) button.focus();
    }
    if (els.panelSettings) els.panelSettings.hidden = next !== 'settings';
    if (els.panelSkins) els.panelSkins.hidden = next !== 'skins';
    if (els.panelListening) els.panelListening.hidden = next !== 'listening';
    if (els.openFolderBtn) els.openFolderBtn.hidden = next !== 'skins';
    document.documentElement.dataset.tab = next;
    if (store.listeningPollTimer) {
      clearInterval(store.listeningPollTimer);
      store.listeningPollTimer = null;
    }
    if (next === 'listening') {
      if (entering || options.resetWeek) store.listeningWeekOffset = 0;
      loadListeningReport(store.listeningWeekOffset, { silent: !store.listeningReport });
      store.listeningPollTimer = setInterval(() => {
        if (store.activeTab !== 'listening') return;
        loadListeningReport(store.listeningWeekOffset, { silent: true });
      }, 15000);
    }
  }

  // ---------- 设置面板 ----------

  function normalizeHexColor(value) {
    const match = HEX_COLOR_RE.exec(String(value == null ? '' : value).trim());
    if (!match) return '';
    const hex = match[1].toLowerCase();
    const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex;
    return `#${full}`;
  }

  function setSaveState(state) {
    if (!els.settingsSaveState) return;
    if (store.saveStateTimer) {
      clearTimeout(store.saveStateTimer);
      store.saveStateTimer = null;
    }
    if (state === 'saving') {
      els.settingsSaveState.textContent = '保存中…';
      els.settingsSaveState.className = 'save-state is-saving';
      return;
    }
    if (state === 'saved') {
      els.settingsSaveState.textContent = '已保存';
      els.settingsSaveState.className = 'save-state';
      store.saveStateTimer = setTimeout(() => {
        store.saveStateTimer = null;
        if (els.settingsSaveState) els.settingsSaveState.textContent = '已同步';
      }, 1600);
      return;
    }
    if (state === 'error') {
      els.settingsSaveState.textContent = '保存失败';
      els.settingsSaveState.className = 'save-state is-error';
      return;
    }
    els.settingsSaveState.textContent = '已同步';
    els.settingsSaveState.className = 'save-state';
  }

  function updateColorControls(value, options = {}) {
    const normalized = normalizeHexColor(value) || '#ffffff';
    if (els.lyricColorPicker) els.lyricColorPicker.value = normalized;
    if (
      els.lyricColorText &&
      (options.forceText || document.activeElement !== els.lyricColorText)
    ) {
      els.lyricColorText.value = normalized;
    }
    if (els.lyricColorSwatches) {
      for (const button of els.lyricColorSwatches.querySelectorAll('.swatch')) {
        const selected = button.dataset.color === normalized;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
    }
  }

  function renderSkinSelect() {
    if (!els.skinSelect) return;
    const current = String(store.activeSkin || (store.config && store.config.skin) || '');
    const entries = store.skins.map((skin) => ({
      id: skin.id,
      label: skin.builtin ? skin.name : `${skin.name}（自定义）`,
    }));
    if (current && !entries.some((entry) => entry.id === current)) {
      entries.unshift({ id: current, label: current });
    }
    els.skinSelect.replaceChildren();
    for (const entry of entries) {
      const option = document.createElement('option');
      option.value = entry.id;
      option.textContent = entry.label;
      els.skinSelect.appendChild(option);
    }
    if (entries.some((entry) => entry.id === current)) els.skinSelect.value = current;
  }

  function applyConfig(config, options = {}) {
    if (!config || typeof config !== 'object') return;
    const forceAll = Boolean(options.force);
    const forceKeys = options.forceKeys instanceof Set ? options.forceKeys : null;
    store.config = { ...(store.config || {}), ...config };
    for (const control of els.settingControls) {
      const key = control.dataset.setting;
      if (!key || key === 'skin' || !(key in store.config)) continue;
      if (store.pendingKeys.has(key)) continue;
      const force = forceAll || Boolean(forceKeys && forceKeys.has(key));
      if (control.type === 'checkbox') {
        control.checked = Boolean(store.config[key]);
        continue;
      }
      if (control.tagName === 'SELECT') {
        control.value = String(store.config[key]);
        continue;
      }
      if (force || document.activeElement !== control) {
        if (key === 'lyricColor') {
          control.value = normalizeHexColor(store.config[key]) || '#ffffff';
        } else {
          control.value = String(store.config[key]);
        }
      }
    }
    renderSkinSelect();
    if (!store.pendingKeys.has('lyricColor')) {
      updateColorControls(normalizeHexColor(store.config.lyricColor) || '#ffffff', {
        forceText: forceAll || Boolean(forceKeys && forceKeys.has('lyricColor')),
      });
    }
  }

  function readSettingValue(control) {
    const key = control.dataset.setting;
    if (control.type === 'checkbox') return Boolean(control.checked);
    if (control.tagName === 'SELECT') {
      if (key === 'luluOutfitIntervalMin') {
        const minutes = Number(control.value);
        if (!Number.isFinite(minutes)) throw new Error('请选择有效的轮换间隔');
        return minutes;
      }
      return String(control.value || '');
    }
    if (control.type === 'number') {
      let number = Number(control.value);
      if (control.value === '' || !Number.isFinite(number)) throw new Error('请输入有效数字');
      const min = control.min !== '' ? Number(control.min) : -Infinity;
      const max = control.max !== '' ? Number(control.max) : Infinity;
      if (number < min) number = min;
      if (number > max) number = max;
      return Math.round(number);
    }
    if (key === 'lyricColor') {
      const color = normalizeHexColor(control.value);
      if (!color) throw new Error('请输入有效的十六进制颜色，例如 #ffffff');
      return color;
    }
    return String(control.value == null ? '' : control.value);
  }

  function saveSettingsPatch(patch) {
    const keys = Object.keys(patch || {});
    if (!keys.length) return Promise.resolve(true);
    const seq = ++store.saveSeq;
    for (const key of keys) store.pendingKeys.set(key, seq);
    setSaveState('saving');
    store.saveChain = store.saveChain.then(async () => {
      try {
        const result = await api.saveSettings(patch);
        if (!result || result.ok !== true) {
          throw new Error((result && result.error) || '保存失败');
        }
        // 只清理仍属于本次保存的键；同一设置连续修改时，旧响应不能把新值顶回旧值。
        for (const key of keys) {
          if (store.pendingKeys.get(key) === seq) store.pendingKeys.delete(key);
        }
        applyPayload(result, {
          preferSelectedId: store.selectedId,
          forceConfigKeys: keys,
        });
        if (seq === store.saveSeq) setSaveState('saved');
        return true;
      } catch (error) {
        for (const key of keys) {
          if (store.pendingKeys.get(key) === seq) store.pendingKeys.delete(key);
        }
        if (seq === store.saveSeq) setSaveState('error');
        showToast(`保存设置失败：${String((error && error.message) || error || '未知错误')}`, 'error', 5000);
        try {
          const latest = await api.list();
          if (latest && latest.ok) {
            applyPayload(latest, { preferSelectedId: store.selectedId, forceConfig: true });
          }
        } catch {
          // 恢复最新配置失败时保留错误提示
        }
        return false;
      }
    });
    return store.saveChain;
  }

  async function handleSettingChange(control) {
    if (!control || !control.dataset.setting) return;
    const key = control.dataset.setting;
    let value;
    try {
      value = readSettingValue(control);
    } catch (error) {
      showToast(String((error && error.message) || error || '输入无效'), 'error', 3600);
      if (store.config) applyConfig(store.config, { force: true });
      return;
    }
    await saveSettingsPatch({ [key]: value });
  }

  function applyPayload(response, options = {}) {
    const {
      preferSelectedId = null,
      deletedId = null,
      toast = null,
      forceConfig = false,
      forceConfigKeys = null,
    } = options;
    if (!response || response.ok !== true) {
      if (!response || !response.cancelled) {
        showToast((response && response.error) || '操作失败', 'error', 5000);
      }
      return false;
    }
    const nextSkins = Array.isArray(response.skins) ? response.skins : store.skins;
    const nextActive = String(response.activeSkin || store.activeSkin || 'lulu');
    const skinSignature = JSON.stringify({ active: nextActive, skins: nextSkins });
    const previousSkinSignature = JSON.stringify({ active: store.activeSkin, skins: store.skins });
    store.skins = nextSkins;
    store.activeSkin = nextActive;
    let nextSelected = store.selectedId;
    if (preferSelectedId && store.skins.some((skin) => skin.id === preferSelectedId)) {
      nextSelected = preferSelectedId;
    }
    if (deletedId && nextSelected === deletedId) {
      nextSelected = response.selectedId || store.activeSkin || (store.skins[0] && store.skins[0].id) || '';
    }
    if (!store.skins.some((skin) => skin.id === nextSelected)) {
      nextSelected = store.activeSkin;
    }
    if (!store.skins.some((skin) => skin.id === nextSelected)) {
      nextSelected = store.skins[0] ? store.skins[0].id : '';
    }
    const selectedChanged = nextSelected !== store.selectedId;
    if (selectedChanged) resetDeleteConfirm();
    store.selectedId = nextSelected;
    if (response.config && typeof response.config === 'object') {
      applyConfig(response.config, {
        force: forceConfig === true,
        forceKeys: Array.isArray(forceConfigKeys) ? new Set(forceConfigKeys) : null,
      });
    } else {
      renderSkinSelect();
    }
    if (response.listening && typeof response.listening === 'object') {
      const incomingOffset = Number(response.listening.weekOffset) || 0;
      if (
        !store.listeningReport ||
        store.activeTab !== 'listening' ||
        incomingOffset === store.listeningWeekOffset
      ) {
        renderListening(response.listening);
      }
    }
    if (skinSignature !== previousSkinSignature || selectedChanged) render();
    if (toast) showToast(toast, 'success');
    return true;
  }

  // ---------- 左侧列表 ----------

  function renderList() {
    els.skinCount.textContent = String(store.skins.length);
    els.skinList.replaceChildren();
    for (const skin of store.skins) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `skin-item${skin.id === store.selectedId ? ' active' : ''}`;
      item.dataset.id = skin.id;
      item.setAttribute('role', 'listitem');
      item.setAttribute('aria-current', skin.id === store.selectedId ? 'true' : 'false');

      const thumb = document.createElement('span');
      thumb.className = 'skin-thumb checker';
      if (skin.previewUrl) {
        const img = document.createElement('img');
        img.alt = '';
        img.draggable = false;
        img.addEventListener('error', () => thumb.classList.add('broken'));
        img.src = skin.previewUrl;
        thumb.appendChild(img);
      } else if (skin.builtin) {
        thumb.classList.add('placeholder-3d');
        thumb.textContent = '3D';
      } else {
        thumb.classList.add('broken');
      }

      const info = document.createElement('span');
      info.className = 'skin-info';
      const name = document.createElement('span');
      name.className = 'skin-name';
      name.textContent = skin.name;
      const meta = document.createElement('span');
      meta.className = 'skin-meta';
      if (skin.active) {
        const using = document.createElement('span');
        using.className = 'mini-badge using';
        using.textContent = '使用中';
        meta.appendChild(using);
      }
      if (skin.builtin) {
        const builtin = document.createElement('span');
        builtin.className = 'mini-badge builtin';
        builtin.textContent = '内置 3D';
        meta.appendChild(builtin);
      } else {
        const mode = document.createElement('span');
        mode.className = 'mini-badge';
        mode.textContent = skin.mode === 'single' ? '单图' : '四态';
        meta.appendChild(mode);
      }
      info.append(name, meta);

      const dot = document.createElement('span');
      dot.className = 'selected-dot';
      item.append(thumb, info, dot);
      els.skinList.appendChild(item);
    }
  }

  // ---------- 状态卡片 ----------

  function createStateCard(skin, info, options = {}) {
    const { editable = false } = options;
    const card = document.createElement('div');
    card.className = 'state-card';
    card.dataset.state = info.state;

    const head = document.createElement('div');
    head.className = 'state-head';
    const label = document.createElement('span');
    label.className = 'state-name';
    label.textContent = info.label;
    const code = document.createElement('span');
    code.className = 'state-code';
    code.textContent = info.state;
    head.append(label, code);

    const desc = document.createElement('p');
    desc.className = 'state-desc';
    desc.textContent = info.desc;

    const src = (skin.assets && (skin.assets[info.state] || skin.assets.idle)) || skin.previewUrl || '';
    const hasOwn = Boolean(skin.assets && skin.assets[info.state]);
    const singleShare = skin.mode === 'single' && info.state !== 'idle';
    const preview = document.createElement('div');
    preview.className = 'state-preview checker';
    if (!hasOwn && info.state !== 'idle' && !singleShare) preview.classList.add('fallback');
    if (src) {
      const img = document.createElement('img');
      img.alt = `${skin.name} · ${info.label}`;
      img.draggable = false;
      img.addEventListener('error', () => {
        img.style.opacity = '0.25';
      });
      img.src = src;
      preview.appendChild(img);
    }
    if (!hasOwn) {
      const badge = document.createElement('span');
      badge.className = 'state-fallback';
      badge.textContent = singleShare ? '单图共用' : '未设置 · 使用待机图';
      preview.appendChild(badge);
    }

    const foot = document.createElement('div');
    foot.className = 'state-foot';
    const file = document.createElement('span');
    file.className = 'state-file';
    const assetFile = skin.assetFiles && skin.assetFiles[info.state];
    if (assetFile) {
      file.textContent = assetFile;
    } else {
      file.textContent = singleShare ? '单图共用' : '使用待机图';
    }
    foot.appendChild(file);

    if (editable) {
      const actions = document.createElement('div');
      actions.className = 'state-actions';
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'btn btn-secondary btn-sm';
      choose.dataset.action = 'choose-state';
      choose.dataset.state = info.state;
      choose.textContent = '选择图片';
      actions.appendChild(choose);
      if (info.state !== 'idle') {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'btn btn-ghost btn-sm';
        clear.dataset.action = 'clear-state';
        clear.dataset.state = info.state;
        clear.textContent = '清除';
        clear.disabled = !hasOwn;
        clear.title = hasOwn ? '清除后该状态会使用待机图' : '当前已经使用待机图';
        actions.appendChild(clear);
      }
      foot.appendChild(actions);
    }

    card.append(head, desc, preview, foot);
    return card;
  }

  function renderEditorBody(skin) {
    els.editorBody.replaceChildren();

    if (skin.builtin) {
      const banner = document.createElement('div');
      banner.className = 'mode-banner builtin-3d-card';
      const bannerText = document.createElement('div');
      const pill = document.createElement('span');
      pill.className = 'mode-pill';
      pill.textContent = '实时 3D';
      const title = document.createElement('h3');
      title.textContent = '3D 噜噜形象';
      const text = document.createElement('p');
      text.textContent =
        '由实时 3D 模型渲染：支持 10 套造型换装、黑胶唱片封面、摸摸头 / 喂橘子 / 泡澡、自主行为与桌面散步。WebGL 不可用时只会提示重试，不再回退 2D 图片。';
      bannerText.append(pill, title, text);
      banner.appendChild(bannerText);
      els.editorBody.appendChild(banner);
      return;
    }

    if (skin.mode === 'states') {
      const grid = document.createElement('div');
      grid.className = 'state-grid';
      const editable = true;
      for (const info of STATES) {
        grid.appendChild(createStateCard(skin, info, { editable }));
      }
      els.editorBody.appendChild(grid);
      return;
    }

    // 单图模式：一个共用横幅 + 四态预览（不可单独替换，需要先转换）
    const banner = document.createElement('div');
    banner.className = 'mode-banner';
    const bannerText = document.createElement('div');
    const pill = document.createElement('span');
    pill.className = 'mode-pill';
    pill.textContent = '单图模式';
    const title = document.createElement('h3');
    title.textContent = '四种状态共用同一张图片';
    const text = document.createElement('p');
    text.textContent =
      '适合照片、表情包和动图。想给「听歌」「休息」等状态单独换图时，点右侧「改成按状态替换」即可。';
    bannerText.append(pill, title, text);

    const actions = document.createElement('div');
    actions.className = 'mode-actions';
    const replace = document.createElement('button');
    replace.type = 'button';
    replace.className = 'btn btn-primary btn-sm';
    replace.dataset.action = 'replace-single';
    replace.textContent = '更换这张图片';
    const convert = document.createElement('button');
    convert.type = 'button';
    convert.className = 'btn btn-secondary btn-sm';
    convert.dataset.action = 'convert-states';
    convert.textContent = '改成按状态替换';
    actions.append(replace, convert);
    banner.append(bannerText, actions);
    els.editorBody.appendChild(banner);

    const grid = document.createElement('div');
    grid.className = 'state-grid';
    for (const info of STATES) {
      grid.appendChild(createStateCard(skin, info, { editable: false }));
    }
    els.editorBody.appendChild(grid);
  }

  function renderEditor() {
    const skin = currentSkin();
    if (!skin) {
      els.editor.hidden = true;
      els.emptyState.hidden = false;
      return;
    }
    els.emptyState.hidden = true;
    els.editor.hidden = false;

    resetDeleteConfirm();

    els.previewShell.classList.remove('broken');
    els.previewShell.classList.toggle('is-builtin-3d', Boolean(skin.builtin));
    if (skin.previewUrl) {
      els.previewArt.src = skin.previewUrl;
    } else {
      els.previewArt.removeAttribute('src');
      if (!skin.builtin) els.previewShell.classList.add('broken');
    }
    els.activeRibbon.hidden = !skin.active;

    els.nameInput.value = skin.name;
    els.nameInput.disabled = Boolean(skin.builtin);
    els.saveNameBtn.hidden = Boolean(skin.builtin);

    els.builtinBadge.hidden = !skin.builtin;
    els.modeBadge.textContent = skin.builtin ? '3D 实时形象' : skin.mode === 'single' ? '单图模式' : '四态模式';
    els.customIdBadge.textContent = skin.builtin ? '随模组内置' : skin.id;

    if (skin.builtin) {
      els.editorDesc.textContent = `${skin.name} 是随模组内置的实时 3D 形象。可以直接设为当前形象；不再提供 2D 图片、复制或改图。`;
    } else if (skin.mode === 'single') {
      els.editorDesc.textContent =
        '单图模式：待机、听歌、休息、开心都显示这一张图，播放/点击的摇晃、Zzz、小爱心等效果会继续叠加。';
    } else {
      els.editorDesc.textContent =
        '按状态替换：四个状态可以各自指定图片；非待机状态点「清除」后会回退使用待机图。支持 PNG、GIF、APNG、WebP、JPEG。';
    }

    els.activateBtn.disabled = Boolean(skin.active);
    els.activateBtn.textContent = skin.active ? '当前使用中' : '设为当前形象';
    els.copyBtn.textContent = '复制';
    els.copyBtn.hidden = Boolean(skin.builtin);
    els.deleteBtn.hidden = Boolean(skin.builtin);
    els.builtinNotice.hidden = !skin.builtin;

    renderEditorBody(skin);
  }

  function render() {
    renderList();
    renderEditor();
  }

  // ---------- 操作 ----------

  async function handleImportSingle() {
    const result = await perform(() => api.importSingle());
    if (!result || result.cancelled) return;
    const created = result.skins && result.skins.find((skin) => skin.id === result.selectedId);
    applyPayload(result, {
      preferSelectedId: result.selectedId,
      toast: created ? `已导入形象「${created.name}」` : '已导入新形象',
    });
  }

  async function handleActivate() {
    const skin = currentSkin();
    if (!skin || skin.active) return;
    const result = await perform(() => api.activate(skin.id));
    if (!result) return;
    applyPayload(result, { preferSelectedId: skin.id, toast: `已切换为「${skin.name}」` });
  }

  async function handleCopy() {
    const skin = currentSkin();
    if (!skin || skin.builtin) return;
    const result = await perform(() => api.copyCustom(skin.id));
    if (!result) return;
    if (!applyPayload(result, { preferSelectedId: result.selectedId })) return;
    const created = store.skins.find((item) => item.id === result.selectedId);
    showToast(created ? `已创建「${created.name}」` : '已复制形象', 'success');
  }

  async function handleDelete() {
    const skin = currentSkin();
    if (!skin || skin.builtin) return;
    if (store.confirmDeleteId !== skin.id) {
      resetDeleteConfirm();
      store.confirmDeleteId = skin.id;
      els.deleteBtn.classList.add('confirming');
      els.deleteBtn.textContent = '再点一次确认删除';
      els.deleteHint.textContent = '删除后无法恢复，对应的图片文件会一起移除';
      store.confirmTimer = setTimeout(() => resetDeleteConfirm(), 4000);
      return;
    }
    resetDeleteConfirm();
    const result = await perform(() => api.deleteSkin(skin.id));
    if (!result) return;
    applyPayload(result, { deletedId: skin.id, toast: `已删除「${skin.name}」` });
  }

  async function handleSaveName() {
    const skin = currentSkin();
    if (!skin || skin.builtin) return;
    const nextName = els.nameInput.value.trim();
    if (!nextName) {
      showToast('形象名称不能为空', 'error');
      els.nameInput.focus();
      return;
    }
    if (nextName === skin.name) {
      showToast('名称没有变化');
      return;
    }
    const result = await perform(() => api.rename(skin.id, nextName));
    if (!result) return;
    applyPayload(result, { preferSelectedId: skin.id, toast: '名称已保存' });
  }

  async function handleEditorAction(action, state) {
    const skin = currentSkin();
    if (!skin || skin.builtin) return;
    if (action === 'replace-single') {
      const result = await perform(() => api.replaceSingle(skin.id));
      if (!result || result.cancelled) return;
      applyPayload(result, { preferSelectedId: skin.id, toast: '单图已更新' });
      return;
    }
    if (action === 'convert-states') {
      const result = await perform(() => api.convertToStates(skin.id));
      if (!result) return;
      applyPayload(result, {
        preferSelectedId: skin.id,
        toast: '已改为按状态替换，可以分别设置四个状态了',
      });
      return;
    }
    if (action === 'choose-state' && state) {
      const info = STATES.find((item) => item.state === state);
      const result = await perform(() => api.setStateImage(skin.id, state));
      if (!result || result.cancelled) return;
      applyPayload(result, {
        preferSelectedId: skin.id,
        toast: `已更新「${info ? info.label : state}」图片`,
      });
      return;
    }
    if (action === 'clear-state' && state) {
      const info = STATES.find((item) => item.state === state);
      const result = await perform(() => api.clearState(skin.id, state));
      if (!result) return;
      applyPayload(result, {
        preferSelectedId: skin.id,
        toast: `已清除「${info ? info.label : state}」，将使用待机图`,
      });
    }
  }

  async function handleOpenFolder() {
    const result = await perform(() => api.openFolder());
    if (!result) return;
    if (result.ok) {
      showToast('已打开自定义形象保存文件夹');
    } else {
      showToast(result.error || '无法打开文件夹', 'error');
    }
  }

  // ---------- 听歌陪伴 ----------

  function formatDuration(ms) {
    const value = Math.max(0, Number(ms) || 0);
    if (value <= 0) return '0 分钟';
    const totalSeconds = Math.round(value / 1000);
    if (totalSeconds < 60) return `${Math.max(1, totalSeconds)} 秒`;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
    return `${totalMinutes} 分钟`;
  }

  function formatCompactDuration(ms) {
    const value = Math.max(0, Number(ms) || 0);
    if (value <= 0) return '';
    const totalSeconds = Math.round(value / 1000);
    if (totalSeconds < 60) return `${Math.max(1, totalSeconds)}秒`;
    const totalMinutes = Math.floor(totalSeconds / 60);
    if (totalMinutes < 60) return `${totalMinutes}分钟`;
    const hours = totalMinutes / 60;
    return `${hours.toFixed(hours >= 10 ? 0 : 1)}小时`;
  }

  function formatHourRange(hour) {
    if (hour === null || hour === undefined || hour === '') return '—';
    const value = Number(hour);
    if (!Number.isFinite(value) || value < 0 || value > 23) return '—';
    return `${pad2(value)}:00–${pad2(value + 1)}:00`;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatShortDate(dateKey) {
    const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
    return match ? `${match[1]}/${match[2]}` : '—';
  }

  function setText(element, text) {
    if (element) element.textContent = String(text == null ? '' : text);
  }

  function renderListeningBars(days) {
    if (!els.listenBars) return;
    els.listenBars.replaceChildren();
    const list = Array.isArray(days) ? days : [];
    const max = Math.max(1, ...list.map((day) => Number(day.ms) || 0));
    for (const day of list) {
      const ms = Math.max(0, Number(day.ms) || 0);
      const column = document.createElement('div');
      column.className = 'listen-bar-col';
      column.classList.toggle('is-today', Boolean(day.isToday));
      column.classList.toggle('is-future', Boolean(day.isFuture));
      column.classList.toggle('is-empty', ms <= 0);
      column.title = `${day.weekday || ''} ${formatShortDate(day.date)}：${formatDuration(ms)}`;

      const value = document.createElement('span');
      value.className = 'listen-bar-value';
      value.textContent = formatCompactDuration(ms);

      const track = document.createElement('div');
      track.className = 'listen-bar-track';
      const fill = document.createElement('div');
      fill.className = 'listen-bar-fill';
      fill.style.height = ms > 0 ? `${Math.max(4, Math.round((ms / max) * 100))}%` : '0%';
      track.appendChild(fill);

      const label = document.createElement('span');
      label.className = 'listen-bar-label';
      label.textContent = day.isToday ? '今天' : (day.weekday || '');

      const date = document.createElement('span');
      date.className = 'listen-bar-date';
      date.textContent = formatShortDate(day.date);

      column.append(value, track, label, date);
      els.listenBars.appendChild(column);
    }
  }

  function renderListeningRankList(container, items, type) {
    if (!container) return;
    container.replaceChildren();
    const list = Array.isArray(items) ? items.slice(0, 5) : [];
    if (!list.length) {
      const empty = document.createElement('li');
      empty.className = 'listen-empty';
      empty.textContent = type === 'song' ? '这一周还没有听歌记录' : '听歌后会慢慢认识常听的歌手';
      container.appendChild(empty);
      return;
    }
    list.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'listen-rank-item';

      const rank = document.createElement('span');
      rank.className = 'listen-rank-index';
      rank.textContent = String(index + 1);

      const main = document.createElement('span');
      main.className = 'listen-rank-main';
      const title = document.createElement('span');
      title.className = 'listen-rank-title';
      const subtitle = document.createElement('span');
      subtitle.className = 'listen-rank-artist';
      if (type === 'song') {
        title.textContent = item.title || '未知歌曲';
        subtitle.textContent = item.artist || '未知歌手';
      } else {
        title.textContent = item.name || '未知歌手';
        subtitle.textContent = `${Number(item.plays) || 0} 次播放`;
      }
      title.title = title.textContent;
      subtitle.title = subtitle.textContent;
      main.append(title, subtitle);

      const time = document.createElement('span');
      time.className = 'listen-rank-time';
      time.textContent = formatDuration(item.ms);

      li.append(rank, main, time);
      container.appendChild(li);
    });
  }

  function renderListening(report) {
    if (!report || typeof report !== 'object') return;
    store.listeningReport = report;
    store.listeningWeekOffset = Number(report.weekOffset) || 0;
    const today = report.today || {};
    const week = report.week || {};
    const allTime = report.allTime || {};
    const companionDays = Math.max(0, Number(report.companionDays) || 0);

    setText(els.listenTodayTime, formatDuration(today.ms));
    setText(els.listenTodayMeta, `${Number(today.plays) || 0} 次播放 · ${Number(today.uniqueSongs) || 0} 首歌`);
    setText(els.listenWeekTime, formatDuration(week.totalMs));
    setText(els.listenWeekMeta, `${Number(week.plays) || 0} 次播放 · ${Number(week.uniqueSongs) || 0} 首歌`);
    setText(els.listenAllTime, formatDuration(allTime.ms));
    setText(els.listenAllTimeMeta, `听歌 ${Number(allTime.listeningDays) || 0} 天`);

    const hasWeek = (Number(week.totalMs) || 0) > 0;
    setText(
      els.listenGreeting,
      hasWeek ? `这一周，桌宠陪你听了 ${formatDuration(week.totalMs)}` : '这一周还没有听歌记录',
    );
    setText(
      els.listenSubtext,
      hasWeek
        ? '每一段一起听歌的时间，都安静地留在这台电脑的小本子里。'
        : '当 Folia 开始播放，桌宠会安静记录这段一起听歌的时间。',
    );
    setText(
      els.listenCompanion,
      `已陪伴你 ${companionDays} 天 · 累计听歌 ${Number(allTime.listeningDays) || 0} 天`,
    );

    setText(els.listenWeekTitle, `${report.relativeLabel || '本周'}陪伴周报`);
    setText(els.listenWeekRange, report.rangeLabel || '—');
    if (els.listenPrevWeekBtn) els.listenPrevWeekBtn.disabled = !report.canPrev;
    if (els.listenNextWeekBtn) els.listenNextWeekBtn.disabled = !report.canNext;
    if (els.listeningExportBtn) {
      els.listeningExportBtn.disabled = store.listeningExporting || !store.listeningReport;
    }

    renderListeningBars(week.days);
    const activeDays = Number(week.activeDays) || 0;
    setText(els.listenActiveDays, `${activeDays} 天`);
    setText(els.listenActiveDaysSub, activeDays > 0 ? `本周 7 天里有 ${activeDays} 天在听歌` : '这一周还没开始听歌');
    setText(els.listenAverage, formatDuration(week.averageActiveDayMs));
    const peakHour = Number.isFinite(Number(week.peakHour)) && week.peakHour !== null ? Number(week.peakHour) : null;
    setText(els.listenPeakHour, formatHourRange(peakHour));
    setText(
      els.listenPeakHourSub,
      peakHour !== null && Number(week.peakHourMs) > 0
        ? `这一时段累计 ${formatDuration(week.peakHourMs)}`
        : '还没有足够记录',
    );
    setText(els.listenLongest, Number(week.longestSessionMs) > 0 ? formatDuration(week.longestSessionMs) : '—');

    renderListeningRankList(els.listenTopSongs, week.topSongs, 'song');
    renderListeningRankList(els.listenTopArtists, week.topArtists, 'artist');

    setText(els.listenWeekPlays, `${Number(week.plays) || 0} 次`);
    setText(els.listenWeekPauses, `${Number(week.pauses) || 0} 次`);
    setText(els.listenWeekSkips, `${Number(week.skips) || 0} 次`);
    setText(els.listenWeekUnique, `${Number(week.uniqueSongs) || 0} 首`);
    setText(els.listenCompanionDays, `${companionDays} 天`);
    setText(els.listenAllDays, `${Number(allTime.listeningDays) || 0} 天`);
    setText(els.listenAllPlays, `${Number(allTime.plays) || 0} 次`);
    setText(els.listenAllActions, `${Number(allTime.pauses) || 0} / ${Number(allTime.skips) || 0}`);
  }

  async function loadListeningReport(weekOffset = 0, options = {}) {
    if (!api || typeof api.listeningReport !== 'function') return;
    const seq = ++store.listeningSeq;
    const offset = Math.max(-12, Math.min(0, Math.round(Number(weekOffset) || 0)));
    if (els.listeningRefreshBtn) els.listeningRefreshBtn.disabled = true;
    try {
      const response = await api.listeningReport(offset);
      if (seq !== store.listeningSeq) return;
      if (!response || response.ok !== true || !response.report) {
        throw new Error((response && response.error) || '读取听歌统计失败');
      }
      renderListening(response.report);
      if (options.notify) showToast('听歌陪伴数据已刷新', 'success', 2200);
    } catch (error) {
      if (seq !== store.listeningSeq) return;
      if (!options.silent) {
        showToast(String((error && error.message) || error || '读取听歌统计失败'), 'error', 4200);
      }
    } finally {
      if (els.listeningRefreshBtn) {
        els.listeningRefreshBtn.disabled = seq !== store.listeningSeq ? els.listeningRefreshBtn.disabled : false;
      }
    }
  }

  function shiftListeningWeek(delta) {
    const report = store.listeningReport;
    if (!report) return;
    const current = Number(report.weekOffset) || 0;
    if (delta < 0 && !report.canPrev) return;
    if (delta > 0 && !report.canNext) return;
    const next = Math.max(-12, Math.min(0, current + delta));
    if (next === current) return;
    loadListeningReport(next, { silent: false });
  }

  function roundedRectPath(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, width, height, radius, fill, stroke) {
    roundedRectPath(ctx, x, y, width, height, radius);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function fitCanvasText(ctx, text, maxWidth) {
    const value = String(text == null ? '' : text);
    if (ctx.measureText(value).width <= maxWidth) return value;
    let out = value;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  function drawListeningReportCard(report) {
    const width = 1080;
    const height = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境无法绘制周报图片');

    const font = (weight, size) => `${weight} ${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0b1020');
    bg.addColorStop(0.55, '#111a2e');
    bg.addColorStop(1, '#0c1724');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const glowA = ctx.createRadialGradient(920, 40, 0, 920, 40, 520);
    glowA.addColorStop(0, 'rgba(102, 224, 193, 0.20)');
    glowA.addColorStop(1, 'rgba(102, 224, 193, 0)');
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, width, height);

    const glowB = ctx.createRadialGradient(60, 520, 0, 60, 520, 620);
    glowB.addColorStop(0, 'rgba(124, 156, 255, 0.18)');
    glowB.addColorStop(1, 'rgba(124, 156, 255, 0)');
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, width, height);

    const today = report.today || {};
    const week = report.week || {};
    const allTime = report.allTime || {};
    const companionDays = Math.max(0, Number(report.companionDays) || 0);
    const hasWeek = (Number(week.totalMs) || 0) > 0;

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#66e0c1';
    ctx.font = font(700, 22);
    ctx.fillText('LISTENING COMPANION · WEEKLY REPORT', 64, 72);

    ctx.fillStyle = '#f2f6ff';
    ctx.font = font(700, 58);
    ctx.fillText('听歌陪伴周报', 64, 140);

    ctx.fillStyle = '#93a2bc';
    ctx.font = font(400, 24);
    ctx.fillText(report.rangeLabel || '', 64, 184);

    const label = String(report.relativeLabel || '本周');
    ctx.font = font(600, 22);
    const labelWidth = Math.max(100, ctx.measureText(label).width + 40);
    fillRoundRect(ctx, width - 64 - labelWidth, 154, labelWidth, 44, 22, 'rgba(102, 224, 193, 0.13)', 'rgba(102, 224, 193, 0.4)');
    ctx.fillStyle = '#b4f5e4';
    ctx.textAlign = 'center';
    ctx.fillText(label, width - 64 - labelWidth / 2, 183);
    ctx.textAlign = 'left';

    // 本周主卡片
    fillRoundRect(ctx, 64, 218, 952, 214, 26, 'rgba(255, 255, 255, 0.055)', 'rgba(148, 163, 184, 0.22)');
    ctx.fillStyle = '#93a2bc';
    ctx.font = font(500, 22);
    ctx.fillText('本周陪伴', 96, 260);
    ctx.fillStyle = '#f2f6ff';
    ctx.font = font(700, 62);
    ctx.fillText(fitCanvasText(ctx, formatDuration(week.totalMs), 610), 96, 330);
    ctx.fillStyle = '#a9b7d0';
    ctx.font = font(400, 23);
    ctx.fillText(
      fitCanvasText(
        ctx,
        hasWeek
          ? `播放 ${Number(week.plays) || 0} 次 · 活跃 ${Number(week.activeDays) || 0} 天 · 最长连续 ${formatDuration(week.longestSessionMs)}`
          : '这一周还没有听歌记录',
        620,
      ),
      96,
      374,
    );
    ctx.fillStyle = '#7c8da9';
    ctx.font = font(400, 20);
    const topSong = Array.isArray(week.topSongs) && week.topSongs[0] ? week.topSongs[0] : null;
    const peakText = hasWeek ? `最活跃 ${formatHourRange(week.peakHour)}` : '等下一次一起听歌';
    ctx.fillText(
      fitCanvasText(
        ctx,
        topSong ? `常听《${topSong.title}》` : peakText,
        620,
      ),
      96,
      406,
    );

    fillRoundRect(ctx, 768, 258, 216, 132, 22, 'rgba(102, 224, 193, 0.10)', 'rgba(102, 224, 193, 0.32)');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#93a2bc';
    ctx.font = font(500, 19);
    ctx.fillText('桌宠陪伴', 876, 296);
    ctx.fillStyle = '#b4f5e4';
    ctx.font = font(700, 36);
    ctx.fillText(`${companionDays} 天`, 876, 344);
    ctx.fillStyle = '#7fa9a1';
    ctx.font = font(400, 16);
    ctx.fillText(`今日 ${formatDuration(today.ms)}`, 876, 372);
    ctx.textAlign = 'left';

    // 四项指标
    const metrics = [
      ['活跃天数', `${Number(week.activeDays) || 0} / 7 天`],
      ['活跃日均', formatDuration(week.averageActiveDayMs)],
      ['最活跃时段', formatHourRange(week.peakHour)],
      ['最长连续听歌', Number(week.longestSessionMs) > 0 ? formatDuration(week.longestSessionMs) : '—'],
    ];
    const metricGap = 18;
    const metricWidth = (952 - metricGap * 3) / 4;
    metrics.forEach(([name, value], index) => {
      const x = 64 + index * (metricWidth + metricGap);
      fillRoundRect(ctx, x, 456, metricWidth, 132, 20, 'rgba(31, 42, 64, 0.72)', 'rgba(148, 163, 184, 0.16)');
      ctx.fillStyle = '#93a2bc';
      ctx.font = font(500, 19);
      ctx.fillText(name, x + 20, 492);
      ctx.fillStyle = index === 2 ? '#b4f5e4' : '#f2f6ff';
      ctx.font = font(700, 27);
      ctx.fillText(fitCanvasText(ctx, value, metricWidth - 40), x + 20, 542);
    });

    // 一周柱状图
    fillRoundRect(ctx, 64, 612, 952, 340, 26, 'rgba(18, 24, 37, 0.88)', 'rgba(148, 163, 184, 0.18)');
    ctx.fillStyle = '#f2f6ff';
    ctx.font = font(700, 24);
    ctx.fillText('一周听歌分布', 96, 656);
    ctx.fillStyle = '#7c8da9';
    ctx.font = font(400, 18);
    ctx.textAlign = 'right';
    ctx.fillText(`本周共 ${Number(week.plays) || 0} 次播放`, 984, 656);
    ctx.textAlign = 'left';

    const days = Array.isArray(week.days) ? week.days : [];
    const maxMs = Math.max(1, ...days.map((day) => Number(day.ms) || 0));
    const chartLeft = 108;
    const chartRight = 972;
    const chartBottom = 886;
    const chartHeight = 148;
    const colWidth = (chartRight - chartLeft) / Math.max(1, days.length);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let line = 0; line <= 3; line += 1) {
      const y = chartBottom - (chartHeight * line) / 3;
      ctx.beginPath();
      ctx.moveTo(chartLeft, y);
      ctx.lineTo(chartRight, y);
      ctx.stroke();
    }
    days.forEach((day, index) => {
      const ms = Math.max(0, Number(day.ms) || 0);
      const centerX = chartLeft + colWidth * (index + 0.5);
      const barWidth = Math.min(58, colWidth * 0.46);
      const barHeight = ms > 0 ? Math.max(8, (ms / maxMs) * chartHeight) : 6;
      const barY = chartBottom - barHeight;
      const grad = ctx.createLinearGradient(0, barY, 0, chartBottom);
      if (day.isToday) {
        grad.addColorStop(0, '#7ff0d1');
        grad.addColorStop(1, '#3f9f93');
      } else if (day.isFuture) {
        grad.addColorStop(0, 'rgba(148, 163, 184, 0.35)');
        grad.addColorStop(1, 'rgba(148, 163, 184, 0.2)');
      } else {
        grad.addColorStop(0, '#8fb0ff');
        grad.addColorStop(1, '#526bd6');
      }
      fillRoundRect(ctx, centerX - barWidth / 2, barY, barWidth, barHeight, 12, grad);
      ctx.textAlign = 'center';
      ctx.fillStyle = day.isToday ? '#b4f5e4' : '#93a2bc';
      ctx.font = font(600, 18);
      ctx.fillText(ms > 0 ? formatCompactDuration(ms) : '', centerX, barY - 10);
      ctx.fillStyle = day.isToday ? '#b4f5e4' : '#a9b7d0';
      ctx.font = font(day.isToday ? 700 : 500, 19);
      ctx.fillText(day.isToday ? '今天' : (day.weekday || ''), centerX, 920);
      ctx.fillStyle = '#6f7f9c';
      ctx.font = font(400, 15);
      ctx.fillText(formatShortDate(day.date), centerX, 944);
    });
    ctx.textAlign = 'left';

    // 常听歌曲 / 常听歌手
    const drawRankCard = (x, title, items, type) => {
      fillRoundRect(ctx, x, 976, 467, 202, 24, 'rgba(18, 24, 37, 0.88)', 'rgba(148, 163, 184, 0.18)');
      ctx.fillStyle = '#f2f6ff';
      ctx.font = font(700, 23);
      ctx.fillText(title, x + 24, 1014);
      const list = Array.isArray(items) ? items.slice(0, 3) : [];
      if (!list.length) {
        ctx.fillStyle = '#6f7f9c';
        ctx.font = font(400, 19);
        ctx.fillText('这一周还没有听歌记录', x + 24, 1066);
        return;
      }
      list.forEach((item, index) => {
        const baseY = 1054 + index * 42;
        ctx.fillStyle = index === 0 ? '#7ff0d1' : '#7c9cff';
        ctx.font = font(700, 19);
        ctx.fillText(String(index + 1), x + 24, baseY);
        const titleText = type === 'song' ? (item.title || '未知歌曲') : (item.name || '未知歌手');
        const subText = type === 'song' ? (item.artist || '未知歌手') : `${Number(item.plays) || 0} 次播放`;
        ctx.fillStyle = '#e6edfb';
        ctx.font = font(600, 20);
        ctx.fillText(fitCanvasText(ctx, titleText, 310), x + 52, baseY);
        ctx.fillStyle = '#7c8da9';
        ctx.font = font(400, 15);
        ctx.fillText(fitCanvasText(ctx, subText, 310), x + 52, baseY + 18);
        ctx.fillStyle = '#a9b7d0';
        ctx.font = font(500, 17);
        ctx.textAlign = 'right';
        ctx.fillText(formatDuration(item.ms), x + 443, baseY + 4);
        ctx.textAlign = 'left';
      });
    };
    drawRankCard(64, '常听歌曲', week.topSongs, 'song');
    drawRankCard(549, '常听歌手', week.topArtists, 'artist');

    // 页脚
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(64, 1212);
    ctx.lineTo(1016, 1212);
    ctx.stroke();
    ctx.fillStyle = '#93a2bc';
    ctx.font = font(500, 21);
    ctx.fillText(
      fitCanvasText(
        ctx,
        `累计听歌 ${formatDuration(allTime.ms)} · 听歌 ${Number(allTime.listeningDays) || 0} 天 · 陪伴 ${companionDays} 天`,
        950,
      ),
      64,
      1254,
    );
    ctx.fillStyle = '#6f7f9c';
    ctx.font = font(400, 18);
    ctx.fillText('数据仅保存在本机 · 桌面宠物 · 听歌陪伴', 64, 1292);

    return canvas.toDataURL('image/png');
  }

  async function handleExportListeningReport() {
    if (store.listeningExporting) return;
    if (!api || typeof api.exportListeningReport !== 'function') {
      showToast('当前环境不支持导出周报', 'error', 4200);
      return;
    }
    const report = store.listeningReport;
    if (!report) {
      showToast('还没有可导出的周报，请先刷新', 'info', 3200);
      return;
    }
    const button = els.listeningExportBtn;
    store.listeningExporting = true;
    if (button) {
      button.disabled = true;
      button.textContent = '正在生成…';
    }
    try {
      const dataUrl = drawListeningReportCard(report);
      const response = await api.exportListeningReport({
        png: dataUrl,
        filename: `桌宠听歌周报-${report.weekStart || report.today.date || ''}.png`,
      });
      if (response && response.ok) {
        showToast(`周报已导出：${response.filename || 'PNG 图片'}`, 'success', 4200);
      } else if (!response || !response.cancelled) {
        showToast((response && response.error) || '导出失败', 'error', 4500);
      }
    } catch (error) {
      showToast(String((error && error.message) || error || '导出周报失败'), 'error', 4500);
    } finally {
      store.listeningExporting = false;
      if (button) {
        button.disabled = !store.listeningReport;
        button.textContent = '导出周报 PNG';
      }
    }
  }

  // ---------- 事件绑定 ----------

  function bindEvents() {
    for (const button of els.tabButtons) {
      button.addEventListener('click', () => setActiveTab(button.dataset.tab));
    }
    if (els.tabsNav) {
      els.tabsNav.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const currentIndex = els.tabButtons.findIndex((button) => button.dataset.tab === store.activeTab);
        let nextIndex = currentIndex < 0 ? 0 : currentIndex;
        if (event.key === 'ArrowRight') nextIndex = (nextIndex + 1) % els.tabButtons.length;
        else if (event.key === 'ArrowLeft') nextIndex = (nextIndex - 1 + els.tabButtons.length) % els.tabButtons.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = els.tabButtons.length - 1;
        const target = els.tabButtons[nextIndex];
        if (!target) return;
        event.preventDefault();
        setActiveTab(target.dataset.tab, { focus: true });
      });
    }

    for (const control of els.settingControls) {
      control.addEventListener('change', () => {
        handleSettingChange(control);
      });
    }

    if (els.lyricColorPicker) {
      els.lyricColorPicker.addEventListener('input', () => {
        const color = normalizeHexColor(els.lyricColorPicker.value);
        if (!color) return;
        updateColorControls(color, { forceText: true });
      });
      els.lyricColorPicker.addEventListener('change', () => {
        const color = normalizeHexColor(els.lyricColorPicker.value);
        if (!color) return;
        saveSettingsPatch({ lyricColor: color });
      });
    }

    if (els.lyricColorText) {
      els.lyricColorText.addEventListener('input', () => {
        const color = normalizeHexColor(els.lyricColorText.value);
        if (!color) return;
        els.lyricColorPicker.value = color;
        updateColorControls(color);
      });
      els.lyricColorText.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        els.lyricColorText.blur();
      });
    }

    if (els.lyricColorSwatches) {
      els.lyricColorSwatches.addEventListener('click', (event) => {
        const button = event.target.closest('.swatch');
        if (!button) return;
        const color = normalizeHexColor(button.dataset.color);
        if (!color) return;
        updateColorControls(color, { forceText: true });
        saveSettingsPatch({ lyricColor: color });
      });
    }

    els.importSingleBtn.addEventListener('click', handleImportSingle);
    if (els.resetSettingsBtn) {
    els.resetSettingsBtn.addEventListener('click', handleResetSettings);
  }
  els.openFolderBtn.addEventListener('click', handleOpenFolder);
    els.closeBtn.addEventListener('click', () => api.close());
    if (els.listeningRefreshBtn) {
      els.listeningRefreshBtn.addEventListener('click', () => {
        loadListeningReport(store.listeningWeekOffset, { silent: false, notify: true });
      });
    }
    if (els.listeningExportBtn) {
      els.listeningExportBtn.addEventListener('click', handleExportListeningReport);
    }
    if (els.listenPrevWeekBtn) {
      els.listenPrevWeekBtn.addEventListener('click', () => shiftListeningWeek(-1));
    }
    if (els.listenNextWeekBtn) {
      els.listenNextWeekBtn.addEventListener('click', () => shiftListeningWeek(1));
    }
    els.activateBtn.addEventListener('click', handleActivate);
    els.copyBtn.addEventListener('click', handleCopy);
    els.deleteBtn.addEventListener('click', handleDelete);
    els.saveNameBtn.addEventListener('click', handleSaveName);

    els.nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleSaveName();
      }
    });

    els.skinList.addEventListener('click', (event) => {
      if (store.busy) return;
      const item = event.target.closest('.skin-item');
      if (!item || !item.dataset.id) return;
      if (store.selectedId === item.dataset.id) return;
      resetDeleteConfirm();
      store.selectedId = item.dataset.id;
      render();
    });

    els.editorBody.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button || button.disabled) return;
      handleEditorAction(button.dataset.action, button.dataset.state || '');
    });

    els.previewArt.addEventListener('error', () => {
      if (els.previewArt.getAttribute('src')) els.previewShell.classList.add('broken');
    });
    els.previewArt.addEventListener('load', () => {
      els.previewShell.classList.remove('broken');
    });

    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (store.confirmDeleteId) {
        resetDeleteConfirm();
      } else {
        api.close();
      }
    });
  }

  async function init() {
    if (!api) {
      showToast('桌宠设置中心接口不可用，请从 Folia 内重新打开', 'error', 6000);
      return;
    }
    const initialTab = normalizeTab(new URLSearchParams(window.location.search).get('tab'));
    setActiveTab(initialTab);
    bindEvents();
    if (typeof api.onSwitchTab === 'function') {
      api.onSwitchTab((tab) => setActiveTab(tab, { resetWeek: true }));
    }
    const result = await perform(() => api.list());
    if (!result) return;
    applyPayload(result, { preferSelectedId: result.activeSkin, forceConfig: true });
    if (typeof api.onPayload === 'function') {
      api.onPayload((payload) => {
        if (!payload || payload.ok !== true) return;
        const before = JSON.stringify({
          active: store.activeSkin,
          skins: store.skins,
          config: store.config,
        });
        const after = JSON.stringify({
          active: payload.activeSkin,
          skins: Array.isArray(payload.skins) ? payload.skins : [],
          config: payload.config || store.config,
        });
        if (before === after) {
          if (
            payload.listening &&
            typeof payload.listening === 'object' &&
            (Number(payload.listening.weekOffset) || 0) === store.listeningWeekOffset
          ) {
            renderListening(payload.listening);
          }
          return;
        }
        applyPayload(payload, { preferSelectedId: store.selectedId });
      });
    }
  }

  init();
})();
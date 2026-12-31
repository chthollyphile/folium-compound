/** @typedef {import('../folium').FoliumClientApi} Folium */

const STATUS_LABELS = {
  idle: '未检查',
  checking: '检查中…',
  'up-to-date': '已是最新',
  available: '发现新版本',
  downloading: '正在下载',
  verifying: '正在校验…',
  extracting: '正在解压…',
  ready: '已就绪',
  installing: '正在安装…',
  error: '更新失败',
  unsupported: '仅支持 macOS',
};

const BUSY_STATUSES = new Set([
  'checking',
  'downloading',
  'verifying',
  'extracting',
  'installing',
]);

function supportsRpcEvents(folium) {
  const ver = folium && folium.host && folium.host.folium;
  if (!ver) return false;
  return ver.major >= 2 || ver.minor >= 7;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatSpeed(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return '0 MB/s';
  return (bps / (1024 * 1024)).toFixed(2) + ' MB/s';
}

function formatTime(iso) {
  if (!iso) return '尚未检查';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

function formatShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `今天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function getLatestVersion(st) {
  if (!st) return '';
  if (st.latest && st.latest.version) return st.latest.version;
  if (st.ready && st.ready.version) return st.ready.version;
  return '';
}

function getReleaseDate(st) {
  if (!st) return '';
  if (st.latest && st.latest.releaseDate) return st.latest.releaseDate;
  if (st.ready && st.ready.releaseDate) return st.ready.releaseDate;
  return '';
}

function getReleaseNotes(st) {
  if (!st) return '';
  if (st.latest && st.latest.notes) return st.latest.notes;
  if (st.ready && st.ready.notes) return st.ready.notes;
  return '';
}

function getDownloadPercent(st) {
  if (!st || !st.progress || !(st.progress.total > 0)) return 0;
  return Math.min(100, Math.round((st.progress.received / st.progress.total) * 100));
}

function parseVersionParts(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  const dashIdx = cleaned.indexOf('-');
  const coreStr = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const preStr = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : '';
  const core = coreStr.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
  return { core, pre: preStr };
}

function compareVersions(a, b) {
  const va = parseVersionParts(a);
  const vb = parseVersionParts(b);
  const len = Math.max(va.core.length, vb.core.length);
  for (let i = 0; i < len; i += 1) {
    const na = va.core[i] || 0;
    const nb = vb.core[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  if (!va.pre && vb.pre) return 1;
  if (va.pre && !vb.pre) return -1;
  if (va.pre === vb.pre) return 0;
  return va.pre > vb.pre ? 1 : -1;
}

function hasNewerVersion(st) {
  if (!st) return false;
  if (st.status === 'available' || st.status === 'ready') return true;
  if (st.status === 'error') {
    const latestVer = getLatestVersion(st);
    return Boolean(latestVer && st.currentVersion && compareVersions(latestVer, st.currentVersion) > 0);
  }
  return false;
}

const INLINE_STYLES = `
  .fu-st-row {
    position: relative;
    display: flex;
    min-height: 56px;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 16px;
    row-gap: 8px;
    padding: 10px 16px;
    box-sizing: border-box;
  }
  .fu-st-info {
    position: relative;
    min-width: 0;
    flex: 1 1 200px;
  }
  .fu-st-title-line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 14px;
    line-height: 20px;
    color: var(--st-t1, #f3f4f6);
  }
  .fu-st-title {
    min-width: 0;
  }
  .fu-st-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    line-height: 18px;
    background: var(--st-fill, rgba(127, 127, 127, 0.16));
    color: var(--st-t2, rgba(255, 255, 255, 0.72));
  }
  .fu-st-pill.is-ok {
    background: color-mix(in srgb, var(--st-ok, #34d399) 14%, transparent);
    color: var(--st-ok, #34d399);
  }
  .fu-st-pill.is-accent {
    background: color-mix(in srgb, var(--st-accent, #7aa2ff) 16%, transparent);
    color: var(--st-accent, #7aa2ff);
  }
  .fu-st-pill.is-error {
    background: color-mix(in srgb, var(--st-err, #f87171) 14%, transparent);
    color: var(--st-err, #f87171);
  }
  .fu-st-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: currentColor;
    flex-shrink: 0;
  }
  .fu-st-dot.is-pulse {
    animation: fu-st-pulse 1.3s ease-in-out infinite;
  }
  .fu-st-sub {
    margin-top: 2px;
    font-size: 12px;
    line-height: 18px;
    color: var(--st-t2, rgba(255, 255, 255, 0.68));
    overflow-wrap: anywhere;
  }
  .fu-st-sub.is-error {
    color: var(--st-err, #f87171);
  }
  .fu-st-actions {
    position: relative;
    margin-left: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    max-width: 100%;
  }
  .fu-st-btn {
    appearance: none;
    border: 0;
    margin: 0;
    font-family: inherit;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex-shrink: 0;
    white-space: nowrap;
    height: 32px;
    border-radius: 8px;
    padding: 0 12px;
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
    background: var(--st-fill, rgba(127, 127, 127, 0.16));
    color: var(--st-t1, #f3f4f6);
    transition:
      background-color var(--st-dur-fast, 120ms) var(--st-ease-standard, ease),
      color var(--st-dur-fast, 120ms) var(--st-ease-standard, ease),
      opacity var(--st-dur-fast, 120ms) var(--st-ease-standard, ease),
      transform var(--st-dur-fast, 120ms) var(--st-ease-standard, ease);
  }
  .fu-st-btn:hover:not(:disabled) {
    background: var(--st-fill2, rgba(127, 127, 127, 0.24));
  }
  .fu-st-btn:active:not(:disabled) {
    transform: scale(0.97);
  }
  .fu-st-btn:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
  .fu-st-btn-primary {
    background: var(--st-accent, #7aa2ff);
    color: var(--st-on-accent, #0f1420);
    font-weight: 500;
  }
  .fu-st-btn-primary:hover:not(:disabled) {
    background: var(--st-accent, #7aa2ff);
    opacity: 0.9;
  }
  .fu-st-btn-quiet {
    height: 28px;
    border-radius: 6px;
    padding: 0 8px;
    font-size: 12px;
    background: transparent;
    color: var(--st-t2, rgba(255, 255, 255, 0.68));
  }
  .fu-st-btn-quiet:hover:not(:disabled) {
    background: var(--st-fill, rgba(127, 127, 127, 0.16));
    color: var(--st-t1, #f3f4f6);
  }
  .fu-st-below {
    position: relative;
    flex: 1 0 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 2px;
  }
  .fu-st-progress-track {
    width: 100%;
    height: 5px;
    border-radius: 999px;
    background: var(--st-fill2, rgba(127, 127, 127, 0.22));
    overflow: hidden;
  }
  .fu-st-progress-fill {
    height: 100%;
    width: 0%;
    border-radius: 999px;
    background: var(--st-accent, #7aa2ff);
    transition: width 0.2s ease;
  }
  .fu-st-hint {
    font-size: 11px;
    line-height: 16px;
    color: var(--st-t3, rgba(255, 255, 255, 0.5));
  }
  .fu-st-notes summary {
    cursor: pointer;
    user-select: none;
    font-size: 12px;
    line-height: 18px;
    color: var(--st-t2, rgba(255, 255, 255, 0.72));
    width: fit-content;
  }
  .fu-st-notes summary:hover {
    color: var(--st-t1, #f3f4f6);
  }
  .fu-st-notes-body {
    margin-top: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--st-fill, rgba(127, 127, 127, 0.12));
    color: var(--st-t1, #f3f4f6);
    font-size: 12px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 180px;
    overflow: auto;
  }
  @keyframes fu-st-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  @media (prefers-reduced-motion: reduce) {
    .fu-st-dot.is-pulse {
      animation: none;
    }
    .fu-st-btn,
    .fu-st-progress-fill {
      transition: none;
    }
  }
`;

function createStateStore(folium) {
  let state = null;
  const listeners = new Set();

  const notify = () => {
    if (!state) return;
    for (const fn of listeners) {
      try {
        fn(state);
      } catch (err) {
        folium.log.warn('state listener failed', err && err.message);
      }
    }
  };

  const setState = (next) => {
    if (!next || typeof next !== 'object') return;
    state = next;
    notify();
  };

  let unsubRpc = null;
  if (supportsRpcEvents(folium)) {
    unsubRpc = folium.rpc.on('state', setState);
  }

  const refresh = () =>
    folium.rpc
      .call('getState')
      .then((st) => {
        if (st) setState(st);
        return st;
      })
      .catch((err) => {
        folium.log.warn('getState failed', err && err.message);
        return null;
      });

  return {
    get: () => state,
    setState,
    refresh,
    subscribe(fn) {
      listeners.add(fn);
      if (state) {
        try {
          fn(state);
        } catch (_) {}
      }
      return () => {
        listeners.delete(fn);
      };
    },
    dispose() {
      if (unsubRpc) {
        unsubRpc();
        unsubRpc = null;
      }
      listeners.clear();
    },
  };
}

function createInlineUpdateRow(folium, store, { slot, titleText }) {
  const row = document.createElement('div');
  row.className = 'st-row fu-st-row';
  row.dataset.foliaUpdaterSlot = slot;

  const info = document.createElement('div');
  info.className = 'fu-st-info';

  const titleLine = document.createElement('div');
  titleLine.className = 'fu-st-title-line';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'fu-st-title';
  titleSpan.textContent = titleText;

  const pill = document.createElement('span');
  pill.className = 'fu-st-pill';
  const dot = document.createElement('span');
  dot.className = 'fu-st-dot';
  const pillText = document.createElement('span');
  pillText.textContent = '读取状态…';
  pill.append(dot, pillText);

  titleLine.append(titleSpan, pill);

  const sub = document.createElement('div');
  sub.className = 'fu-st-sub';
  sub.textContent = '正在连接自动更新服务…';

  info.append(titleLine, sub);

  const actions = document.createElement('div');
  actions.className = 'fu-st-actions';

  const btnCheck = document.createElement('button');
  btnCheck.type = 'button';
  btnCheck.className = 'fu-st-btn';
  btnCheck.textContent = '检查更新';
  btnCheck.addEventListener('click', () => {
    folium.rpc
      .call('check', { manual: true })
      .then((st) => {
        if (st) store.setState(st);
        if (!st) return;
        if (st.status === 'up-to-date') {
          folium.ui.toast(`当前 v${st.currentVersion} 已是最新版本`, { type: 'info' });
        } else if (st.status === 'available' && st.latest && st.latest.version) {
          folium.ui.toast(`发现新版本 v${st.latest.version}，可点击「一键更新」安装`, {
            type: 'info',
          });
        } else if (st.status === 'ready' && st.ready && st.ready.version) {
          folium.ui.toast(`v${st.ready.version} 更新已就绪，点击「一键更新」即可重启安装`, {
            type: 'success',
          });
        } else if (st.status === 'error' && st.error && st.error.message) {
          folium.ui.toast(st.error.message, { type: 'error' });
        }
      })
      .catch((e) => {
        folium.ui.toast(String(e && e.message ? e.message : e), { type: 'error' });
      });
  });

  const btnUpdate = document.createElement('button');
  btnUpdate.type = 'button';
  btnUpdate.className = 'fu-st-btn';
  btnUpdate.textContent = '一键更新';
  btnUpdate.addEventListener('click', () => {
    folium.rpc
      .call('oneClickUpdate')
      .then((st) => {
        if (st) store.setState(st);
      })
      .catch((e) => {
        folium.ui.toast(String(e && e.message ? e.message : e), { type: 'error' });
      });
  });

  const btnCancel = document.createElement('button');
  btnCancel.type = 'button';
  btnCancel.className = 'fu-st-btn';
  btnCancel.textContent = '取消下载';
  btnCancel.addEventListener('click', () => {
    folium.rpc
      .call('cancel')
      .then((st) => {
        if (st) store.setState(st);
      })
      .catch(() => {});
  });

  const btnLogs = document.createElement('button');
  btnLogs.type = 'button';
  btnLogs.className = 'fu-st-btn fu-st-btn-quiet';
  btnLogs.textContent = '日志';
  btnLogs.addEventListener('click', () => {
    folium.rpc.call('openLogs').catch(() => {});
  });

  const btnRelease = document.createElement('button');
  btnRelease.type = 'button';
  btnRelease.className = 'fu-st-btn fu-st-btn-quiet';
  btnRelease.textContent = '发布页';
  btnRelease.addEventListener('click', () => {
    folium.rpc.call('openRelease').catch(() => {});
  });

  const below = document.createElement('div');
  below.className = 'fu-st-below';
  below.style.display = 'none';

  const progressTrack = document.createElement('div');
  progressTrack.className = 'fu-st-progress-track';
  const progressFill = document.createElement('div');
  progressFill.className = 'fu-st-progress-fill';
  progressTrack.appendChild(progressFill);

  const adminHint = document.createElement('div');
  adminHint.className = 'fu-st-hint';
  adminHint.textContent = '提示：目标目录需要管理员权限，替换安装时可能需要输入开机密码。';

  const notesDetails = document.createElement('details');
  notesDetails.className = 'fu-st-notes';
  const notesSummary = document.createElement('summary');
  notesSummary.textContent = '查看更新说明';
  const notesBody = document.createElement('div');
  notesBody.className = 'fu-st-notes-body';
  notesDetails.append(notesSummary, notesBody);

  below.append(progressTrack, adminHint, notesDetails);
  row.append(info, actions, below);

  const render = (st) => {
    if (!st) return;
    const status = st.status || 'idle';
    const isBusy = BUSY_STATUSES.has(status);
    const latestVer = getLatestVersion(st);
    const releaseDate = getReleaseDate(st);
    const notes = getReleaseNotes(st);
    const lastCheckShort = formatShortTime(st.lastCheckedAt);
    const pct = getDownloadPercent(st);
    const canUpgrade = hasNewerVersion(st);

    // Pill tone & label
    pill.className = 'fu-st-pill';
    dot.className = 'fu-st-dot';
    if (status === 'up-to-date') {
      pill.classList.add('is-ok');
      pillText.textContent = '已是最新';
    } else if (status === 'ready') {
      pill.classList.add('is-ok');
      pillText.textContent = latestVer ? `已就绪 v${latestVer}` : '已就绪';
    } else if (status === 'available') {
      pill.classList.add('is-accent');
      pillText.textContent = latestVer ? `发现 v${latestVer}` : '发现新版本';
    } else if (status === 'downloading') {
      pill.classList.add('is-accent');
      dot.classList.add('is-pulse');
      pillText.textContent = `下载中 ${pct}%`;
    } else if (
      status === 'checking' ||
      status === 'verifying' ||
      status === 'extracting' ||
      status === 'installing'
    ) {
      pill.classList.add('is-accent');
      dot.classList.add('is-pulse');
      pillText.textContent = STATUS_LABELS[status] || status;
    } else if (status === 'error') {
      pill.classList.add('is-error');
      pillText.textContent = '更新失败';
    } else {
      pillText.textContent = STATUS_LABELS[status] || status;
    }

    // Subtitle
    sub.className = 'fu-st-sub';
    if (status === 'idle') {
      sub.textContent = lastCheckShort
        ? `当前 v${st.currentVersion || '未知'} · 上次检查 ${lastCheckShort}`
        : `当前 v${st.currentVersion || '未知'} · 点击「检查更新」查看 GitHub 最新版本`;
    } else if (status === 'checking') {
      sub.textContent = st.pendingInstall
        ? '正在检查新版本，发现更新后将自动下载并重启安装…'
        : '正在连接 GitHub 获取最新版本信息…';
    } else if (status === 'up-to-date') {
      sub.textContent = lastCheckShort
        ? `当前 v${st.currentVersion || '未知'} 已是最新版本 · 上次检查 ${lastCheckShort}`
        : `当前 v${st.currentVersion || '未知'} 已是最新版本`;
    } else if (status === 'available') {
      const datePart = releaseDate ? `（${formatShortTime(releaseDate)}）` : '';
      sub.textContent = `可更新至 v${latestVer}${datePart} · GitHub 官方 SHA-512 校验`;
    } else if (status === 'downloading') {
      const received = st.progress ? formatBytes(st.progress.received) : '0 MB';
      const total = st.progress ? formatBytes(st.progress.total) : '0 MB';
      const speed = st.progress ? formatSpeed(st.progress.speed) : '0 MB/s';
      const suffix = st.pendingInstall ? ' · 完成后自动安装重启' : '';
      sub.textContent = `${received} / ${total} · ${speed}${suffix}`;
    } else if (status === 'verifying') {
      sub.textContent = '正在核验安装包官方 SHA-512 摘要…';
    } else if (status === 'extracting') {
      sub.textContent = '正在解压并验证 Folia.app 安装包完整性…';
    } else if (status === 'ready') {
      sub.textContent = `Folia v${latestVer} 已下载并校验就绪，点击「一键更新」立即替换并重启`;
    } else if (status === 'installing') {
      sub.textContent = '正在退出 Folia、替换应用、移除隔离属性并自动重启…';
    } else if (status === 'error') {
      sub.classList.add('is-error');
      sub.textContent = (st.error && st.error.message) || '检查或更新过程中发生错误';
    } else if (status === 'unsupported') {
      sub.textContent = '自动更新仅支持 macOS 桌面版';
    }

    // Buttons
    actions.replaceChildren();
    if (status === 'unsupported') {
      actions.appendChild(btnRelease);
    } else if (status === 'downloading') {
      if (!st.pendingInstall) {
        btnUpdate.className = 'fu-st-btn fu-st-btn-primary';
        btnUpdate.disabled = false;
        btnUpdate.title = '下载校验完成后自动安装并重启';
        btnUpdate.textContent = '下载完自动安装';
        actions.appendChild(btnUpdate);
      }
      actions.appendChild(btnCancel);
    } else {
      btnCheck.disabled = isBusy;
      btnCheck.textContent = status === 'checking' ? '检查中…' : '检查更新';
      actions.appendChild(btnCheck);

      btnUpdate.className = canUpgrade ? 'fu-st-btn fu-st-btn-primary' : 'fu-st-btn';
      if (status === 'ready') {
        btnUpdate.disabled = false;
        btnUpdate.title = `立即安装 Folia v${latestVer} 并重启`;
        btnUpdate.textContent = '一键更新并重启';
      } else if (status === 'available') {
        btnUpdate.disabled = false;
        btnUpdate.title = `下载、校验并安装 Folia v${latestVer}`;
        btnUpdate.textContent = '一键更新';
      } else if (status === 'error' && canUpgrade) {
        btnUpdate.disabled = false;
        btnUpdate.title = `重试一键更新至 v${latestVer}`;
        btnUpdate.textContent = '重试一键更新';
      } else if (status === 'up-to-date') {
        btnUpdate.disabled = true;
        btnUpdate.title = '当前已是最新版本';
        btnUpdate.textContent = '一键更新';
      } else if (status === 'idle' || status === 'error') {
        btnUpdate.disabled = false;
        btnUpdate.title = '检查新版本并自动下载安装';
        btnUpdate.textContent = '一键更新';
      } else {
        btnUpdate.disabled = true;
        btnUpdate.title = STATUS_LABELS[status] || '';
        btnUpdate.textContent = STATUS_LABELS[status] || '更新中…';
      }
      actions.appendChild(btnUpdate);

      if (status === 'error') {
        actions.appendChild(btnLogs);
      }
    }

    // Expandable below area (progress bar / admin hint / release notes)
    const showProgress = status === 'downloading' && Boolean(st.progress);
    progressTrack.style.display = showProgress ? 'block' : 'none';
    if (showProgress) {
      progressFill.style.width = `${pct}%`;
    }

    const showAdmin =
      Boolean(st.needsAdmin) &&
      (status === 'ready' || (status === 'downloading' && st.pendingInstall));
    adminHint.style.display = showAdmin ? 'block' : 'none';

    const showNotes = Boolean(notes) && (canUpgrade || status === 'downloading' || status === 'verifying' || status === 'extracting');
    notesDetails.style.display = showNotes ? 'block' : 'none';
    if (showNotes) {
      notesSummary.textContent = latestVer ? `查看 v${latestVer} 更新说明` : '查看更新说明';
      notesBody.textContent = notes;
    }

    below.style.display = showProgress || showAdmin || showNotes ? 'flex' : 'none';
  };

  const unsub = store.subscribe(render);

  return {
    el: row,
    dispose() {
      unsub();
      if (row.parentNode) row.remove();
    },
  };
}

function mountSettingsInlineBridge(folium, store) {
  if (typeof document === 'undefined' || !document.body) {
    return () => {};
  }

  const mounted = new Map();
  let observer = null;
  let rafId = null;
  let scheduled = false;
  let disposed = false;

  const ensureSlot = (slotKey, mountTarget) => {
    const existing = mounted.get(slotKey);
    if (existing) {
      if (existing.el.isConnected) return false;
      existing.dispose();
      mounted.delete(slotKey);
    }

    if (!mountTarget || !mountTarget.card) return false;
    if (mountTarget.card.querySelector(`[data-folia-updater-slot="${slotKey}"]`)) {
      return false;
    }

    const instance = createInlineUpdateRow(folium, store, {
      slot: slotKey,
      titleText: mountTarget.titleText,
    });

    if (mountTarget.afterEl && mountTarget.afterEl.parentNode === mountTarget.card) {
      mountTarget.afterEl.insertAdjacentElement('afterend', instance.el);
    } else {
      mountTarget.card.appendChild(instance.el);
    }

    mounted.set(slotKey, instance);
    return true;
  };

  const findHelpTarget = () => {
    const section = document.getElementById('settings-helpAbout');
    if (!section) return null;
    const card = section.querySelector(':scope > .st-card');
    if (!card) return null;
    const versionRow = Array.from(card.children).find(
      (el) =>
        el.classList &&
        el.classList.contains('st-row') &&
        !el.hasAttribute('data-folia-updater-slot')
    );
    return { card, afterEl: versionRow || null, titleText: '应用更新' };
  };

  const findGeneralUpdateTarget = () => {
    const section = document.getElementById('settings-updateCheck');
    if (!section) return null;
    const card = section.querySelector(':scope > .st-card');
    if (!card) return null;
    return { card, afterEl: null, titleText: '一键更新' };
  };

  const syncSlots = () => {
    if (disposed) return;

    for (const [key, entry] of [...mounted.entries()]) {
      if (!entry.el.isConnected) {
        entry.dispose();
        mounted.delete(key);
      }
    }

    const didMountHelp = ensureSlot('help', findHelpTarget());
    const didMountGeneral = ensureSlot('general', findGeneralUpdateTarget());

    if (didMountHelp || didMountGeneral) {
      store.refresh();
    }
  };

  const scheduleSync = () => {
    if (disposed || scheduled) return;
    scheduled = true;
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb) => setTimeout(cb, 16);
    const id = raf(() => {
      scheduled = false;
      rafId = null;
      syncSlots();
    });
    if (scheduled) {
      rafId = id;
    }
  };

  syncSlots();

  if (typeof MutationObserver === 'function') {
    observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  return () => {
    disposed = true;
    scheduled = false;
    if (rafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      } else {
        clearTimeout(rafId);
      }
      rafId = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    for (const entry of mounted.values()) {
      entry.dispose();
    }
    mounted.clear();
  };
}

/** @param {Folium} folium */
export default function activate(folium) {
  if (folium.env.context !== 'main') return;

  const disposers = [];

  if (supportsRpcEvents(folium)) {
    disposers.push(
      folium.rpc.on('notice', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        const msg = typeof payload.message === 'string' ? payload.message : '';
        if (!msg) return;
        const type =
          payload.type === 'success' || payload.type === 'error' ? payload.type : 'info';
        folium.ui.toast(msg, { type });
      })
    );
  }

  const store = createStateStore(folium);
  disposers.push(() => store.dispose());
  store.refresh();

  if (folium.registries && folium.registries.styles) {
    const styleHandle = folium.registries.styles.register({
      id: 'settings-inline-updater',
      css: INLINE_STYLES,
    });
    disposers.push(() => styleHandle.unregister());
  }

  disposers.push(mountSettingsInlineBridge(folium, store));

  const section = folium.registries.settingsSections.register({
    id: 'updater',
    label: { 'zh-CN': 'Folia 自动更新', en: 'Folia Updater' },
    description: {
      'zh-CN': '在设置页直接查看更新并一键下载、校验与重启安装',
      en: 'Auto-check, download, verify, and install Folia updates on macOS',
    },
    settings: [
      {
        key: 'autoCheck',
        type: 'boolean',
        label: { 'zh-CN': '启动后自动检查更新', en: 'Check automatically on startup' },
        defaultValue: true,
      },
      {
        key: 'checkIntervalHours',
        type: 'number',
        label: { 'zh-CN': '自动检查间隔（小时）', en: 'Check interval (hours)' },
        min: 1,
        max: 48,
        step: 1,
        defaultValue: 6,
      },
      {
        key: 'autoDownload',
        type: 'boolean',
        label: {
          'zh-CN': '发现新版本后自动在后台下载（约 300 MB）',
          en: 'Automatically download updates in background (~300 MB)',
        },
        defaultValue: true,
      },
      {
        key: 'promptWhenReady',
        type: 'boolean',
        label: {
          'zh-CN': '下载完成后弹窗询问是否立即安装',
          en: 'Prompt when update is ready to install',
        },
        defaultValue: true,
      },
      {
        key: 'mirror',
        type: 'text',
        label: { 'zh-CN': '下载加速镜像前缀', en: 'Download mirror prefix' },
        description: {
          'zh-CN': '仅支持公网 HTTPS 前缀，只用于加速安装包下载；版本清单与 SHA-512 始终只从 GitHub 官方核验，镜像不可用时自动回退直连 GitHub',
          en: 'Public HTTPS prefix only, used solely to accelerate package downloads; metadata and SHA-512 are always verified directly from GitHub',
        },
        placeholder: 'https://ghfast.top/',
        defaultValue: '',
      },
    ],
    settingsPanel(container, ctx) {
      const style = document.createElement('style');
      style.textContent = `
        .fu-root {
          font-family: var(--folium-font, inherit);
          color: var(--folium-primary, inherit);
          display: flex;
          flex-direction: column;
          gap: 12px;
          font-size: 13px;
          line-height: 1.5;
        }
        .fu-card {
          background: rgba(127, 127, 127, 0.12);
          border: 1px solid rgba(127, 127, 127, 0.18);
          border-radius: 10px;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fu-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .fu-badge {
          display: inline-flex;
          align-items: center;
          padding: 2px 9px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 600;
          background: rgba(127, 127, 127, 0.18);
        }
        .fu-badge.is-accent {
          background: var(--folium-accent, #7aa2ff);
          color: #0f1420;
        }
        .fu-badge.is-error {
          background: rgba(235, 87, 87, 0.22);
          color: #ff7b7b;
        }
        .fu-meta {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
          gap: 6px 12px;
          font-size: 12px;
          opacity: 0.9;
        }
        .fu-meta-label {
          color: var(--folium-secondary, inherit);
          opacity: 0.72;
          margin-right: 4px;
        }
        .fu-progress-wrap {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .fu-progress-bar {
          width: 100%;
          height: 6px;
          border-radius: 999px;
          background: rgba(127, 127, 127, 0.22);
          overflow: hidden;
        }
        .fu-progress-fill {
          height: 100%;
          background: var(--folium-accent, #7aa2ff);
          transition: width 0.2s ease;
        }
        .fu-progress-text {
          font-size: 12px;
          color: var(--folium-secondary, inherit);
          opacity: 0.85;
        }
        .fu-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        .fu-btn {
          appearance: none;
          border: 1px solid rgba(127, 127, 127, 0.26);
          background: rgba(127, 127, 127, 0.14);
          color: inherit;
          border-radius: 7px;
          padding: 6px 12px;
          font-size: 12px;
          cursor: pointer;
        }
        .fu-btn:hover:not(:disabled) {
          background: rgba(127, 127, 127, 0.24);
        }
        .fu-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .fu-btn-primary {
          background: var(--folium-accent, #7aa2ff);
          color: #0f1420;
          border-color: transparent;
          font-weight: 600;
        }
        .fu-btn-primary:hover:not(:disabled) {
          filter: brightness(1.06);
          background: var(--folium-accent, #7aa2ff);
        }
        .fu-hint {
          font-size: 11px;
          color: var(--folium-secondary, inherit);
          opacity: 0.78;
        }
        .fu-error {
          font-size: 12px;
          color: #ff7b7b;
          background: rgba(235, 87, 87, 0.12);
          border: 1px solid rgba(235, 87, 87, 0.28);
          border-radius: 7px;
          padding: 7px 10px;
        }
        .fu-notes summary {
          cursor: pointer;
          font-size: 12px;
          font-weight: 600;
        }
        .fu-notes-body {
          margin-top: 8px;
          white-space: pre-wrap;
          word-break: break-word;
          font-size: 12px;
          max-height: 220px;
          overflow: auto;
          padding: 8px 10px;
          border-radius: 7px;
          background: rgba(127, 127, 127, 0.1);
        }
        .fu-opts {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fu-opt-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .fu-opt-col {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .fu-input {
          background: rgba(127, 127, 127, 0.14);
          border: 1px solid rgba(127, 127, 127, 0.28);
          color: inherit;
          border-radius: 6px;
          padding: 5px 8px;
          font-size: 12px;
        }
        .fu-input[type="number"] {
          width: 72px;
        }
        .fu-input[type="text"] {
          width: 100%;
          box-sizing: border-box;
        }
      `;

      const root = document.createElement('div');
      root.className = 'fu-root';
      container.replaceChildren(style, root);

      const statusCard = document.createElement('div');
      statusCard.className = 'fu-card';

      const header = document.createElement('div');
      header.className = 'fu-header';
      const title = document.createElement('strong');
      title.textContent = '更新状态';
      const badge = document.createElement('span');
      badge.className = 'fu-badge';
      header.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'fu-meta';

      const progressWrap = document.createElement('div');
      progressWrap.className = 'fu-progress-wrap';
      const progressBar = document.createElement('div');
      progressBar.className = 'fu-progress-bar';
      const progressFill = document.createElement('div');
      progressFill.className = 'fu-progress-fill';
      progressBar.appendChild(progressFill);
      const progressText = document.createElement('div');
      progressText.className = 'fu-progress-text';
      progressWrap.append(progressBar, progressText);

      const errorEl = document.createElement('div');
      errorEl.className = 'fu-error';

      const actions = document.createElement('div');
      actions.className = 'fu-actions';

      const btnCheck = document.createElement('button');
      btnCheck.type = 'button';
      btnCheck.className = 'fu-btn';
      btnCheck.textContent = '检查更新';
      btnCheck.addEventListener('click', () => {
        folium.rpc
          .call('check', { manual: true })
          .then((st) => st && store.setState(st))
          .catch((e) => {
            folium.ui.toast(String(e && e.message ? e.message : e), { type: 'error' });
          });
      });

      const btnOneClick = document.createElement('button');
      btnOneClick.type = 'button';
      btnOneClick.className = 'fu-btn fu-btn-primary';
      btnOneClick.textContent = '一键更新';
      btnOneClick.addEventListener('click', () => {
        folium.rpc
          .call('oneClickUpdate')
          .then((st) => st && store.setState(st))
          .catch((e) => {
            folium.ui.toast(String(e && e.message ? e.message : e), { type: 'error' });
          });
      });

      const btnDownload = document.createElement('button');
      btnDownload.type = 'button';
      btnDownload.className = 'fu-btn';
      btnDownload.textContent = '仅下载';
      btnDownload.addEventListener('click', () => {
        folium.rpc
          .call('download')
          .then((st) => st && store.setState(st))
          .catch((e) => {
            folium.ui.toast(String(e && e.message ? e.message : e), { type: 'error' });
          });
      });

      const btnCancel = document.createElement('button');
      btnCancel.type = 'button';
      btnCancel.className = 'fu-btn';
      btnCancel.textContent = '取消下载';
      btnCancel.addEventListener('click', () => {
        folium.rpc
          .call('cancel')
          .then((st) => st && store.setState(st))
          .catch(() => {});
      });

      const btnRelease = document.createElement('button');
      btnRelease.type = 'button';
      btnRelease.className = 'fu-btn';
      btnRelease.textContent = '打开发布页';
      btnRelease.addEventListener('click', () => {
        folium.rpc.call('openRelease').catch(() => {});
      });

      const btnLogs = document.createElement('button');
      btnLogs.type = 'button';
      btnLogs.className = 'fu-btn';
      btnLogs.textContent = '安装日志';
      btnLogs.addEventListener('click', () => {
        folium.rpc.call('openLogs').catch(() => {});
      });

      const adminHint = document.createElement('div');
      adminHint.className = 'fu-hint';
      adminHint.textContent = '提示：目标目录需管理员权限，安装时可能需要输入开机密码。';

      const notesDetails = document.createElement('details');
      notesDetails.className = 'fu-notes';
      const notesSummary = document.createElement('summary');
      notesSummary.textContent = '查看更新说明';
      const notesBody = document.createElement('div');
      notesBody.className = 'fu-notes-body';
      notesDetails.append(notesSummary, notesBody);

      statusCard.append(
        header,
        meta,
        progressWrap,
        errorEl,
        actions,
        adminHint,
        notesDetails
      );

      const optsCard = document.createElement('div');
      optsCard.className = 'fu-card fu-opts';

      const optsTitle = document.createElement('strong');
      optsTitle.textContent = '更新设置';
      optsCard.appendChild(optsTitle);

      const makeToggle = (key, labelText) => {
        const row = document.createElement('label');
        row.className = 'fu-opt-row';
        const span = document.createElement('span');
        span.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => {
          ctx.settings.set({ [key]: input.checked });
        });
        row.append(span, input);
        optsCard.appendChild(row);
        return input;
      };

      const inpAutoCheck = makeToggle('autoCheck', '启动后自动检查更新');

      const intervalRow = document.createElement('label');
      intervalRow.className = 'fu-opt-row';
      const intervalSpan = document.createElement('span');
      intervalSpan.textContent = '自动检查间隔（小时）';
      const inpInterval = document.createElement('input');
      inpInterval.type = 'number';
      inpInterval.min = '1';
      inpInterval.max = '48';
      inpInterval.step = '1';
      inpInterval.className = 'fu-input';
      inpInterval.addEventListener('change', () => {
        const v = Math.min(48, Math.max(1, Math.round(Number(inpInterval.value) || 6)));
        inpInterval.value = String(v);
        ctx.settings.set({ checkIntervalHours: v });
      });
      intervalRow.append(intervalSpan, inpInterval);
      optsCard.appendChild(intervalRow);

      const inpAutoDownload = makeToggle(
        'autoDownload',
        '发现新版本后自动在后台下载（约 300 MB）'
      );
      const inpPromptReady = makeToggle(
        'promptWhenReady',
        '下载完成后弹窗询问是否立即安装'
      );

      const mirrorWrap = document.createElement('label');
      mirrorWrap.className = 'fu-opt-col';
      const mirrorLabel = document.createElement('span');
      mirrorLabel.textContent = '下载加速镜像前缀';
      const inpMirror = document.createElement('input');
      inpMirror.type = 'text';
      inpMirror.className = 'fu-input';
      inpMirror.placeholder = 'https://ghfast.top/';
      inpMirror.addEventListener('change', () => {
        ctx.settings.set({ mirror: inpMirror.value.trim() });
      });
      const mirrorDesc = document.createElement('span');
      mirrorDesc.className = 'fu-hint';
      mirrorDesc.textContent =
        '仅支持公网 HTTPS 前缀，只用于加速安装包下载（失败自动回退直连 GitHub）；版本清单与 SHA-512 始终只从 GitHub 官方独立核验';
      const mirrorWarn = document.createElement('span');
      mirrorWarn.className = 'fu-error';
      mirrorWarn.style.display = 'none';
      mirrorWrap.append(mirrorLabel, inpMirror, mirrorDesc, mirrorWarn);
      optsCard.appendChild(mirrorWrap);

      const footerNote = document.createElement('div');
      footerNote.className = 'fu-hint';
      footerNote.textContent =
        '也可直接在「设置 → 帮助（版本下方）」或「设置 → 通用 → 更新检查」中查看更新并一键更新重启。安装会自动移除下载隔离，用户数据不受影响。';

      root.append(statusCard, optsCard, footerNote);

      const syncSettingsInputs = () => {
        const vals = ctx.settings.get();
        inpAutoCheck.checked = vals.autoCheck !== false;
        inpInterval.value = String(vals.checkIntervalHours ?? 6);
        inpAutoDownload.checked = vals.autoDownload !== false;
        inpPromptReady.checked = vals.promptWhenReady !== false;
        if (document.activeElement !== inpMirror) {
          inpMirror.value = typeof vals.mirror === 'string' ? vals.mirror : '';
        }
      };

      const render = (st) => {
        if (!st) return;

        const status = st.status || 'idle';
        const latestVer = getLatestVersion(st);
        const releaseDate = getReleaseDate(st);
        const notes = getReleaseNotes(st);
        const canUpgrade = hasNewerVersion(st);

        badge.textContent = STATUS_LABELS[status] || status;
        badge.className = 'fu-badge';
        if (status === 'ready' || status === 'available') {
          badge.classList.add('is-accent');
        } else if (status === 'error' || status === 'unsupported') {
          badge.classList.add('is-error');
        }

        meta.replaceChildren();
        const addMeta = (k, v) => {
          const item = document.createElement('div');
          const lbl = document.createElement('span');
          lbl.className = 'fu-meta-label';
          lbl.textContent = k + ':';
          const val = document.createElement('span');
          val.textContent = v;
          item.append(lbl, val);
          meta.appendChild(item);
        };

        addMeta('当前版本', 'v' + (st.currentVersion || '未知'));
        if (latestVer) {
          const dateStr = releaseDate ? `（${formatTime(releaseDate)}）` : '';
          addMeta('最新版本', `v${latestVer}${dateStr}`);
        } else {
          addMeta('最新版本', '—');
        }
        addMeta('上次检查', formatTime(st.lastCheckedAt));

        if (st.mirrorWarning) {
          mirrorWarn.style.display = 'block';
          mirrorWarn.textContent = st.mirrorWarning;
        } else {
          mirrorWarn.style.display = 'none';
        }

        if (status === 'downloading' && st.progress) {
          progressWrap.style.display = 'flex';
          const pct = getDownloadPercent(st);
          progressFill.style.width = `${pct}%`;
          const suffix = st.pendingInstall ? ' · 完成后自动安装重启' : '';
          progressText.textContent = `已下载 ${formatBytes(st.progress.received)} / ${formatBytes(
            st.progress.total
          )} · ${formatSpeed(st.progress.speed)}${suffix}`;
        } else {
          progressWrap.style.display = 'none';
        }

        if (status === 'error' && st.error && st.error.message) {
          errorEl.style.display = 'block';
          errorEl.textContent = st.error.message;
        } else {
          errorEl.style.display = 'none';
        }

        actions.replaceChildren();
        if (status !== 'unsupported') {
          btnCheck.disabled = BUSY_STATUSES.has(status);
          actions.appendChild(btnCheck);

          if (status === 'ready') {
            btnOneClick.textContent = '一键更新并重启';
            btnOneClick.disabled = false;
            actions.appendChild(btnOneClick);
          } else if (status === 'available' || (status === 'error' && canUpgrade)) {
            btnOneClick.textContent = status === 'error' ? '重试一键更新' : '一键更新';
            btnOneClick.disabled = false;
            actions.appendChild(btnOneClick);
            actions.appendChild(btnDownload);
          } else if (status === 'downloading') {
            if (!st.pendingInstall) {
              btnOneClick.textContent = '下载完自动安装';
              btnOneClick.disabled = false;
              actions.appendChild(btnOneClick);
            }
            actions.appendChild(btnCancel);
          }
        }
        actions.append(btnRelease, btnLogs);

        adminHint.style.display =
          (status === 'ready' || (status === 'downloading' && st.pendingInstall)) &&
          st.needsAdmin
            ? 'block'
            : 'none';

        if (notes) {
          notesDetails.style.display = 'block';
          notesBody.textContent = notes;
        } else {
          notesDetails.style.display = 'none';
        }
      };

      syncSettingsInputs();
      const unsubSettings = ctx.settings.onChange(syncSettingsInputs);
      const unsubState = store.subscribe(render);

      store.refresh().then((st) => {
        if (!st) {
          errorEl.style.display = 'block';
          errorEl.textContent = '无法获取更新状态';
        }
      });

      ctx.onDispose(() => {
        unsubSettings();
        unsubState();
      });

      return () => {};
    },
  });

  disposers.push(() => section.unregister());

  const pushConfig = () => {
    folium.rpc.call('configure', section.settings.get()).catch((err) => {
      folium.log.warn('configure failed', err && err.message);
    });
  };
  pushConfig();
  disposers.push(section.settings.onChange(pushConfig));

  const checkCmd = folium.registries.commands.register({
    id: 'check-update',
    label: { 'zh-CN': '检查 Folia 更新', en: 'Check for Folia updates' },
    description: {
      'zh-CN': '立即向 GitHub 检查是否有新版 Folia 可供下载',
      en: 'Check GitHub Releases for a newer Folia version',
    },
    keywords: ['update', 'folia', '检查更新'],
    async run() {
      const st = await folium.rpc.call('check', { manual: true });
      if (st) store.setState(st);
      if (!st) return { message: '检查完成' };
      if (st.status === 'unsupported') return { message: '仅支持 macOS' };
      if (st.status === 'error') {
        throw new Error((st.error && st.error.message) || '检查更新失败');
      }
      if (st.status === 'up-to-date') {
        return { message: `已是最新 v${st.currentVersion}` };
      }
      const latestVer = getLatestVersion(st);
      if (latestVer) {
        return { message: `发现 v${latestVer}` };
      }
      return { message: STATUS_LABELS[st.status] || '检查完成' };
    },
  });
  disposers.push(() => checkCmd.unregister());

  const installCmd = folium.registries.commands.register({
    id: 'install-update',
    label: { 'zh-CN': '一键更新 Folia 并重启', en: 'One-click update Folia and restart' },
    description: {
      'zh-CN': '自动检查、下载校验新版本并替换 Folia.app 重启',
      en: 'Check, download, verify, replace Folia.app and relaunch',
    },
    keywords: ['update', 'install', 'restart', '一键更新', '安装更新'],
    async run() {
      const st = await folium.rpc.call('oneClickUpdate');
      if (st) store.setState(st);
      if (!st) return { message: '已触发一键更新' };
      if (st.status === 'unsupported') return { message: '仅支持 macOS' };
      if (st.status === 'up-to-date') return { message: `当前 v${st.currentVersion} 已是最新版本` };
      if (st.status === 'error') {
        throw new Error((st.error && st.error.message) || '一键更新失败');
      }
      const latestVer = getLatestVersion(st);
      if (st.status === 'installing') {
        return { message: `正在安装 Folia v${latestVer} 并重启…` };
      }
      return { message: latestVer ? `正在更新至 v${latestVer}…` : '已开始一键更新…' };
    },
  });
  disposers.push(() => installCmd.unregister());

  folium.onDispose(() => {
    while (disposers.length) {
      const fn = disposers.pop();
      try {
        fn();
      } catch (_) {}
    }
  });
}

const STORAGE_GRANT_KEY = "avatarGrantId";
const ATTR_PATCHED = "data-folia-am-custom-avatar";
const ATTR_ORIG_SRC = "data-folia-am-orig-src";
const ATTR_ORIG_STYLE = "data-folia-am-orig-style";
const CSS_VAR_URL = "--folia-am-avatar-url";

const STRINGS = {
  zh: {
    pickBtn: "选择图片…",
    removeBtn: "移除",
    enableLabel: "启用自定义头像",
    enableDesc: "替换左上角帐户入口、切换菜单与设置页的默认首字母徽章",
    urlLabel: "网络图片 URL",
    urlHint: "仅支持 https://，未选择本地图片时生效",
    statusDisabled: "自定义头像已停用",
    statusDisabledSub: "当前恢复显示 Apple Music 默认首字母徽章",
    statusLocal: "正在使用本地图片",
    statusLocalFallback: "已选择的本地图片",
    statusUrl: "正在使用网络图片",
    statusEmpty: "尚未设置自定义头像",
    statusEmptySub: "支持 PNG、JPG、WebP、GIF、AVIF",
    toastUpdated: "Apple Music 头像已更新",
    toastPickFailed: "选择图片失败",
  },
  en: {
    pickBtn: "Choose Image…",
    removeBtn: "Remove",
    enableLabel: "Enable Custom Avatar",
    enableDesc: "Replace the default letter badge in the topbar, account switcher, and settings",
    urlLabel: "Image URL",
    urlHint: "https:// only, used when no local image is chosen",
    statusDisabled: "Custom avatar disabled",
    statusDisabledSub: "Showing the default Apple Music letter badge",
    statusLocal: "Using local image",
    statusLocalFallback: "Selected local image",
    statusUrl: "Using image URL",
    statusEmpty: "No custom avatar set",
    statusEmptySub: "Supports PNG, JPG, WebP, GIF, AVIF",
    toastUpdated: "Apple Music avatar updated",
    toastPickFailed: "Failed to pick image",
  },
};

const getDict = (locale) =>
  typeof locale === "string" && locale.toLowerCase().startsWith("zh")
    ? STRINGS.zh
    : STRINGS.en;

const isValidImageUrl = (value) => {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("folia-mod://")) return true;
  if (trimmed.startsWith("data:image/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const toCssUrl = (url) => `url("${url.replace(/["\\\n\r]/g, "\\$&")}")`;

const isAppleMusicButton = (btn) => {
  const label = `${btn.getAttribute("title") || ""} ${btn.getAttribute("aria-label") || ""}`;
  return label.includes("Apple Music");
};

const isAppleMusicRedBg = (el) => {
  const bg = (el?.style?.background || el?.style?.backgroundColor || "").toLowerCase();
  return (
    bg.includes("250, 36, 60") ||
    bg.includes("#fa243c") ||
    bg.includes("252, 60, 68") ||
    bg.includes("#fc3c44") ||
    bg.includes("250, 45, 72")
  );
};

const isAppleMusicAvatarWrapper = (wrapper) => {
  const avatarEl = wrapper.firstElementChild;
  if (!avatarEl || !avatarEl.classList?.contains("rounded-full")) {
    return false;
  }

  const cornerBadge = wrapper.querySelector(
    'span[class*="-bottom-[3px]"][class*="-right-[3px]"]'
  );
  if (cornerBadge) {
    if (cornerBadge.querySelector("svg")) return false;
    const badgeSpan = cornerBadge.querySelector("span") || cornerBadge;
    const letter = (badgeSpan.textContent || "").trim();
    if (letter !== "A") return false;

    const row =
      wrapper.closest("button, [role='menuitem'], [role='option'], div.flex") ||
      wrapper.parentElement;
    const rowText = row?.textContent || "";
    if (rowText.includes("Apple Music")) return true;
    return isAppleMusicRedBg(badgeSpan);
  }

  // Account switcher sidebar row (<Jd /> without corner provider badge):
  // wrapper is inline-flex with 1 child, and the same row contains Apple Music's red "A" mark.
  if (
    wrapper.classList.contains("inline-flex") &&
    wrapper.children.length === 1
  ) {
    const row = wrapper.closest("button, [role='menuitem'], [role='option']");
    if (!row || !(row.textContent || "").includes("Apple Music")) return false;
    const marks = row.querySelectorAll("span.rounded-full.font-bold");
    for (const mark of marks) {
      if (
        !wrapper.contains(mark) &&
        (mark.textContent || "").trim() === "A" &&
        isAppleMusicRedBg(mark)
      ) {
        return true;
      }
    }
  }

  return false;
};

const PANEL_CSS = `
  :host, * {
    box-sizing: border-box;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  .am-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: var(--am-text);
    font-size: 12.5px;
    line-height: 1.4;
    padding-top: 2px;
  }
  .am-hero {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px;
    border-radius: 14px;
    background: var(--am-surface);
    border: 1px solid var(--am-border);
  }
  .am-avatar {
    width: 52px;
    height: 52px;
    border-radius: 9999px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.02em;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    overflow: hidden;
    user-select: none;
  }
  .am-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .am-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--am-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .am-sub {
    font-size: 11.5px;
    color: var(--am-text-sub);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .am-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .am-btn {
    appearance: none;
    border: 1px solid var(--am-border);
    background: var(--am-btn-bg);
    color: var(--am-text);
    height: 30px;
    padding: 0 12px;
    border-radius: 9px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease, opacity 0.15s ease, transform 0.1s ease;
    white-space: nowrap;
  }
  .am-btn:hover {
    background: var(--am-btn-hover);
  }
  .am-btn:active {
    transform: scale(0.98);
  }
  .am-btn-primary {
    background: var(--am-accent-soft);
    border-color: var(--am-accent-border);
  }
  .am-btn-primary:hover {
    background: var(--am-accent-soft-hover);
  }
  .am-btn[hidden] {
    display: none;
  }
  .am-divider {
    height: 1px;
    background: var(--am-border);
    margin: 0 2px;
  }
  .am-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 2px 2px;
  }
  .am-row-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .am-row-label {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--am-text);
  }
  .am-row-desc {
    font-size: 11px;
    color: var(--am-text-sub);
  }
  .am-switch {
    position: relative;
    width: 38px;
    height: 22px;
    border-radius: 9999px;
    border: 1px solid var(--am-border);
    background: var(--am-switch-off);
    cursor: pointer;
    flex-shrink: 0;
    padding: 0;
    transition: background-color 0.18s ease, border-color 0.18s ease;
  }
  .am-switch[aria-checked="true"] {
    background: var(--am-accent);
    border-color: transparent;
  }
  .am-switch-knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 9999px;
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .am-switch[aria-checked="true"] .am-switch-knob {
    transform: translateX(16px);
  }
  .am-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 2px;
  }
  .am-field-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .am-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  .am-input {
    width: 100%;
    height: 32px;
    border-radius: 9px;
    padding: 0 11px;
    font-size: 12px;
    color: var(--am-text);
    background: var(--am-input-bg);
    border: 1px solid var(--am-border);
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .am-input::placeholder {
    color: var(--am-text-sub);
    opacity: 0.65;
  }
  .am-input:focus {
    border-color: var(--am-accent-border);
    box-shadow: 0 0 0 2px var(--am-accent-ring);
  }
`;

export default async function activate(folium) {
  let disposed = false;
  let currentGrantId = null;
  let restoredGrantUrl = "";
  let sectionHandle = null;
  let rafId = 0;

  // Host-document CSS for replacing Apple Music account badges without touching React DOM structure
  folium.registries.styles.register({
    id: "custom-avatar-styles",
    css: `
      [${ATTR_PATCHED}="badge"] {
        background-image: var(${CSS_VAR_URL}) !important;
        background-size: cover !important;
        background-position: center !important;
        background-repeat: no-repeat !important;
        background-color: transparent !important;
        color: transparent !important;
        font-size: 0 !important;
        overflow: hidden !important;
      }
      [${ATTR_PATCHED}="badge"] > svg {
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `,
  });

  const restoreSavedGrant = async () => {
    try {
      const saved = await folium.storage.get(STORAGE_GRANT_KEY);
      if (typeof saved === "string" && saved) {
        currentGrantId = saved;
        const handle = await folium.ui.restoreFile(saved);
        if (handle?.url) {
          restoredGrantUrl = handle.url;
        } else {
          currentGrantId = null;
          restoredGrantUrl = "";
          await folium.storage.delete(STORAGE_GRANT_KEY);
        }
      }
    } catch (err) {
      folium.log.warn("Failed to restore avatar file grant", err);
    }
  };

  const resolveActiveUrl = () => {
    const cfg = sectionHandle?.settings?.get?.() ?? {
      enabled: true,
      imageUrl: "",
    };
    if (cfg.enabled === false) return null;
    if (restoredGrantUrl && isValidImageUrl(restoredGrantUrl)) {
      return restoredGrantUrl;
    }
    if (isValidImageUrl(cfg.imageUrl)) {
      return cfg.imageUrl.trim();
    }
    return null;
  };

  const patchBadgeElement = (el, url) => {
    if (!el) return;
    if (el.tagName === "IMG") {
      if (url) {
        if (!el.hasAttribute(ATTR_ORIG_SRC)) {
          el.setAttribute(ATTR_ORIG_SRC, el.getAttribute("src") || "");
        }
        if (el.getAttribute("src") !== url) {
          el.setAttribute("src", url);
        }
        el.setAttribute(ATTR_PATCHED, "image");
      } else if (el.hasAttribute(ATTR_PATCHED)) {
        const orig = el.getAttribute(ATTR_ORIG_SRC);
        if (orig !== null) {
          el.setAttribute("src", orig);
          el.removeAttribute(ATTR_ORIG_SRC);
        }
        el.removeAttribute(ATTR_PATCHED);
      }
      return;
    }

    if (url) {
      const cssUrl = toCssUrl(url);
      if (!el.hasAttribute(ATTR_ORIG_STYLE)) {
        el.setAttribute(ATTR_ORIG_STYLE, el.getAttribute("style") || "");
      }
      if (el.getAttribute(ATTR_PATCHED) !== "badge") {
        el.setAttribute(ATTR_PATCHED, "badge");
      }
      if (el.style.getPropertyValue(CSS_VAR_URL) !== cssUrl) {
        el.style.setProperty(CSS_VAR_URL, cssUrl);
      }
      if (el.style.getPropertyValue("background-image") !== cssUrl) {
        el.style.setProperty("background-image", cssUrl, "important");
        el.style.setProperty("background-size", "cover", "important");
        el.style.setProperty("background-position", "center", "important");
        el.style.setProperty("background-repeat", "no-repeat", "important");
        el.style.setProperty("background-color", "transparent", "important");
        el.style.setProperty("color", "transparent", "important");
        el.style.setProperty("font-size", "0", "important");
        el.style.setProperty("overflow", "hidden", "important");
      }
    } else if (el.hasAttribute(ATTR_PATCHED)) {
      el.removeAttribute(ATTR_PATCHED);
      const origStyle = el.getAttribute(ATTR_ORIG_STYLE);
      if (origStyle !== null) {
        if (origStyle) {
          el.setAttribute("style", origStyle);
        } else {
          el.removeAttribute("style");
        }
        el.removeAttribute(ATTR_ORIG_STYLE);
      } else {
        el.style.removeProperty(CSS_VAR_URL);
      }
    }
  };

  const applyAllAvatars = () => {
    if (disposed || typeof document === "undefined") return;
    const url = resolveActiveUrl();
    const matched = new Set();

    if (url) {
      const toggles = document.querySelectorAll(
        "button[data-bravais-account-toggle]"
      );
      for (const btn of toggles) {
        if (!isAppleMusicButton(btn)) continue;
        const avatarEl = btn.querySelector(
          '[data-bravais-account-avatar="badge"], [data-bravais-account-avatar="image"]'
        );
        if (avatarEl) {
          matched.add(avatarEl);
          patchBadgeElement(avatarEl, url);
        }
      }

      const wrappers = document.querySelectorAll(
        "span.relative.shrink-0, span.relative.inline-flex.shrink-0"
      );
      for (const wrapper of wrappers) {
        if (!isAppleMusicAvatarWrapper(wrapper)) continue;
        const firstChild = wrapper.firstElementChild;
        if (
          firstChild &&
          (firstChild.tagName === "IMG" || firstChild.tagName === "SPAN")
        ) {
          matched.add(firstChild);
          patchBadgeElement(firstChild, url);
        }
      }
    }

    const patched = document.querySelectorAll(`[${ATTR_PATCHED}]`);
    for (const el of patched) {
      if (!matched.has(el)) {
        patchBadgeElement(el, null);
      }
    }
  };

  const scheduleApply = () => {
    if (disposed || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      applyAllAvatars();
    });
  };

  const pickLocalAvatar = async () => {
    const handle = await folium.ui.pickFile({ accept: "image", persist: true });
    if (!handle?.url) return null;
    if (currentGrantId && currentGrantId !== handle.grantId) {
      try {
        await folium.ui.releaseFile(currentGrantId);
      } catch {}
    }
    currentGrantId = handle.grantId || null;
    restoredGrantUrl = handle.url;
    if (currentGrantId) {
      await folium.storage.set(STORAGE_GRANT_KEY, currentGrantId);
    }
    sectionHandle?.settings?.set?.({ localFileName: handle.name || "本地图片" });
    scheduleApply();
    return handle;
  };

  const clearLocalAvatar = async (updateSettings = true) => {
    if (currentGrantId) {
      try {
        await folium.ui.releaseFile(currentGrantId);
      } catch {}
      currentGrantId = null;
    }
    restoredGrantUrl = "";
    await folium.storage.delete(STORAGE_GRANT_KEY);
    if (updateSettings) {
      sectionHandle?.settings?.set?.({ localFileName: "" });
    }
    scheduleApply();
  };

  const mountSettingsPanel = (container, ctx) => {
    // Scoped stylesheet inside the Shadow DOM host
    const styleEl = document.createElement("style");
    styleEl.textContent = PANEL_CSS;

    const root = document.createElement("div");
    root.className = "am-panel";

    // 1. Hero preview card
    const hero = document.createElement("div");
    hero.className = "am-hero";

    const preview = document.createElement("div");
    preview.className = "am-avatar";

    const meta = document.createElement("div");
    meta.className = "am-meta";
    const titleEl = document.createElement("div");
    titleEl.className = "am-title";
    const subEl = document.createElement("div");
    subEl.className = "am-sub";
    meta.append(titleEl, subEl);

    const actions = document.createElement("div");
    actions.className = "am-actions";

    const pickBtn = document.createElement("button");
    pickBtn.type = "button";
    pickBtn.className = "am-btn am-btn-primary";
    pickBtn.textContent = "选择图片…";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "am-btn";
    clearBtn.textContent = "移除";

    actions.append(pickBtn, clearBtn);
    hero.append(preview, meta, actions);

    // 2. Enable switch row
    const toggleRow = document.createElement("div");
    toggleRow.className = "am-row";

    const toggleText = document.createElement("div");
    toggleText.className = "am-row-text";
    const toggleLabel = document.createElement("span");
    toggleLabel.className = "am-row-label";
    toggleLabel.textContent = "启用自定义头像";
    const toggleDesc = document.createElement("span");
    toggleDesc.className = "am-row-desc";
    toggleDesc.textContent = "替换左上角帐户入口、切换菜单与设置页的默认首字母徽章";
    toggleText.append(toggleLabel, toggleDesc);

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.className = "am-switch";
    switchBtn.setAttribute("role", "switch");
    const switchKnob = document.createElement("span");
    switchKnob.className = "am-switch-knob";
    switchBtn.appendChild(switchKnob);

    toggleRow.append(toggleText, switchBtn);

    const divider = document.createElement("div");
    divider.className = "am-divider";

    // 3. URL input row
    const field = document.createElement("div");
    field.className = "am-field";

    const fieldHead = document.createElement("div");
    fieldHead.className = "am-field-head";
    const urlLabel = document.createElement("label");
    urlLabel.className = "am-row-label";
    urlLabel.textContent = "网络图片 URL";
    const urlHint = document.createElement("span");
    urlHint.className = "am-row-desc";
    urlHint.textContent = "未选择本地图片时生效";
    fieldHead.append(urlLabel, urlHint);

    const inputWrap = document.createElement("div");
    inputWrap.className = "am-input-wrap";
    const urlInput = document.createElement("input");
    urlInput.type = "url";
    urlInput.className = "am-input";
    urlInput.placeholder = "https://example.com/avatar.png";
    inputWrap.appendChild(urlInput);

    field.append(fieldHead, inputWrap);

    root.append(hero, toggleRow, divider, field);
    container.append(styleEl, root);

    const syncUI = () => {
      const dict = getDict(ctx.locale);
      const cfg = ctx.settings.get();
      const theme = ctx.getTheme?.() || {};
      const isDaylight = Boolean(theme.isDaylight);
      const accent = theme.accentColor || "#5b8def";

      pickBtn.textContent = dict.pickBtn;
      clearBtn.textContent = dict.removeBtn;
      toggleLabel.textContent = dict.enableLabel;
      toggleDesc.textContent = dict.enableDesc;
      urlLabel.textContent = dict.urlLabel;
      urlHint.textContent = dict.urlHint;

      root.style.setProperty("--am-accent", accent);
      root.style.setProperty(
        "--am-accent-soft",
        `color-mix(in srgb, ${accent} ${isDaylight ? "16%" : "22%"}, transparent)`
      );
      root.style.setProperty(
        "--am-accent-soft-hover",
        `color-mix(in srgb, ${accent} ${isDaylight ? "24%" : "32%"}, transparent)`
      );
      root.style.setProperty(
        "--am-accent-border",
        `color-mix(in srgb, ${accent} 48%, transparent)`
      );
      root.style.setProperty(
        "--am-accent-ring",
        `color-mix(in srgb, ${accent} 22%, transparent)`
      );
      root.style.setProperty(
        "--am-text",
        theme.primaryColor || (isDaylight ? "#18181b" : "#fafafa")
      );
      root.style.setProperty(
        "--am-text-sub",
        isDaylight ? "rgba(24, 24, 27, 0.56)" : "rgba(250, 250, 250, 0.56)"
      );
      root.style.setProperty(
        "--am-surface",
        isDaylight ? "rgba(0, 0, 0, 0.035)" : "rgba(255, 255, 255, 0.04)"
      );
      root.style.setProperty(
        "--am-btn-bg",
        isDaylight ? "rgba(0, 0, 0, 0.05)" : "rgba(255, 255, 255, 0.07)"
      );
      root.style.setProperty(
        "--am-btn-hover",
        isDaylight ? "rgba(0, 0, 0, 0.09)" : "rgba(255, 255, 255, 0.12)"
      );
      root.style.setProperty(
        "--am-input-bg",
        isDaylight ? "rgba(0, 0, 0, 0.04)" : "rgba(0, 0, 0, 0.24)"
      );
      root.style.setProperty(
        "--am-border",
        isDaylight ? "rgba(0, 0, 0, 0.1)" : "rgba(255, 255, 255, 0.1)"
      );
      root.style.setProperty(
        "--am-switch-off",
        isDaylight ? "rgba(0, 0, 0, 0.16)" : "rgba(255, 255, 255, 0.18)"
      );

      if (container.activeElement !== urlInput && document.activeElement !== urlInput) {
        urlInput.value = typeof cfg.imageUrl === "string" ? cfg.imageUrl : "";
      }

      const enabled = cfg.enabled !== false;
      switchBtn.setAttribute("aria-checked", enabled ? "true" : "false");

      const hasLocal = Boolean(restoredGrantUrl);
      const hasUrl = isValidImageUrl(cfg.imageUrl);
      clearBtn.hidden = !hasLocal;

      const effective = resolveActiveUrl();
      if (effective) {
        preview.style.backgroundImage = toCssUrl(effective);
        preview.style.backgroundColor = "transparent";
        preview.textContent = "";
      } else {
        preview.style.backgroundImage = "";
        preview.style.backgroundColor = "#fa243c";
        preview.style.color = "#ffffff";
        preview.textContent = "A";
      }

      if (!enabled) {
        titleEl.textContent = dict.statusDisabled;
        subEl.textContent = dict.statusDisabledSub;
      } else if (hasLocal) {
        titleEl.textContent = dict.statusLocal;
        subEl.textContent = cfg.localFileName || dict.statusLocalFallback;
      } else if (hasUrl) {
        titleEl.textContent = dict.statusUrl;
        subEl.textContent = cfg.imageUrl.trim();
      } else {
        titleEl.textContent = dict.statusEmpty;
        subEl.textContent = dict.statusEmptySub;
      }
    };

    pickBtn.addEventListener("click", async () => {
      const dict = getDict(ctx.locale);
      try {
        const handle = await pickLocalAvatar();
        if (handle) {
          folium.ui.toast(dict.toastUpdated, { type: "success" });
          syncUI();
        }
      } catch (err) {
        folium.log.error("Failed to pick avatar", err);
        folium.ui.toast(dict.toastPickFailed, { type: "error" });
      }
    });

    clearBtn.addEventListener("click", async () => {
      await clearLocalAvatar(true);
      syncUI();
    });

    switchBtn.addEventListener("click", () => {
      const curr = ctx.settings.get().enabled !== false;
      ctx.settings.set({ enabled: !curr });
      scheduleApply();
      syncUI();
    });

    urlInput.addEventListener("input", () => {
      ctx.settings.set({ imageUrl: urlInput.value });
      scheduleApply();
      syncUI();
    });

    const unsubSettings = ctx.settings.onChange(() => {
      scheduleApply();
      syncUI();
    });
    const unsubTheme = ctx.onChange ? ctx.onChange(syncUI) : () => {};

    syncUI();

    return () => {
      unsubSettings?.();
      unsubTheme?.();
      styleEl.remove();
      root.remove();
    };
  };

  sectionHandle = folium.registries.settingsSections.register({
    id: "avatar-settings",
    label: {
      "zh-CN": "Apple Music 头像",
      en: "Apple Music Avatar",
    },
    description: {
      "zh-CN": "为国区等无社交资料的 Apple Music 帐户设置自定义头像。",
      en: "Set a custom avatar for Apple Music accounts without social profiles.",
    },
    settings: [
      {
        key: "enabled",
        type: "boolean",
        label: { "zh-CN": "启用自定义头像", en: "Enable Custom Avatar" },
        defaultValue: true,
      },
      {
        key: "imageUrl",
        type: "text",
        label: { "zh-CN": "图片 URL", en: "Image URL" },
        defaultValue: "",
        placeholder: "https://example.com/avatar.png",
      },
      {
        key: "localFileName",
        type: "text",
        label: { "zh-CN": "本地文件名", en: "Local File Name" },
        defaultValue: "",
      },
    ],
    settingsPanel: mountSettingsPanel,
  });

  const unsubSection = sectionHandle.settings.onChange(() => {
    const values = sectionHandle?.settings?.get?.() ?? {};
    // Sync Folia's native "Restore defaults" button with stored local file grant
    if (!values.localFileName && currentGrantId) {
      void clearLocalAvatar(false);
    }
    scheduleApply();
  });

  await restoreSavedGrant();
  if (restoredGrantUrl && !sectionHandle.settings.get().localFileName) {
    sectionHandle.settings.set({ localFileName: "已选择的本地图片" });
  }

  const unsubView = folium.events.on("app.viewChanged", () => scheduleApply());
  const unsubAccount = folium.events.on("account.changed", () => scheduleApply());

  folium.every(1200, applyAllAvatars);
  applyAllAvatars();

  folium.onDispose(() => {
    disposed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    unsubView?.();
    unsubAccount?.();
    unsubSection?.();
    if (typeof document !== "undefined") {
      const patched = document.querySelectorAll(`[${ATTR_PATCHED}]`);
      for (const el of patched) {
        patchBadgeElement(el, null);
      }
    }
  });
}

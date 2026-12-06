// client.mjs — renderer half of the mod.
//
// Two jobs, no visible UI:
//   1. expose one Folium setting, "Listening to" (default "Folia"), and
//      forward its value to the main half (which builds the Discord activity);
//   2. Folium's playback snapshot carries no artwork, and cover art is only
//      readable in a mounted context (`FoliumStageContext.getCoverUrl()`), so
//      mount an invisible `stageLayers` entry that forwards public http(s)
//      artwork URLs to the main half over `folium.rpc`.
//      (Only publicly reachable http(s) images can work: Discord fetches the
//      image itself; localhost / file / blob / folia-mod URLs can never work.)

const DEFAULT_ACTIVITY_NAME = 'Folia';

/** Normalize a cover URL the way Folia normalizes it for Discord. Returns null when Discord can't fetch it. */
function normalizeCover(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')) return null;
  if (url.protocol === 'http:') url.protocol = 'https:';
  return url.toString();
}

/** Fire-and-forget RPC; never let a transport error break the player UI. */
function send(folium, name, value) {
  Promise.resolve()
    .then(() => folium.rpc.call(name, value))
    .catch(() => {});
}

export default function activate(folium) {
  // ------------------------------------------------------------------ settings
  const section = folium.registries.settingsSections.register({
    id: 'presence',
    label: { en: 'Discord Rich Presence', 'zh-CN': 'Discord 状态' },
    description: {
      en: "To enable, disable Folia's Discord Rich Presence (Settings - Connections - Discord Rich Presence).",
      'zh-CN': '要启用，请关闭 Folia 的 Discord Rich Presence（设置 - 连接 - Discord 状态）。',
    },
    settings: [
      {
        key: 'activityName',
        type: 'text',
        label: { en: 'Listening to', 'zh-CN': 'Listening to' },
        defaultValue: DEFAULT_ACTIVITY_NAME,
        placeholder: DEFAULT_ACTIVITY_NAME,
        description: {
          en: 'Text shown after "Listening to" in Discord. Default "Folia". Empty falls back to "Folia".',
          'zh-CN': 'Discord 中 "Listening to" 后显示的文字。默认 "Folia"。留空回退为 "Folia"。',
        },
      },
    ],
  });

  const pushActivityName = () => {
    const value = section.settings.get().activityName;
    send(folium, 'activityName', typeof value === 'string' ? value : DEFAULT_ACTIVITY_NAME);
  };
  pushActivityName();
  section.settings.onChange(pushActivityName);

  // ------------------------------------------------------------- artwork relay
  let lastCover; // undefined = nothing sent yet

  const pushCover = (raw) => {
    const normalized = normalizeCover(raw);
    if (normalized === lastCover) return;
    lastCover = normalized;
    send(folium, 'cover', normalized);
  };

  folium.registries.stageLayers.register({
    id: 'discord-cover',
    slot: 'player.stage.back',
    order: 9999,
    interactive: false,
    mount(container, ctx) {
      // Render nothing; read the current cover and keep it in sync.
      const sync = () => pushCover(ctx.getCoverUrl());
      sync();
      const offChange = ctx.onChange(sync);
      const offSong = folium.events.on('playback.songChanged', () => {
        sync();
        queueMicrotask(sync); // cover may arrive a tick after the song swap
      });
      return () => {
        offChange?.();
        offSong?.();
      };
    },
  });

  return () => {};
}

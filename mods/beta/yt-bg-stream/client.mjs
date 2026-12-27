// O Folia so troca o client.mjs ao recarregar; os outros ficam na memoria. A versao no
// endereco (igual a do mod.json) evita misturar arquivos novos com antigos.
import { createUi, formatSeconds } from './ui.mjs?v=2.2.1';
import { offsetAt, alignBySubtitles, correction, normalizeAiEndpoint, canUseAiFallback } from './sync.mjs?v=2.2.1';
import { LANGUAGES, resolveLanguage, translator } from './i18n.mjs?v=2.2.1';

const MODES = ['mv', 'perf', 'studio', 'live', 'vis', 'off'];
const QUALITIES = ['auto', 'max', '1440', '1080', '720', '480'];
const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const AI_MODEL = 'gemini-2.5-flash';

export default function activate(folium) {
  let section = null;
  let offSection = null;
  let lang = '';
  let t = null;
  let lastWantedHeight = 0;
  let lastAiEndpoint = '';
  let lastAiApproved = false;
  let aiInitialized = false;
  let aiSyncingFlag = false;
  let aiBindSeq = 0;
  let pendingAiBind = Promise.resolve();

  const read = (key, fallback) => localStorage.getItem('yt-bg-' + key) ?? fallback;
  const write = (key, value) => {
    if (value === null || value === '') localStorage.removeItem('yt-bg-' + key);
    else localStorage.setItem('yt-bg-' + key, String(value));
  };

  function readAiBinding() {
    try {
      const raw = read('ai-binding', '');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.endpoint !== 'string') return null;
      return { endpoint: parsed.endpoint, keyHash: typeof parsed.keyHash === 'string' ? parsed.keyHash : '' };
    } catch (_) {
      return null;
    }
  }
  function saveAiBinding(binding) {
    if (!binding || !binding.endpoint) write('ai-binding', null);
    else write('ai-binding', JSON.stringify({ endpoint: binding.endpoint, keyHash: binding.keyHash || '' }));
  }
  async function hashKey(secret) {
    const text = String(secret || '');
    if (!text) return '';
    try {
      const data = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (_) {
      // Fallback deterministico caso subtle nao esteja disponivel em algum ambiente de teste.
      let h1 = 0x811c9dc5;
      let h2 = 0x01000193;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
      }
      return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
    }
  }
  function setAiApproved(next) {
    aiSyncingFlag = true;
    try { section && section.settings && section.settings.set({ aiApproved: Boolean(next) }); } catch (_) {}
    aiSyncingFlag = false;
    lastAiApproved = Boolean(next);
  }
  function bindCurrentAiTarget(endpointUrl) {
    const seq = ++aiBindSeq;
    const p = (async () => {
      let keyHash = '';
      try {
        const apiKey = (await folium.secrets.get('apiKey')) || '';
        keyHash = await hashKey(apiKey);
      } catch (_) {}
      if (stopped || seq !== aiBindSeq || lastAiEndpoint !== endpointUrl || !lastAiApproved) return;
      saveAiBinding({ endpoint: endpointUrl, keyHash });
    })();
    pendingAiBind = p.catch(() => {});
    return p;
  }
  function reconcileAiAuthorization(isUserChange) {
    if (aiSyncingFlag) return;
    const vals = settings();
    const norm = normalizeAiEndpoint(vals.baseUrl, AI_URL);
    const curEndpoint = norm.ok ? norm.baseUrl : '';
    const approved = Boolean(vals.aiApproved);
    const binding = readAiBinding();

    if (!aiInitialized) {
      aiInitialized = true;
      lastAiEndpoint = curEndpoint;
      lastAiApproved = approved;
      // Na inicializacao nunca aprova automaticamente um novo destino: exige coincidir com o vinculo salvo.
      if (approved && (!norm.ok || !binding || binding.endpoint !== curEndpoint)) {
        aiBindSeq++;
        saveAiBinding(null);
        setAiApproved(false);
      }
      return;
    }

    const endpointChanged = curEndpoint !== lastAiEndpoint;
    lastAiEndpoint = curEndpoint;

    // Ao trocar o endereco da API, limpa o vinculo anterior e pausa o fallback de IA ate nova autorizacao explicita.
    if (endpointChanged) {
      aiBindSeq++;
      saveAiBinding(null);
      if (approved) {
        setAiApproved(false);
        try { folium.ui.toast(t('aiPausedToast'), { durationMs: 3200 }); } catch (_) {}
      } else {
        lastAiApproved = false;
      }
      return;
    }

    // Rejeita autorizacao para URL invalida ou HTTP nao-loopback.
    if (approved && !norm.ok) {
      aiBindSeq++;
      saveAiBinding(null);
      setAiApproved(false);
      if (isUserChange) {
        try { folium.ui.toast(t('aiHttpsToast'), { durationMs: 3200 }); } catch (_) {}
      }
      return;
    }

    // Usuario autorizou explicitamente (false -> true) o endereco atual: vincula a chave a este destino.
    if (isUserChange && approved && !lastAiApproved && norm.ok) {
      lastAiApproved = true;
      bindCurrentAiTarget(curEndpoint);
      return;
    }

    if (!approved && lastAiApproved) {
      aiBindSeq++;
      lastAiApproved = false;
      saveAiBinding(null);
      return;
    }

    lastAiApproved = approved;
  }

  const settings = () => (section && section.settings && section.settings.get()) || {};
  function readLanguage() {
    lang = resolveLanguage(settings().language, document.documentElement.lang, navigator.language);
    t = translator(lang);
  }
  const qualityLabel = (q) => (q === 'auto' ? t('qAuto') : q === 'max' ? t('qMax') : q + 'p');
  const quality = () => (QUALITIES.includes(settings().quality) ? settings().quality : 'auto');
  // Automatico: acompanha a janela ate 1080p para manter decodificacao suave; 1440p e 4K ficam selecionaveis.
  function wantedHeight() {
    const q = quality();
    if (q === 'max') return 2160;
    if (q !== 'auto') return Number(q);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewHeight = (window.innerHeight || screen.height || 1080) * dpr;
    return viewHeight <= 760 ? 720 : 1080;
  }
  // O Folia mostra os rotulos no idioma dele; aqui vale o idioma escolhido no mod,
  // entao o mesmo texto vai em todas as chaves e a secao e refeita a cada troca.
  function registerSettings() {
    const label = (text) => ({ en: text, 'zh-CN': text, 'zh-TW': text });
    try {
      if (offSection) offSection();
      if (section) section.unregister();
      section = folium.registries.settingsSections.register({
        id: 'yt-bg-settings',
        label: label(t('setTitle')),
        description: label(t('setAbout')),
        settings: [
          {
            key: 'language',
            type: 'select',
            label: label(t('setLang')),
            defaultValue: 'auto',
            options: [{ value: 'auto', label: label(t('setAuto')) }, ...LANGUAGES.map((l) => ({ value: l.id, label: label(l.label) }))]
          },
          {
            key: 'quality',
            type: 'select',
            label: label(t('setQuality')),
            defaultValue: 'auto',
            options: QUALITIES.map((q) => ({ value: q, label: label(qualityLabel(q)) }))
          },
          { key: 'baseUrl', type: 'text', label: label(t('setUrl')), defaultValue: AI_URL, placeholder: AI_URL },
          { key: 'model', type: 'text', label: label(t('setModel')), defaultValue: AI_MODEL, placeholder: AI_MODEL },
          { key: 'apiKey', type: 'secret', label: label(t('setKey')) },
          {
            key: 'aiApproved',
            type: 'boolean',
            label: label(t('setAiApprove')),
            description: label(t('setAiApproveDesc')),
            defaultValue: false
          }
        ]
      });
      offSection = section.settings.onChange(() => onSettings(true));
    } catch (_) {}
  }
  function onSettings(isUserChange = false) {
    const before = lang;
    readLanguage();
    reconcileAiAuthorization(isUserChange);
    const nextHeight = wantedHeight();
    if (lastWantedHeight && nextHeight !== lastWantedHeight && video && mode !== 'off') {
      lastWantedHeight = nextHeight;
      switchQuality(token, nextHeight);
    } else {
      lastWantedHeight = nextHeight;
      refresh();
    }
    if (lang === before) return;
    // Fora do aviso do Folia, para nao trocar a secao enquanto ele a desenha.
    setTimeout(() => {
      if (stopped) return;
      registerSettings();
      if (phase === 'error') errorText = t(errorKey);
      rebuilds.forEach((fn) => fn());
    }, 0);
  }

  let mode = read('mode', 'mv');
  if (!MODES.includes(mode)) mode = 'mv';
  let hidden = read('ui-hidden', '0') === '1';
  let syncOn = read('sync', '1') !== '0';
  let opacity = Math.min(1, Math.max(0.1, parseFloat(read('opacity', '0.48')) || 0.48));

  let song = null; // { key, title, artist, duration }
  let lyrics = [];
  let video = null; // { id, title, channel, duration, thumbUrl }
  let candidates = [];
  let streamUrl = '';
  let phase = 'idle'; // idle | searching | syncing | ready | error
  let errorKey = '';
  let errorText = '';
  let stopped = false;
  let sync = { source: '', match: 0, segments: [] };
  let fallbackData = null;
  let nudge = 0;
  let token = 0;
  let serverGen = 0;
  let previousDuration = 0;
  let resetEngine = () => {};
  let activeVideoEl = null;
  const views = new Set();
  const rebuilds = new Set();
  const refresh = () => views.forEach((fn) => fn());

  // ---- Memoria por musica -------------------------------------------------
  const pickKey = () => 'pick:' + mode + ':' + song.key;
  const nudgeKey = () => 'nudge:' + mode + ':' + song.key + ':' + video.id;
  const loadNudge = () => { nudge = song && video ? parseFloat(read(nudgeKey(), '0')) || 0 : 0; };

  function setNudge(value) {
    if (!song || !video) return;
    nudge = Math.round(value * 100) / 100;
    write(nudgeKey(), nudge || null);
    resetEngine();
    refresh();
  }

  const playback = () => {
    try { return folium.playback.getState() || {}; } catch (_) { return {}; }
  };
  const songKey = (s) => (s.id ? (s.source || 'local') + ':' + s.id : s.title + '|' + (s.artist || '')).toLowerCase();

  // ---- Backend via RPC do host (sem rotas de controle em HTTP) ------------
  function clientMeta() {
    return {
      origin: typeof window !== 'undefined' && window.location ? String(window.location.origin || '') : '',
      protocol: typeof window !== 'undefined' && window.location ? String(window.location.protocol || '') : ''
    };
  }
  async function rpc(method, payload) {
    if (!folium || !folium.rpc || typeof folium.rpc.call !== 'function') {
      throw new Error('rpc-unavailable');
    }
    return folium.rpc.call(method, { ...clientMeta(), ...payload });
  }
  function cancelBackend() {
    if (folium && folium.rpc && typeof folium.rpc.call === 'function') {
      folium.rpc.call('cancel', {}).catch(() => {});
    }
  }

  async function switchQuality(mine, height) {
    if (!video) return;
    try {
      const data = await rpc('prepareStream', { v: video.id, q: height });
      if (mine !== token || !data || !data.ok || !data.streamUrl) return;
      streamUrl = data.streamUrl;
      refresh();
    } catch (_) {}
  }

  // A duracao chega um pouco depois da troca de faixa; ela e essencial para achar o video certo.
  async function waitDuration(mine) {
    for (let i = 0; i < 30 && mine === token; i++) {
      const s = playback();
      const d = Number(s.duration) || 0;
      if (s.song && songKey(s.song) === song.key && d > 0 && (Math.abs(d - previousDuration) > 0.05 || i >= 6)) return d;
      await new Promise((r) => setTimeout(r, 150));
    }
    return 0;
  }

  function explain(error) {
    const e = String(error || '');
    if (e.includes('yt-dlp-not-found')) return 'errYtDlp';
    if (/Sign in|bot/i.test(e)) return 'errLogin';
    if (/timed? ?out|ETIMEDOUT|killed/i.test(e)) return 'errSlow';
    return 'errNone';
  }

  function fail(key) {
    phase = 'error';
    errorKey = key;
    errorText = t(key);
    refresh();
  }

  async function load() {
    const mine = ++token;
    video = null;
    streamUrl = '';
    candidates = [];
    fallbackData = null;
    errorText = '';
    nudge = 0;
    serverGen = 0;
    sync = { source: '', match: 0, segments: [] };
    phase = 'idle';
    if (!song || mode === 'off') {
      cancelBackend();
      return refresh();
    }

    phase = 'searching';
    refresh();
    if (!song.duration) {
      const d = await waitDuration(mine);
      if (mine !== token) return;
      song.duration = d;
      previousDuration = d;
    }
    try {
      const picked = read(pickKey(), '');
      const data = await rpc('resolve', {
        title: song.title,
        artist: song.artist,
        duration: song.duration,
        mode,
        q: wantedHeight(),
        ...(picked && { v: picked })
      });
      if (mine !== token || (data && data.aborted)) return;
      candidates = (data && data.candidates) || [];
      if (!data || !data.ok || !data.video) {
        return fail(data && data.ok ? 'errUpdated' : explain(data && data.error));
      }
      video = data.video;
      streamUrl = data.streamUrl;
      serverGen = data.gen || 0;
      loadNudge();

      // Sincronia ja salva no cache: aplica direto antes de exibir o video, sem salto inicial.
      if (data.cachedSync && data.cachedSync.method === 'audio') {
        return applySync('audio', data.cachedSync.segments, data.cachedSync.match);
      }

      phase = 'syncing';
      refresh();
      await runSync(mine, Boolean(picked), false);
    } catch (_) {
      if (mine !== token) return;
      fail('errLocal');
    }
  }

  // ---- Sincronia ----------------------------------------------------------
  function applySync(source, segments, match) {
    sync = { source, segments, match: match || 0 };
    phase = 'ready';
    refresh();
    resetEngine();
  }

  async function runSync(mine, forced, fresh) {
    const data = await rpc('sync', {
      title: song.title,
      artist: song.artist,
      duration: song.duration,
      mode,
      q: wantedHeight(),
      v: video.id,
      forced: Boolean(forced),
      fresh: Boolean(fresh),
      gen: serverGen
    }).catch(() => ({}));
    if (mine !== token || (data && data.aborted)) return;
    if (data && data.method === 'audio') {
      if (data.videoId !== video.id) {
        if (data.switched && data.switched.video && data.switched.streamUrl) {
          video = data.switched.video;
          streamUrl = data.switched.streamUrl;
          loadNudge();
        } else {
          const other = await rpc('prepareStream', { v: data.videoId, q: wantedHeight() }).catch(() => ({}));
          if (mine !== token) return;
          if (other && other.ok) {
            video = other.video;
            streamUrl = other.streamUrl;
            loadNudge();
          } else return applySync('none', []);
        }
      }
      return applySync('audio', data.segments, data.match);
    }
    fallbackData = data;
    await runFallback(mine);
  }

  function cleanLyrics() {
    let raw = lyrics;
    try { if (!raw.length) raw = folium.lyrics.getLines() || []; } catch (_) {}
    return raw
      .map((l) => ({ sec: Number(l.startTime), text: String(l.fullText || '').trim(), trans: String(l.translation || '').trim() }))
      .filter((l) => l.text.length >= 3 && Number.isFinite(l.sec) && l.sec >= 0 && !/^[^:：]{1,20}[:：]/.test(l.text));
  }

  async function runFallback(mine) {
    const data = fallbackData || {};
    const cues = data.cues || [];
    const lines = cleanLyrics();
    const one = (source, offset) => applySync(source, [{ from: 0, offset }]);

    if (cues.length && lines.length) {
      const offset = alignBySubtitles(lines, cues);
      if (offset !== null) return one('subtitles', offset);
    }
    // Ajuste que voce tinha salvo na versao anterior do mod.
    const legacy = parseFloat(read('offset:' + mode + ':' + song.key, ''));
    if (Number.isFinite(legacy)) return one('saved', legacy);
    if (data.sponsorBlock) return one('sponsorblock', data.sponsorBlock.offset);

    const guess = lines.length && cues.length ? await askAi(lines, cues) : null;
    if (mine !== token) return;
    if (guess !== null) return one('ai', guess);

    const extra = video.duration - song.duration;
    if (mode === 'mv' && song.duration && extra > 1 && extra <= 35) return one('estimate', Math.round(extra * 10) / 10);
    applySync('none', []);
  }

  async function askAi(lines, cues) {
    try {
      await pendingAiBind;
      const vals = settings();
      const endpoint = normalizeAiEndpoint(vals.baseUrl, AI_URL);
      if (!endpoint.ok) return null;

      const apiKey = (await folium.secrets.get('apiKey')) || '';
      if (!apiKey) return null;

      const keyHash = await hashKey(apiKey);
      const binding = readAiBinding();
      if (!canUseAiFallback({ approved: Boolean(vals.aiApproved), endpoint, binding, keyHash })) {
        // Se o endereco mudou fora do evento onChange (ex.: antes de abrir o app), pausa o toggle tambem.
        if (vals.aiApproved && (!binding || binding.endpoint !== endpoint.baseUrl)) {
          setAiApproved(false);
        }
        return null;
      }

      // Se o usuario autorizou o endereco antes de colar a chave pela primeira vez, fixa o hash agora.
      if (!binding.keyHash) {
        saveAiBinding({ endpoint: endpoint.baseUrl, keyHash });
      }

      const model = String(vals.model || AI_MODEL).trim();
      const sysPrompt = 'You synchronize a studio music track with a YouTube MV. Return ONLY a JSON object: {"offset": number}. "offset" is (YouTube video timestamp minus studio audio timestamp) in seconds. If the MV has a 12.5s intro before the song starts, offset is 12.5.';
      const userPrompt = [
        'Song: ' + song.title + ' - ' + song.artist,
        'YouTube Video: ' + video.title,
        'Studio Audio Duration: ' + song.duration.toFixed(1) + 's | YouTube Video Duration: ' + video.duration.toFixed(1) + 's',
        'Studio Lyrics Timestamps:\n' + lines.slice(0, 12).map((l) => l.sec + 's: ' + l.text + (l.trans ? ' (' + l.trans + ')' : '')).join('\n'),
        'YouTube Subtitles Timestamps:\n' + cues.slice(0, 16).map((c) => c.sec + 's: ' + c.text).join('\n')
      ].join('\n\n');
      const resp = await folium.net.fetch(endpoint.requestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content: userPrompt }],
          temperature: 0.1
        }),
        timeoutMs: 10000
      });
      if (!resp.ok) return null;
      const text = String(resp.json().choices[0].message.content || '');
      const num = Number(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).offset);
      return Number.isFinite(num) && num >= -20 && num <= 120 ? num : null;
    } catch (_) {
      return null;
    }
  }

  // ---- Textos -------------------------------------------------------------
  function describe() {
    // Cortes de verdade; deslizes de centesimos numa apresentacao ao vivo nao contam.
    const pieces = sync.segments.filter((s, i, all) => i === 0 || Math.abs(s.offset - all[i - 1].offset) > 0.5).length;
    const many = pieces > 1;
    const say = (tone, status, detail, pillText) => ({ tone, status, detail: detail || '', pillText: pillText || '' });
    if (mode === 'off') return say('', t('isOff'));
    if (!song) return say('', t('idle'), t('idleSub'));
    if (phase === 'searching') return say('busy', t('searching'), song.title + ' · ' + song.artist, t('searchingPill'));
    if (phase === 'error') return say('bad', t('noVideo'), errorText, t('noVideo'));
    if (!syncOn) return say('', t('syncOff'), t('syncOffSub'), t('syncOffPill'));
    if (phase === 'syncing') return say('busy', t('syncing'), t('syncingSub'), t('syncingPill'));

    const offset = formatSeconds((sync.segments[0] ? sync.segments[0].offset : 0) + nudge, lang);
    const at = t('videoAt', { offset });
    const by = (tone, status, detail) => say(tone, t(status), detail, many ? t('edited') : offset);
    switch (sync.source) {
      case 'audio': return by('ok', 'byAudio', many ? t('parts', { n: pieces }) : at);
      case 'subtitles': return by('ok', 'bySubs', at);
      case 'saved': return by('ok', 'bySaved', at);
      case 'manual': return by('ok', 'byYou', at);
      case 'sponsorblock': return by('warn', 'approx', t('sponsorSub'));
      case 'ai': return by('warn', 'approx', t('aiSub'));
      case 'estimate': return by('warn', 'estimated', t('estimatedSub'));
      default: return by('warn', 'failed', t('failedSub'));
    }
  }

  // ---- Acoes da interface -------------------------------------------------
  const actions = {
    setQuality(value) {
      try { section.settings.set({ quality: value }); } catch (_) {}
    },
    setMode(id) {
      if (id === mode) return;
      mode = id;
      write('mode', mode);
      load();
    },
    toggleSync() {
      syncOn = !syncOn;
      write('sync', syncOn ? '1' : '0');
      resetEngine();
      refresh();
    },
    nudge(delta) { setNudge(delta === 0 ? 0 : nudge + delta); },
    resync() {
      if (!video || phase === 'searching') return;
      setNudge(0);
      phase = 'syncing';
      refresh();
      runSync(token, Boolean(read(pickKey(), '')), true);
    },
    lockHere() {
      if (!activeVideoEl || !video) return;
      const position = Number(playback().position) || 0;
      const current = activeVideoEl.currentTime - position;
      if (sync.segments.length) setNudge(current - offsetAt(sync.segments, position));
      else {
        nudge = 0;
        sync = { source: 'manual', match: 0, segments: [{ from: 0, offset: 0 }] };
        setNudge(current);
      }
      phase = 'ready';
      syncOn = true;
      write('sync', '1');
      refresh();
    },
    pick(id) {
      if (!song) return;
      write(pickKey(), id || null);
      load();
    },
    setOpacity(value) {
      opacity = value;
      write('opacity', value);
      refresh();
    },
    setHidden(next) {
      hidden = next;
      write('ui-hidden', hidden ? '1' : '0');
      refresh();
      if (hidden) folium.ui.toast(t('hiddenToast'), { durationMs: 1800 });
    }
  };

  readLanguage();
  registerSettings();
  onSettings(); // so agora da para ler o idioma salvo

  // ---- Camada de video ----------------------------------------------------
  folium.registries.stageLayers.register({
    id: 'yt-bg-layer',
    slot: 'player.stage.front',
    mount(container, ctx) {
      const el = document.createElement('video');
      el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;opacity:0;transition:opacity .5s ease;will-change:opacity;';
      el.muted = true;
      el.loop = true;
      el.playsInline = true;
      el.preload = 'auto';
      container.appendChild(el);
      activeVideoEl = el;

      const makeUi = () => createUi(container, { modes: MODES, qualities: QUALITIES, qualityLabel, actions, t, lang });
      let ui = makeUi();
      let mountedUrl = '';
      let correcting = false;
      let lastSeekAt = 0;
      let lastRateAt = 0;
      let lastOffset = 0;
      let seekLead = 0.25; // quanto o pulo costuma demorar; aprendido a cada pulo
      let seekPending = false;
      let farSince = 0; // desde quando o video esta longe do ponto certo
      let drift = null; // erro suavizado, para nao reagir a cada tremida da posicao
      let shown = false;
      let retries = 0;
      let lastBlend = '';
      let lastOpacity = '';
      let lastDaylight = null;
      let lastAccent = '';
      let lastPlayState = '';

      const setRate = (rate, nowMs) => {
        const r = Math.round(rate * 100) / 100;
        if (el.playbackRate === r) return;
        // Evita trocar velocidade a todo instante enquanto corrige (reduz engasgos do decodificador).
        const cur = el.playbackRate;
        const changingActive = r !== 1 && cur !== 1 && Math.sign(r - 1) === Math.sign(cur - 1);
        if (changingActive && nowMs - lastRateAt < 600) return;
        lastRateAt = nowMs;
        el.playbackRate = r;
      };
      const wanted = (position) => {
        const tPos = position + offsetAt(sync.segments, position) + nudge;
        return el.duration > 0 && tPos >= el.duration ? tPos % el.duration : tPos;
      };

      function step(force) {
        if (!mountedUrl || el.readyState < 1 || document.hidden) return;
        const { position, state } = playback();
        const playing = state === 'playing';
        const nowMs = performance.now();

        // Enquanto ainda analisa o audio, toca suave em 1x sem ficar pulando para offset 0.
        if (!syncOn || phase === 'syncing' || typeof position !== 'number' || !Number.isFinite(position)) {
          setRate(1, nowMs);
          if (playing && el.paused) el.play().catch(() => {});
          if (!playing && !el.paused) el.pause();
          return;
        }

        const target = wanted(position);
        // A musica comeca antes do video: espera no primeiro quadro.
        if (target < 0) {
          setRate(1, nowMs);
          if (!el.paused) el.pause();
          if (el.currentTime > 0.05 && !el.seeking) el.currentTime = 0;
          return;
        }
        if (!playing) {
          setRate(1, nowMs);
          if (!el.paused) el.pause();
          if (!el.seeking && Math.abs(target - el.currentTime) > 0.35) el.currentTime = target;
          return;
        }
        if (el.paused) el.play().catch(() => {});
        if (el.seeking) return;

        // So ajusta velocidade ou pulos nao forcados quando ja ha quadro pronto (evita travar buffer).
        if (!force && el.readyState < 2) return;

        const diff = target - el.currentTime;
        // Corte real do clipe editado (>0,5 s): pula ja; micro-deslizes ao vivo seguem pela velocidade.
        const offset = offsetAt(sync.segments, position);
        if (Math.abs(offset - lastOffset) > 0.5) force = true;
        lastOffset = offset;

        // A posicao que vem do player remoto as vezes da um salto e volta: so pula
        // de novo se o video continuar longe por meio segundo.
        if (Math.abs(diff) <= 1.35) farSince = 0;
        else if (!farSince) farSince = nowMs;
        if (farSince && !force && nowMs - farSince < 500) return;

        drift = drift === null || force || farSince ? diff : drift + (diff - drift) * 0.25;
        const fix = correction(drift, correcting, force || nowMs - lastSeekAt > 3000);
        if (fix.seek) {
          farSince = 0;
          drift = null;
          correcting = false;
          setRate(1, nowMs);
          // Trecho ja baixado pula na hora; so o que vem da rede precisa de folga.
          let ready = false;
          for (let i = 0; i < el.buffered.length; i++) {
            if (target >= el.buffered.start(i) && target < el.buffered.end(i) - 0.5) { ready = true; break; }
          }
          lastSeekAt = nowMs;
          seekPending = !ready;
          el.currentTime = Math.min(target + (ready ? 0.03 : seekLead), (el.duration || Infinity) - 0.1);
          return;
        }
        correcting = fix.rate !== 1;
        setRate(fix.rate, nowMs);
      }

      // Depois de cada pulo, mede o atraso real e compensa no proximo.
      const onPlaying = () => {
        const first = !shown;
        shown = true;
        retries = 0;
        if (first) render();
        else paint();
        if (!seekPending) return;
        seekPending = false;
        const { position } = playback();
        if (typeof position === 'number') {
          const late = wanted(position) - el.currentTime;
          if (Math.abs(late) < 5) seekLead = Math.min(1.5, Math.max(0, seekLead + late * 0.4));
        }
      };
      const onError = () => {
        if (!mountedUrl || !video || retries >= 2) return;
        retries++;
        const failedId = video.id;
        const mine = token;
        setTimeout(async () => {
          if (stopped || mine !== token || !video || video.id !== failedId) return;
          try {
            const refreshed = await rpc('prepareStream', { v: failedId, q: wantedHeight(), fresh: true });
            if (stopped || mine !== token || !refreshed || !refreshed.ok || !refreshed.streamUrl) return;
            streamUrl = refreshed.streamUrl;
            mountedUrl = streamUrl;
            el.src = streamUrl;
            el.load();
          } catch (_) {}
        }, 1200 * retries);
      };
      el.addEventListener('playing', onPlaying);
      el.addEventListener('error', onError);
      el.addEventListener('loadedmetadata', () => step(true));

      function theme() {
        try { return ctx.getTheme() || {}; } catch (_) { return {}; }
      }
      function paint() {
        const day = Boolean(theme().isDaylight);
        // "screen" some em fundo claro; nele o video entra normal. Com "screen", escurecer
        // e o mesmo que baixar a opacidade, e sai bem mais barato que um filtro em tela cheia.
        const nextBlend = day ? 'normal' : 'screen';
        const nextOpacity = mountedUrl && shown ? String(day ? opacity : opacity * 0.85) : '0';
        if (nextBlend !== lastBlend) { lastBlend = nextBlend; el.style.mixBlendMode = nextBlend; }
        if (nextOpacity !== lastOpacity) { lastOpacity = nextOpacity; el.style.opacity = nextOpacity; }
      }

      const render = () => {
        const next = mode === 'off' || !streamUrl ? '' : streamUrl;
        if (next !== mountedUrl) {
          mountedUrl = next;
          shown = false;
          retries = 0;
          correcting = false;
          drift = null;
          farSince = 0;
          lastSeekAt = 0;
          lastOffset = 0;
          if (next) el.src = next;
          else { el.pause(); el.removeAttribute('src'); el.load(); }
        }
        paint();
        const look = theme();
        lastDaylight = Boolean(look.isDaylight);
        lastAccent = look.accentColor || '#fff';
        ui.render({
          ...describe(), mode, hidden, syncOn, nudge, opacity, video, candidates,
          quality: quality(), resolution: shown ? Math.min(el.videoWidth, el.videoHeight) : 0,
          picked: Boolean(song && read(pickKey(), '')),
          daylight: lastDaylight, accent: lastAccent
        });
      };

      resetEngine = () => {
        lastSeekAt = 0;
        drift = null;
        farSince = 0;
        step(true);
      };
      const timer = setInterval(() => step(false), 250);
      let unsubscribe = null;
      // Nao dispara render()/step() em todo tick de tempo do host; so reage a mudanca de tema ou play/pause.
      try {
        unsubscribe = ctx.subscribe(() => {
          const look = theme();
          const day = Boolean(look.isDaylight);
          const acc = look.accentColor || '#fff';
          if (day !== lastDaylight || acc !== lastAccent) render();
          const curState = String(playback().state || '');
          if (curState !== lastPlayState) {
            lastPlayState = curState;
            step(false);
          }
        });
      } catch (_) {}
      const rebuild = () => { ui.destroy(); ui = makeUi(); render(); ui.wake(); };
      views.add(render);
      rebuilds.add(rebuild);
      render();
      ui.wake();

      return () => {
        clearInterval(timer);
        views.delete(render);
        rebuilds.delete(rebuild);
        if (typeof unsubscribe === 'function') unsubscribe();
        mountedUrl = '';
        el.pause();
        el.removeAttribute('src');
        el.load();
        if (activeVideoEl === el) { activeVideoEl = null; resetEngine = () => {}; }
        ui.destroy();
        el.remove();
      };
    }
  });

  // ---- Eventos ------------------------------------------------------------
  function onSong(next) {
    if (!next || !next.title) return;
    const key = songKey(next);
    if (song && song.key === key) return;
    song = { key, title: next.title, artist: next.artist || '', duration: 0 };
    lyrics = [];
    load();
  }

  const offs = [];
  const on = (name, fn) => {
    try { offs.push(folium.events.on(name, fn)); } catch (_) {}
  };
  on('playback.songChanged', (e) => onSong(e.song));
  on('playback.seeked', () => resetEngine());
  on('lyrics.loaded', (e) => {
    if (!Array.isArray(e.lines) || !e.lines.length) return;
    lyrics = e.lines;
    // A letra chegou depois: vale tentar de novo se ainda estamos no chute.
    if (phase === 'ready' && fallbackData && ['none', 'estimate', 'sponsorblock'].includes(sync.source)) runFallback(token);
  });

  const onKey = (e) => {
    if (e.altKey && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      actions.setHidden(!hidden);
    }
  };
  window.addEventListener('keydown', onKey);
  const boot = setTimeout(() => onSong(playback().song), 300);

  return () => {
    token++;
    stopped = true;
    cancelBackend();
    if (offSection) offSection();
    clearTimeout(boot);
    window.removeEventListener('keydown', onKey);
    offs.forEach((off) => { if (typeof off === 'function') off(); });
  };
}

// index.cjs — main-process half of the mod.
//
// Replaces Folia's built-in Discord Rich Presence (`electron/discordPresence.cjs`,
// which can't be reached through the Folium contract) by driving Discord's local
// RPC (IPC) ourselves with a tiny dependency-free client, sending a Cider-style
// `Listening` activity.
//
// Folia's built-in Discord Rich Presence has NO style/layout configuration and its
// Discord application id can't be changed; disable it yourself in Folia Settings ->
// Connections -> Discord Rich Presence before enabling this mod.
//
// ---------------------------------------------------------------------------
// Resulting Discord card (Cider-style, NO album name):
//   Folia                                         <- app name
//   Listening to Folia                            <- type 2 + name (mod setting)
//   [ album artwork ]  Track title                <- details
//                      Artist                     <- state
//   0:00 ━━━━━━━━━━━━ 3:45                        <- elapsed / total progress bar
// ---------------------------------------------------------------------------
//
// Timer semantics:
//   * `timestamps.start` = now - trackPosition; `timestamps.end` = start + duration
//     -> `0:00 ━━ 0:00` in TRACK time, NOT time since the app started.
//   * `timestamps` are NOT re-sent while steadily playing (they don't move); only
//     on track/artist/art change or seek. Discord ticks the bar client-side.
//   * On pause/stop/no-track the presence is CLEARED. Discord has no "hide
//     timestamps" flag and renders elapsed-from-start for any live activity, so
//     clearing is the only way to make the timer disappear when paused.
// ---------------------------------------------------------------------------

'use strict';

const net = require('node:net');
const path = require('node:path');

// Folia's own Discord application id (electron/discordPresence.cjs DEFAULT_DISCORD_APPLICATION_ID;
// app id can't be changed in Folia). Override with env FOLIA_DISCORD_APPLICATION_ID.
const DEFAULT_APPLICATION_ID = '1518508445483925645';

// Discord renders `Listening to {name}` for type 2. This mod sets `name` from the
// "Listening to" setting; default "Folia". (App name, e.g. "Folia", comes
// from the Discord application id.)
const DEFAULT_ACTIVITY_NAME = 'Folia';
const ACTIVITY_TYPE_LISTENING = 2;
const MAX_FIELD_LENGTH = 128;

// Discord allows ~5 presence updates / 20s. Re-send only on real change + throttle bursts.
const MIN_SEND_INTERVAL_MS = 1500;
const POLL_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function truncate(value, max = MAX_FIELD_LENGTH) {
  const s = String(value);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function finiteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** The "Listening to" text: trimmed, truncated, non-empty (default "Folia"). */
function normalizeActivityName(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return truncate(trimmed || DEFAULT_ACTIVITY_NAME);
}

/** Normalize artwork URL: only publicly reachable http(s); http->https. Discord fetches it itself. */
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

// ---------------------------------------------------------------------------
// Discord IPC (local RPC) — minimal, dependency-free.
// Docs: https://docs.discord.com/developers/topics/rpc
// Frame: uint32LE opcode | uint32LE length | JSON payload.
// Opcodes: 0 HANDSHAKE, 1 FRAME, 2 CLOSE, 3 PING, 4 PONG. We use 0 + 1.
// ---------------------------------------------------------------------------

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;

function encodeFrame(op, payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.allocUnsafe(8);
  header.writeUInt32LE(op, 0);
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

function pipeCandidates() {
  const names = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i++) names.push(`\\\\.\\pipe\\discord-ipc-${i}`);
  } else {
    // Discord resolves prefix in order: XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP, then /tmp.
    const prefixes = [];
    const { XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP } = process.env;
    if (XDG_RUNTIME_DIR) prefixes.push(XDG_RUNTIME_DIR);
    if (TMPDIR) prefixes.push(TMPDIR);
    if (TMP) prefixes.push(TMP);
    if (TEMP) prefixes.push(TEMP);
    prefixes.push('/tmp');
    const seen = new Set();
    for (const prefix of prefixes) {
      if (seen.has(prefix)) continue;
      seen.add(prefix);
      for (let i = 0; i < 10; i++) names.push(path.join(prefix, `discord-ipc-${i}`));
    }
  }
  return names;
}

class DiscordIpc {
  constructor(applicationId, log) {
    this.applicationId = applicationId;
    this.log = log;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.ready = false;
    this.connecting = null;
    this.nonceCounter = 0;
    this.lastError = null;
    this.destroyed = false;
    this.readyListeners = [];
  }

  get isConnected() {
    return Boolean(this.socket && this.ready && !this.socket.destroyed);
  }

  async ensureConnected() {
    if (this.destroyed) return false;
    if (this.isConnected) return true;
    if (this.connecting) return this.connecting;
    this.connecting = this._connect().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  async _connect() {
    this._teardownSocket();
    for (const pipe of pipeCandidates()) {
      try {
        await this._connectPipe(pipe);
        this.ready = true;
        this.lastError = null;
        return true;
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
        this._teardownSocket();
      }
    }
    this.ready = false;
    return false;
  }

  _connectPipe(pipe) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = net.connect(pipe);
      this.socket = socket;
      this.buffer = Buffer.alloc(0);
      this.readyListeners = [];

      let timer = null;
      const cleanup = (removeData) => {
        if (timer) { clearTimeout(timer); timer = null; }
        socket.removeListener('error', onError);
        socket.removeListener('close', onClose);
        socket.removeListener('connect', onConnect);
        if (removeData) socket.removeListener('data', onData);
      };
      const succeed = () => {
        if (!settled) {
          settled = true;
          cleanup(false); // keep the persistent `data` listener for later frames
          this.readyListeners = this.readyListeners.filter((fn) => fn !== onReady);
          resolve();
        }
      };
      const fail = (err) => { if (!settled) { settled = true; cleanup(true); reject(err); } };

      const onReady = (payload) => { if (payload && payload.evt === 'READY') succeed(); };
      const onError = (err) => { this.ready = false; fail(err); };
      const onClose = () => { this.ready = false; fail(new Error('closed before READY')); };
      const onConnect = () => { socket.write(encodeFrame(OP_HANDSHAKE, { v: 1, client_id: this.applicationId })); };
      const onData = (chunk) => { this._onData(chunk); };

      this.readyListeners.push(onReady);

      socket.once('error', onError);
      socket.once('close', onClose);
      socket.on('connect', onConnect);
      socket.on('data', onData);
      socket.on('error', () => { this.ready = false; });  // stay accurate after handshake
      socket.on('close', () => { this.ready = false; });

      timer = setTimeout(() => fail(new Error('timeout waiting for READY')), 4000);
    });
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readUInt32LE(0);
      const len = this.buffer.readUInt32LE(4);
      if (this.buffer.length < 8 + len) break;
      const raw = this.buffer.subarray(8, 8 + len).toString('utf8');
      this.buffer = this.buffer.subarray(8 + len);
      let payload = null;
      try { payload = JSON.parse(raw); } catch { payload = null; }
      if (op !== OP_FRAME || !payload) continue;
      if (payload.evt === 'READY') {
        for (const fn of this.readyListeners.slice()) { try { fn(payload); } catch {} }
      }
      if (payload.evt === 'ERROR') {
        this.lastError = (payload.data && payload.data.message) || 'discord error';
        this.log?.warn?.('Discord RPC error', payload.data);
      }
    }
  }

  _teardownSocket() {
    if (this.socket) { try { this.socket.removeAllListeners(); this.socket.destroy(); } catch {} }
    this.socket = null;
    this.ready = false;
    this.buffer = Buffer.alloc(0);
    this.readyListeners = [];
  }

  _send(cmd, args) {
    if (!this.socket || this.socket.destroyed) return false;
    const nonce = `mod-${Date.now()}-${++this.nonceCounter}`;
    try {
      this.socket.write(encodeFrame(OP_FRAME, { cmd, args, nonce }));
      return true;
    } catch (err) {
      this.lastError = err && err.message ? err.message : String(err);
      this.ready = false;
      return false;
    }
  }

  /** @param {object} activity Discord activity object (snake_case). */
  async setActivity(activity) {
    if (!(await this.ensureConnected())) return false;
    return this._send('SET_ACTIVITY', { pid: process.pid, activity });
  }

  /** Clear our presence. `@xhayper/discord-rpc` sends SET_ACTIVITY with no `activity`. */
  async clearActivity() {
    if (!(await this.ensureConnected())) return false;
    return this._send('SET_ACTIVITY', { pid: process.pid });
  }

  async destroy() {
    this.destroyed = true;
    try { await this.clearActivity(); } catch {}
    await new Promise((r) => setTimeout(r, 50)); // let the socket flush
    this._teardownSocket();
  }
}

// ---------------------------------------------------------------------------
// Activity building (Cider-style; NO album name; track-time progress)
// ---------------------------------------------------------------------------

/** @returns {object|null} a Discord activity, or null when nothing to show / not playing. */
function buildActivity(snapshot, coverUrl, { activityName = DEFAULT_ACTIVITY_NAME } = {}) {
  if (!snapshot) return null;
  if (snapshot.state !== 'playing') return null; // paused/stopped -> cleared (no timer)

  const song = snapshot.song;
  if (!song || !String(song.title || '').trim()) return null;

  const title = truncate(String(song.title).trim());
  const artist = String(song.artist || '').trim();
  const position = Math.max(0, finiteNumber(snapshot.position, 0));
  const duration = Math.max(0, finiteNumber(snapshot.duration, 0));

  const activity = {
    name: normalizeActivityName(activityName), // "Listening to {name}"
    type: ACTIVITY_TYPE_LISTENING,
    details: title,                            // track title
    instance: false,
    // `state` = artist. NO album name. Omitted when there is no artist.
  };
  if (artist) activity.state = truncate(artist);

  const cover = normalizeCover(coverUrl);      // public https artwork; no `large_text` album name
  if (cover) activity.assets = { large_image: cover };

  // Track-time progress `0:00 ━━ 0:00`, NOT time since app started. Only when duration known.
  if (duration > 0) {
    const startMs = Math.round(Date.now() - position * 1000);
    activity.timestamps = { start: startMs, end: Math.round(startMs + duration * 1000) };
  }

  return activity;
}

function activityKey(activity) {
  if (!activity) return 'empty';
  return JSON.stringify({
    name: activity.name,
    details: activity.details,
    state: activity.state ?? null,
    large_image: activity.assets?.large_image ?? null,
    // round to seconds so steady playback doesn't re-trigger sends; a seek moves start/end.
    start: activity.timestamps ? Math.round(activity.timestamps.start / 1000) : null,
    end: activity.timestamps ? Math.round(activity.timestamps.end / 1000) : null,
  });
}

// ---------------------------------------------------------------------------
// Mod entry
// ---------------------------------------------------------------------------

/** @param {import('../folium').FoliumMainApi} api */
module.exports = function activate(api) {
  const log = api.log;

  const applicationId = process.env.FOLIA_DISCORD_APPLICATION_ID || DEFAULT_APPLICATION_ID;
  const discord = new DiscordIpc(applicationId, log);

  // --- relayed from the client half -----------------------------------------
  let coverUrl = null;
  let activityName = DEFAULT_ACTIVITY_NAME;

  api.rpc.handle('cover', (url) => { coverUrl = typeof url === 'string' ? url : null; return true; });
  api.rpc.handle('activityName', (value) => {
    activityName = normalizeActivityName(value);
    void publish(true); // re-push immediately
    return activityName;
  });

  // --- presence -------------------------------------------------------------
  let lastKey = 'empty';
  let lastSendAt = 0;
  let sending = false;
  let pending = false;
  let pendingTimer = null;

  const readSnapshot = () => {
    try { return api.runtime.getPlaybackSnapshot(); } catch { return null; }
  };

  const publish = async (force = false) => {
    if (sending) { pending = true; return; }
    sending = true;
    try {
      const snapshot = readSnapshot();
      const activity = buildActivity(snapshot, coverUrl, { activityName });
      const key = activityKey(activity);
      const now = Date.now();

      if (!activity) {
        // paused / stopped / no track -> remove presence so no timer remains
        if (lastKey !== 'empty') { try { await discord.clearActivity(); } catch {} lastKey = 'empty'; }
        return;
      }

      if (!force && key === lastKey) return;                                   // nothing changed
      if (!force && now - lastSendAt < MIN_SEND_INTERVAL_MS) { pending = true; return; } // throttle; retry

      try {
        if (await discord.setActivity(activity)) { lastKey = key; lastSendAt = now; }
      } catch (err) {
        log?.warn?.('Discord setActivity failed', err && err.message ? err.message : String(err));
      }
    } finally {
      sending = false;
      if (pending) {
        pending = false;
        if (pendingTimer) clearTimeout(pendingTimer);
        pendingTimer = setTimeout(() => { pendingTimer = null; void publish(true); }, MIN_SEND_INTERVAL_MS);
      }
    }
  };

  // --- start ----------------------------------------------------------------
  const timer = setInterval(() => { void publish(false); }, POLL_INTERVAL_MS);
  void publish(true);

  // --- teardown -------------------------------------------------------------
  let disposed = false;
  api.onDispose(async () => {
    if (disposed) return;
    disposed = true;
    clearInterval(timer);
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    try { await discord.destroy(); } catch {}
  });

  log?.info?.(`${api.manifest.id} ${api.manifest.version} loaded; Discord application ${applicationId}`);
  return undefined;
};

// Exposed for tests; the Folium loader uses `module.exports` itself as `activate`.
module.exports.DiscordIpc = DiscordIpc;
module.exports.buildActivity = buildActivity;
module.exports.activityKey = activityKey;
module.exports.normalizeCover = normalizeCover;
module.exports.normalizeActivityName = normalizeActivityName;

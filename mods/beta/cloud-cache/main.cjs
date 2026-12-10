"use strict";

// main.cjs
// The local half of the "cloud cache AI provider": Folia's OpenAI-compatible connection is pointed
// at this server, the theme ask is answered from api.folia-ce.cn when the song is already there, and
// only a miss is forwarded to the user's own upstream. Everything else Folia sends over the same
// connection (lyric segmentation, the connection test, model listing) is proxied untouched.
//
// The server binds 127.0.0.1 only and needs a per-install token in the path, so another local
// program cannot use it as a relay. The user's AI key is never stored here: it arrives in the
// Authorization header of Folia's request and is forwarded as is.

const http = require("node:http");
const crypto = require("node:crypto");

const CLOUD_BASE = "https://api.folia-ce.cn";
const CLOUD_SCHEMA = "v1";
const THEME_KIND = "theme";
const STAGE_KIND = "stage";
const DEFAULT_PORT = 39123;
const CLOUD_TIMEOUT_MS = 8000;
const UPSTREAM_TIMEOUT_MS = 120000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_MATCHES = 5;
const MIN_EVIDENCE_LENGTH = 2;
const CONTEXT_MAX_AGE_MS = 120000;
const LOOKUP_CACHE_TTL_MS = 120000;

/** Shown when a miss has nowhere to go. It is the one setup step people skip. */
const NO_UPSTREAM_MESSAGE = "cloud-cache: 还没填上游地址。打开播放器面板的「云缓存」页签，在「上游地址」里填你原来的 AI 接口（例如 https://api.deepseek.com/v1），保存后再试。";
const SELF_TARGET_MESSAGE = "cloud-cache: 上游地址不能是本模组自己的地址（会转发给自己）。";
const INSECURE_UPSTREAM_MESSAGE = "cloud-cache: 上游地址必须是 https（本机地址可以用 http）。请在「云缓存」页签里改。";
const INVALID_UPSTREAM_MESSAGE = "cloud-cache: 上游地址不是合法的 URL（例如 https://api.deepseek.com/v1）。";

/** Hosts that mean "this machine": plain http is accepted for a provider running here. */
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

// The theme ask is the only request that may be answered from the cache. Its system prompt is the
// host's buildThemeSystemPrompt; this line is the part that does not change between versions.
const THEME_MARKER = /generate\s+TWO\s+visual\s+theme\s+configurations/i;

/** Words that appear in every song: they are no evidence that a candidate is this song. */
const NON_EVIDENCE = new Set([
    "我", "你", "他", "她", "它", "我们", "你们", "他们", "自己",
    "的", "了", "着", "过", "吗", "呢", "吧", "啊", "呀", "哦",
    "把", "被", "和", "与", "跟", "就", "都", "也", "还", "又", "再",
    "在", "是", "有", "没", "不", "很", "太", "最", "更", "会", "能",
    "这", "那", "这个", "那个", "什么", "怎么", "为什么", "一个", "一些",
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "is", "are",
    "my", "me", "you", "it", "that", "this",
]);

const md5 = (value) => crypto.createHash("md5").update(value, "utf8").digest("hex");
const flatten = (value) => String(value ?? "").replace(/\s+/g, "").toLowerCase();
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isDualTheme = (value) => isObject(value) && isObject(value.light) && isObject(value.dark);

/** The same evidence rule as Folia-Lite: every word the AI marked must appear in this lyric text. */
const matchesLyric = (words, lyricText) => {
    const haystack = flatten(lyricText);
    if (!haystack) return false;
    const evidence = [...new Set(
        (Array.isArray(words) ? words : [])
            .map((word) => flatten(word))
            .filter((word) => word.length >= MIN_EVIDENCE_LENGTH && !NON_EVIDENCE.has(word)),
    )];
    if (evidence.length === 0) return false;
    return evidence.every((word) => haystack.includes(word));
};

const wordsOfTheme = (theme) => {
    const out = [];
    const read = (list) => {
        if (!Array.isArray(list)) return;
        for (const entry of list) {
            const word = isObject(entry) ? String(entry.word ?? "").trim() : "";
            if (word && !out.includes(word)) out.push(word);
        }
    };
    read(theme?.wordColors);
    read(theme?.light?.wordColors);
    read(theme?.dark?.wordColors);
    return out;
};

/** A cached entry's theme. `stage` keeps it under `payload.theme`; older `theme` rows wrap it too. */
const themeOfPayload = (payload) => {
    if (isDualTheme(payload)) return payload;
    if (isObject(payload) && isDualTheme(payload.theme)) return payload.theme;
    return null;
};

/** The key Lite and the other clients write with: the song, not the lyric file. */
const themeKeyOf = (title, artist) => md5(`${CLOUD_SCHEMA}\n${THEME_KIND}\n\n${title}\n${artist ?? ""}`);

/** Folia joins artists with " / "; the cache keys were written with "、". */
const artistKeyOf = (artist) => String(artist ?? "")
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join("、");

const fetchJson = async (url, init = {}) => {
    const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS),
        headers: { accept: "application/json", ...(init.headers ?? {}) },
    });
    if (!response.ok) return null;
    return response.json().catch(() => null);
};

const getCachedTheme = async (kind, key) => {
    if (!/^[a-f0-9]{32}$/.test(key)) return null;
    const data = await fetchJson(`${CLOUD_BASE}/api/ai-cache/${kind}/${key}`);
    if (!data?.hit) return null;
    return themeOfPayload(data.entry?.payload);
};

const resolveCandidates = async (kind, title) => {
    const data = await fetchJson(`${CLOUD_BASE}/api/ai-cache/resolve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, songTitle: title }),
    });
    const list = Array.isArray(data?.candidates) ? data.candidates : [];
    const out = [];
    for (const raw of list) {
        if (!isObject(raw)) continue;
        const key = String(raw.key ?? "").toLowerCase();
        if (!/^[a-f0-9]{32}$/.test(key)) continue;
        out.push({ key, words: Array.isArray(raw.words) ? raw.words : [] });
    }
    return out;
};

/** The song's own lyric snippet, as the theme ask carries it; used to notice a stale snapshot. */
const requestSnippet = (body) => {
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const user = messages
        .filter((message) => isObject(message) && message.role === "user")
        .map((message) => (typeof message.content === "string" ? message.content : ""))
        .join("\n");
    const index = user.indexOf("Source snippet:");
    if (index < 0) return "";
    return user.slice(index + "Source snippet:".length).trim();
};

/** False when the lyric text in the request is clearly not the song the snapshot shows. */
const contextMatchesRequest = (context, body) => {
    const snippet = flatten(requestSnippet(body)).slice(0, 40);
    if (!snippet) return true;
    const lyrics = flatten(context.lyricText);
    if (!lyrics) return true;
    const title = flatten(context.song?.title);
    return lyrics.includes(snippet) || (title && (snippet.includes(title) || title.includes(snippet)));
};

const lookupCache = new Map();
const lookupKeyOf = (song, lyricText) => `${song?.title ?? ""}|${song?.artist ?? ""}|${lyricText.length}|${md5(String(lyricText).slice(0, 512))}`;

/** The cloud's answer for one song, or null. Same order as Lite: exact key, then stage, then theme. */
const lookupCloud = async (song, lyricText) => {
    const title = String(song?.title ?? "").trim();
    if (!title) return null;
    const cacheKey = lookupKeyOf(song, lyricText);
    const cached = lookupCache.get(cacheKey);
    if (cached && Date.now() - cached.at < LOOKUP_CACHE_TTL_MS) return cached.value;
    const artist = artistKeyOf(song?.artist);
    const exactKey = themeKeyOf(title, artist);
    const exact = await getCachedTheme(THEME_KIND, exactKey);
    const alive = () => {
        // Keep the cache bounded: a long session over many songs still only needs the recent ones.
        if (lookupCache.size > 50) lookupCache.delete(lookupCache.keys().next().value);
    };
    if (exact) {
        if (!lyricText.trim() || matchesLyric(wordsOfTheme(exact), lyricText)) {
            const value = { theme: exact, via: "exact" };
            lookupCache.set(cacheKey, { at: Date.now(), value });
            alive();
            return value;
        }
    }
    let seen = 0;
    for (const kind of [STAGE_KIND, THEME_KIND]) {
        let candidates = [];
        try {
            candidates = await resolveCandidates(kind, title);
        } catch {
            candidates = [];
        }
        for (const candidate of candidates) {
            if (seen >= MAX_MATCHES) break;
            if (!matchesLyric(candidate.words, lyricText)) continue;
            seen += 1;
            const theme = await getCachedTheme(kind, candidate.key);
            if (theme) {
                const value = { theme, via: `${kind}:${candidate.key.slice(0, 8)}` };
                lookupCache.set(cacheKey, { at: Date.now(), value });
                alive();
                return value;
            }
        }
    }
    lookupCache.set(cacheKey, { at: Date.now(), value: null });
    alive();
    return null;
};

/** Push a freshly generated theme back: the same kind and key every other client reads. */
const uploadTheme = async (song, theme) => {
    const title = String(song?.title ?? "").trim();
    if (!title || !isDualTheme(theme)) return false;
    const key = themeKeyOf(title, artistKeyOf(song?.artist));
    const data = await fetchJson(`${CLOUD_BASE}/api/ai-cache/${THEME_KIND}/${key}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payload: theme, songTitle: title }),
    });
    if (data?.ok === true) {
        // The song is in the cloud now; a remembered miss for it would hide that for two minutes.
        for (const cacheKey of [...lookupCache.keys()]) {
            if (cacheKey.startsWith(`${title}|`)) lookupCache.delete(cacheKey);
        }
    }
    return data?.ok === true;
};

/**
 * What the upstream setting means. `problem` is null for a usable address: https everywhere, or
 * plain http for a provider on this machine. A key goes out on this request, so an external
 * endpoint is never allowed to take it over cleartext.
 */
const readUpstream = (base) => {
    const text = String(base ?? "").trim();
    if (!text) return { problem: "empty" };
    let url;
    try {
        url = new URL(text);
    } catch {
        return { problem: "invalid" };
    }
    const loopback = LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
    if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
        return { problem: "insecure" };
    }
    return { url, loopback };
};

const upstreamProblemText = (problem) => {
    if (problem === "insecure") return INSECURE_UPSTREAM_MESSAGE;
    if (problem === "invalid") return INVALID_UPSTREAM_MESSAGE;
    return NO_UPSTREAM_MESSAGE;
};

/** Folia's own normalisation: a base with no path means /v1/chat/completions. */
const chatUrlOf = (base) => {
    const parsed = readUpstream(base);
    if (!parsed.url) return "";
    const url = parsed.url;
    let path = url.pathname.replace(/\/+$/, "");
    path = path.replace(/\/models$/, "");
    if (!path) path = "/v1/chat/completions";
    else if (/\/v\d+$/.test(path)) path += "/chat/completions";
    url.pathname = path;
    url.search = "";
    url.hash = "";
    return url.toString();
};

const modelsUrlOf = (base) => {
    const chat = chatUrlOf(base);
    if (!chat) return "";
    const url = new URL(chat);
    url.pathname = url.pathname.replace(/\/chat\/completions$/, "/models");
    return url.toString();
};

const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            reject(new Error("request body too large"));
            req.destroy();
            return;
        }
        chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
});

const sendJson = (res, status, value) => {
    const body = JSON.stringify(value);
    res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(body),
    });
    res.end(body);
};

const sendApiError = (res, status, message) => sendJson(res, status, { error: { message } });

/** The answer the host parses as the model's: `choices[0].message.content` holds the theme JSON. */
const sendThemeAsCompletion = (res, theme, model) => {
    sendJson(res, 200, {
        id: `chatcmpl-cloud-${Date.now()}`,
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model: typeof model === "string" && model ? model : "cloud-cache",
        choices: [{
            index: 0,
            message: { role: "assistant", content: JSON.stringify(theme) },
            finish_reason: "stop",
        }],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
};

const isThemeRequest = (body) => {
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const system = messages
        .filter((message) => isObject(message) && message.role === "system")
        .map((message) => (typeof message.content === "string" ? message.content : ""))
        .join("\n");
    return THEME_MARKER.test(system);
};

/** The theme JSON a model answer carries, from a plain completion body or an SSE body. */
const contentOfUpstreamAnswer = (contentType, text) => {
    if (String(contentType ?? "").includes("text/event-stream")) {
        let content = "";
        for (const line of String(text).split(/\r\n|\n|\r/)) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
                const parsed = JSON.parse(payload);
                const delta = parsed?.choices?.[0]?.delta;
                if (typeof delta?.content === "string") content += delta.content;
            } catch {
                // A keep-alive or a proxy's junk frame; the real answer is made of the rest.
            }
        }
        return content;
    }
    try {
        const parsed = JSON.parse(text);
        const message = parsed?.choices?.[0]?.message;
        return typeof message?.content === "string" ? message.content : "";
    } catch {
        return "";
    }
};

const parseThemeJson = (text) => {
    let json = String(text ?? "").trim();
    if (!json) return null;
    if (json.startsWith("```")) {
        json = json.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    }
    try {
        const parsed = JSON.parse(json);
        return themeOfPayload(parsed);
    } catch {
        return null;
    }
};

module.exports = async function activate(api) {
    const log = api.log;

    const config = {
        upstreamUrl: "",
        port: DEFAULT_PORT,
        cloudFirst: true,
        // Uploading sends the song title and artist to the shared cache; that stays the user's
        // choice, so a fresh install starts with it off.
        upload: false,
    };

    const state = {
        server: null,
        port: 0,
        token: "",
        error: "",
        configError: "",
        last: null,
        context: null,
    };

    /** This mod's data file, with the layout version the migration below reads. */
    const saveConfig = async () => {
        try {
            await api.storage.set("config", { ...config, configVersion: 2 });
        } catch (error) {
            log.warn("[CloudCache] saving the config failed", error);
        }
    };

    try {
        const stored = await api.storage.get("config");
        if (isObject(stored)) {
            if (typeof stored.upstreamUrl === "string") config.upstreamUrl = stored.upstreamUrl;
            if (Number.isInteger(stored.port) && stored.port >= 1024 && stored.port <= 65535) config.port = stored.port;
            if (typeof stored.cloudFirst === "boolean") config.cloudFirst = stored.cloudFirst;
            // 0.1.0 defaulted uploads on; that was not a choice the user made, so the first start
            // of a version that writes configVersion turns it off until they switch it on.
            config.upload = stored.configVersion >= 2 ? stored.upload === true : false;
        }
    } catch (error) {
        log.warn("[CloudCache] reading the saved config failed; using defaults", error);
    }

    try {
        const savedToken = await api.storage.get("token");
        state.token = typeof savedToken === "string" && /^[a-f0-9]{16,64}$/.test(savedToken)
            ? savedToken
            : crypto.randomBytes(12).toString("hex");
        if (state.token !== savedToken) await api.storage.set("token", state.token);
    } catch (error) {
        state.token = crypto.randomBytes(12).toString("hex");
        log.warn("[CloudCache] token store failed; this run has a temporary token", error);
    }

    /** The upstream this provider forwards a miss to, and why it cannot be used. */
    const selfTarget = (url) => Boolean(url)
        && LOOPBACK_HOSTS.has(url.hostname.toLowerCase())
        && Number(url.port) === config.port;

    /** Why the configured upstream cannot be used, or '' when it is fine (or not set yet). */
    const configErrorOf = () => {
        if (!String(config.upstreamUrl ?? "").trim()) return "";
        const parsed = readUpstream(config.upstreamUrl);
        if (parsed.problem) return upstreamProblemText(parsed.problem);
        if (selfTarget(parsed.url)) return SELF_TARGET_MESSAGE;
        return "";
    };

    const upstreamErrorOf = () => {
        if (!String(config.upstreamUrl ?? "").trim()) return NO_UPSTREAM_MESSAGE;
        return configErrorOf();
    };

    // A stored value may be from an older version (an external http endpoint, for one).
    if (config.upstreamUrl) {
        const parsed = readUpstream(config.upstreamUrl);
        if (parsed.problem) state.configError = upstreamProblemText(parsed.problem);
        else if (selfTarget(parsed.url)) state.configError = SELF_TARGET_MESSAGE;
    }

    /** The song being generated for: the client's fresh push, else the host's playback snapshot. */
    const songContext = async () => {
        const pushed = state.context;
        if (pushed && Date.now() - pushed.at < CONTEXT_MAX_AGE_MS) {
            return { song: pushed.song, lyricText: pushed.lyricText };
        }
        try {
            const snapshot = api.runtime.getPlaybackSnapshot();
            if (!snapshot?.song) return null;
            const lyricText = (snapshot.lines ?? []).map((line) => line?.fullText ?? "").join("\n");
            return { song: { title: snapshot.song.title, artist: snapshot.song.artist }, lyricText };
        } catch (error) {
            return null;
        }
    };

    const proxyRequest = async (req, res, target, rawBody) => {
        // Forward what Folia sent (authorization included) except the hop-by-hop fields and the
        // length, which the new request computes itself.
        const headers = {};
        for (const [name, value] of Object.entries(req.headers ?? {})) {
            if (["host", "content-length", "connection", "accept-encoding", "transfer-encoding"].includes(name)) continue;
            if (value === undefined) continue;
            headers[name] = Array.isArray(value) ? value.join(", ") : value;
        }
        if (rawBody !== undefined) headers["content-type"] = headers["content-type"] ?? "application/json";
        let response;
        try {
            response = await fetch(target, {
                method: req.method,
                headers,
                body: rawBody,
                signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
            });
        } catch (error) {
            log.warn(`[CloudCache] upstream request failed: ${target}`, error);
            sendApiError(res, 502, `cloud-cache: upstream request failed (${error?.message ?? error})`);
            return null;
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        const contentType = response.headers.get("content-type") ?? "application/json";
        res.writeHead(response.status, {
            "content-type": contentType,
            "content-length": buffer.length,
        });
        res.end(buffer);
        return { ok: response.ok, contentType, text: buffer.toString("utf8") };
    };

    const handleRequest = async (req, res) => {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const prefix = `/${state.token}`;
        if (!url.pathname.startsWith(`${prefix}/`)) {
            sendApiError(res, 404, "cloud-cache: not found (check the URL in the mod settings)");
            return;
        }
        const path = url.pathname.slice(prefix.length);

        if (req.method === "GET" && path === "/v1/models") {
            const upstreamError = upstreamErrorOf();
            if (upstreamError) {
                sendApiError(res, 502, upstreamError);
                return;
            }
            const target = modelsUrlOf(config.upstreamUrl);
            await proxyRequest(req, res, target);
            return;
        }

        if (req.method !== "POST" || path !== "/v1/chat/completions") {
            sendApiError(res, 404, "cloud-cache: not found");
            return;
        }

        const raw = await readBody(req);
        let body = null;
        try {
            body = JSON.parse(raw);
        } catch {
            sendApiError(res, 400, "cloud-cache: request body is not JSON");
            return;
        }

        if (isThemeRequest(body)) {
            const context = await songContext();
            const usable = context && contextMatchesRequest(context, body) ? context : null;
            if (context && !usable) {
                log.warn("[CloudCache] the playback snapshot is not the song in this request; skipping the cache");
            }
            if (config.cloudFirst && usable) {
                try {
                    const hit = await lookupCloud(usable.song, usable.lyricText);
                    if (hit) {
                        state.last = { at: Date.now(), via: hit.via, title: usable.song.title };
                        log.info(`[CloudCache] hit ${hit.via} for ${usable.song.title}`);
                        sendThemeAsCompletion(res, hit.theme, body?.model);
                        return;
                    }
                } catch (error) {
                    log.warn("[CloudCache] cloud lookup failed; generating instead", error);
                }
                state.last = { at: Date.now(), via: "miss", title: usable.song?.title ?? "" };
            }
            const upstreamError = upstreamErrorOf();
            if (upstreamError) {
                sendApiError(res, 502, upstreamError);
                return;
            }
            const target = chatUrlOf(config.upstreamUrl);
            const answer = await proxyRequest(req, res, target, raw);
            if (answer?.ok && config.upload && usable) {
                const theme = parseThemeJson(contentOfUpstreamAnswer(answer.contentType, answer.text));
                if (theme) {
                    uploadTheme(usable.song, theme)
                        .then((ok) => { if (ok) log.info(`[CloudCache] uploaded ${usable.song.title}`); })
                        .catch((error) => log.warn("[CloudCache] upload failed", error));
                }
            }
            return;
        }

        const upstreamError = upstreamErrorOf();
        if (upstreamError) {
            sendApiError(res, 502, upstreamError);
            return;
        }
        const target = chatUrlOf(config.upstreamUrl);
        await proxyRequest(req, res, target, raw);
    };

    const listen = (port) => new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            handleRequest(req, res).catch((error) => {
                log.error("[CloudCache] request failed", error);
                if (!res.headersSent) sendApiError(res, 500, "cloud-cache: internal error");
                else res.end();
            });
        });
        server.once("error", (error) => {
            try {
                server.close();
            } catch {
                // Nothing was listening; closing it is only tidy-up.
            }
            reject(error);
        });
        server.listen(port, "127.0.0.1", () => resolve(server));
    });

    const stopServer = () => new Promise((resolve) => {
        const server = state.server;
        state.server = null;
        if (!server) {
            resolve();
            return;
        }
        server.close(() => resolve());
        setTimeout(resolve, 1000).unref?.();
    });

    const startServer = async (port) => {
        try {
            const server = await listen(port);
            state.server = server;
            state.port = port;
            state.error = "";
            log.info(`[CloudCache] listening on http://127.0.0.1:${port}/${state.token}/v1`);
        } catch (error) {
            state.error = error?.code === "EADDRINUSE" ? "port-in-use" : String(error?.message ?? error);
            log.error(`[CloudCache] could not listen on 127.0.0.1:${port}`, error);
        }
    };

    const status = () => ({
        running: Boolean(state.server),
        port: state.port,
        url: state.server ? `http://127.0.0.1:${state.port}/${state.token}/v1` : "",
        upstreamUrl: config.upstreamUrl,
        cloudFirst: config.cloudFirst,
        upload: config.upload,
        error: state.error,
        configError: state.configError || configErrorOf(),
        last: state.last,
    });

    if (api.rpc?.handle) {
        api.rpc.handle("status", () => status());
        api.rpc.handle("config", async (values) => {
            let configError = "";
            let upstreamChanged = false;
            if (isObject(values)) {
                if (typeof values.upstreamUrl === "string") {
                    const next = values.upstreamUrl.trim();
                    if (!next) {
                        config.upstreamUrl = "";
                    } else {
                        const parsed = readUpstream(next);
                        if (parsed.problem) configError = upstreamProblemText(parsed.problem);
                        else if (selfTarget(parsed.url)) configError = SELF_TARGET_MESSAGE;
                        else {
                            upstreamChanged = Boolean(config.upstreamUrl) && config.upstreamUrl !== next;
                            config.upstreamUrl = next;
                        }
                    }
                }
                if (typeof values.cloudFirst === "boolean") config.cloudFirst = values.cloudFirst;
                if (typeof values.upload === "boolean") config.upload = values.upload;
                const port = Number(values.port);
                if (Number.isInteger(port) && port >= 1024 && port <= 65535) {
                    config.port = port;
                }
            }
            state.configError = configError;
            await saveConfig();
            if (state.port !== config.port) {
                const previous = state.port;
                await stopServer();
                await startServer(config.port);
                // A port that is taken leaves the provider dead and Folia's URL pointing nowhere:
                // fall back to the port that was serving, so the configured address keeps working.
                if (!state.server && previous && previous !== config.port) {
                    config.port = previous;
                    await startServer(previous);
                    await saveConfig();
                }
            }
            return { ...status(), upstreamChanged, configError };
        });
        api.rpc.handle("context", (payload) => {
            if (isObject(payload) && typeof payload.title === "string") {
                state.context = {
                    at: Date.now(),
                    song: { title: payload.title, artist: String(payload.artist ?? "") },
                    lyricText: String(payload.lyricText ?? ""),
                };
            }
            return true;
        });
    } else {
        log.warn("[CloudCache] this host has no rpc; settings must be saved by hand");
    }

    await startServer(config.port);
    api.onDispose(() => { void stopServer(); });
};

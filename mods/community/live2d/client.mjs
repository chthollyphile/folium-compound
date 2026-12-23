// src/core.js
var PRESET_ID = "preset:maimai";
var RIGHT_MARGIN = 24;
var TUCK_FRACTION = 0.064;
var KEEP_VISIBLE = 72;
var MAX_IMPORT_BYTES = 256 * 1024 * 1024;
function clamp(value, lower, upper) {
  return Math.min(upper, Math.max(lower, Number.isFinite(value) ? value : lower));
}
function round(value, digits = 3) {
  const power = 10 ** digits;
  return Math.round(value * power) / power;
}
function normalizeAssetPath(input) {
  if (typeof input !== "string") return null;
  let value = input.trim().replace(/\\/g, "/").replace(/\/+/g, "/");
  if (!value || value.startsWith("/") || /^[a-zA-Z]:/.test(value)) return null;
  while (value.startsWith("./")) value = value.slice(2);
  const parts = [];
  for (const part of value.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") return null;
    parts.push(part);
  }
  return parts.length ? parts.join("/") : null;
}
function dirname(value) {
  const index = value.lastIndexOf("/");
  return index < 0 ? "" : value.slice(0, index);
}
function basename(value) {
  const index = value.lastIndexOf("/");
  return index < 0 ? value : value.slice(index + 1);
}
function stripExtension(value) {
  return value.replace(/\.[^.]+$/, "");
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
function gazeVector(pointerX, pointerY, anchorX, anchorY, viewport) {
  const width = Math.max(1, Number(viewport?.width) || 1);
  const height = Math.max(1, Number(viewport?.height) || 1);
  const rangeX = Math.max(width * 0.33, 210);
  const rangeY = Math.max(height * 0.31, 170);
  return {
    x: clamp((pointerX - anchorX) / rangeX, -1, 1),
    y: clamp((anchorY - pointerY) / rangeY, -1, 1)
  };
}
function modelBounds(internalModel) {
  const core = internalModel?.coreModel;
  const count = typeof core?.getDrawableCount === "function" ? core.getDrawableCount() : 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  if (count > 0 && typeof internalModel.getDrawableVertices === "function") {
    for (let index = 0; index < count; index += 1) {
      let vertices;
      try {
        vertices = internalModel.getDrawableVertices(index);
      } catch {
        continue;
      }
      if (!vertices || vertices.length < 2) continue;
      for (let cursor = 0; cursor < vertices.length; cursor += 2) {
        const x = vertices[cursor];
        const y = vertices[cursor + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (Number.isFinite(width) && Number.isFinite(height) && width >= 1 && height >= 1) {
    return { x: minX, y: minY, width, height };
  }
  const fallbackWidth = Number(internalModel?.originalWidth) || Number(internalModel?.width) || 1e3;
  const fallbackHeight = Number(internalModel?.originalHeight) || Number(internalModel?.height) || 1e3;
  return { x: 0, y: 0, width: fallbackWidth, height: fallbackHeight };
}
function defaultPosition(viewport, width, height) {
  const tuck = Math.max(10, Math.round(height * TUCK_FRACTION));
  return {
    x: Math.round(viewport.width - width - RIGHT_MARGIN),
    y: Math.round(viewport.height - height + tuck),
    tuck
  };
}
function positionRange(viewport, width, height) {
  const keepX = Math.min(KEEP_VISIBLE, Math.max(28, width * 0.38));
  const keepY = Math.min(KEEP_VISIBLE, Math.max(28, height * 0.38));
  return {
    minX: -width + keepX,
    maxX: viewport.width - keepX,
    minY: -height + keepY,
    maxY: viewport.height - keepY
  };
}
function clampPosition(position, viewport, width, height) {
  const range = positionRange(viewport, width, height);
  return {
    x: Math.round(clamp(position.x, range.minX, range.maxX)),
    y: Math.round(clamp(position.y, range.minY, range.maxY))
  };
}
function encodePosition(position, viewport, width, height) {
  const range = positionRange(viewport, width, height);
  const spanX = Math.max(1, range.maxX - range.minX);
  const spanY = Math.max(1, range.maxY - range.minY);
  return {
    rx: round(clamp((position.x - range.minX) / spanX, 0, 1), 5),
    ry: round(clamp((position.y - range.minY) / spanY, 0, 1), 5)
  };
}
function restorePosition(saved, viewport, width, height) {
  if (!saved || !Number.isFinite(saved.rx) || !Number.isFinite(saved.ry)) {
    return defaultPosition(viewport, width, height);
  }
  const range = positionRange(viewport, width, height);
  return {
    x: Math.round(range.minX + clamp(saved.rx, 0, 1) * (range.maxX - range.minX)),
    y: Math.round(range.minY + clamp(saved.ry, 0, 1) * (range.maxY - range.minY))
  };
}
function sliderStep(min, max) {
  const span = max - min;
  if (span <= 1.00001) return 0.01;
  if (span <= 5) return 0.05;
  if (span <= 20) return 0.1;
  if (span <= 100) return 1;
  return 5;
}
function sliderDecimals(step) {
  return step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
}
function formatSliderValue(value, step) {
  return Number(value).toFixed(sliderDecimals(step));
}
var GAZE_CONTROLLED_IDS = Object.freeze([
  "ParamEyeBallX",
  "ParamEyeBallY",
  "ParamAngleX",
  "ParamAngleY",
  "ParamAngleZ",
  "ParamBodyAngleX"
]);
var GAZE_CONTROLLED = new Set(GAZE_CONTROLLED_IDS);
var COMMON_IDS = /* @__PURE__ */ new Set([
  "ParamEyeLOpen",
  "ParamEyeROpen",
  "ParamEyeLSmile",
  "ParamEyeRSmile",
  "ParamBrowLY",
  "ParamBrowRY",
  "ParamBrowLX",
  "ParamBrowRX",
  "ParamMouthForm",
  "ParamMouthOpenY",
  "ParamCheek",
  "ParamAngleX",
  "ParamAngleY",
  "ParamAngleZ",
  "ParamBodyAngleX",
  "ParamBodyAngleY",
  "ParamBodyAngleZ",
  "ParamBreath"
]);
var HIDDEN_GROUPS = /不用的|按键|表情物理|^图层/;
var ONLY_DECORATION = /^[-—–_\s　]+$/;
function cleanLabel(value) {
  return typeof value === "string" ? value.replace(/[　]+/g, " ").replace(/\s+/g, " ").trim() : "";
}
function heuristicGroup(id) {
  if (/Eye|Brow/i.test(id)) return "\u773C\u775B";
  if (/Mouth|Cheek/i.test(id)) return "\u5634\u4E0E\u8868\u60C5";
  if (/Angle|Body|Breath|Bust|Shoulder|Arm|Hand/i.test(id)) return "\u8EAB\u4F53";
  if (/Hair/i.test(id)) return "\u5934\u53D1";
  if (/Ear/i.test(id)) return "\u8033\u6735";
  return "\u5176\u4ED6";
}
function buildParameterCatalog({ core, cdi3 = null, expressionTargetIds = [] } = {}) {
  if (!core || typeof core.getParameterCount !== "function") return { parameters: [], groups: [] };
  const targets = new Set(Array.from(expressionTargetIds || []).map(String));
  const ids = Array.isArray(core._parameterIds) ? core._parameterIds : [];
  const display = new Map((cdi3?.Parameters || []).map((item) => [item.Id, item]));
  const groupNames = new Map((cdi3?.ParameterGroups || []).map((item) => [item.Id, cleanLabel(item.Name)]));
  const parameters = [];
  const count = core.getParameterCount();
  for (let index = 0; index < count; index += 1) {
    const id = ids[index];
    if (typeof id !== "string" || GAZE_CONTROLLED.has(id) || targets.has(id)) continue;
    if (id.startsWith("Param_Angle_Rotation_")) continue;
    const min = Number(core.getParameterMinimumValue(index));
    const max = Number(core.getParameterMaximumValue(index));
    const defaultValue = Number(core.getParameterDefaultValue(index));
    if (![min, max, defaultValue].every(Number.isFinite) || max - min < 1e-6) continue;
    const entry = display.get(id);
    const rawName = cleanLabel(entry?.Name);
    if (rawName && (ONLY_DECORATION.test(rawName) || /[\[\]]/.test(rawName))) continue;
    const groupId = entry?.GroupId || "";
    let group = groupNames.get(groupId) || "";
    if (group && HIDDEN_GROUPS.test(group)) continue;
    if (!rawName && /^Param\d+$/.test(id)) continue;
    if (!group) group = heuristicGroup(id);
    if (group === "\u5176\u4ED6" && !rawName) continue;
    const step = sliderStep(min, max);
    parameters.push({
      id,
      label: rawName || id,
      group,
      min,
      max,
      defaultValue: clamp(defaultValue, min, max),
      step,
      decimals: sliderDecimals(step),
      common: COMMON_IDS.has(id)
    });
  }
  const preferred = ["\u773C\u775B", "\u5634\u4E0E\u8868\u60C5", "\u8EAB\u4F53", "\u8033\u6735", "\u5934\u53D1", "\u5176\u4ED6"];
  const availableGroups = [...new Set(parameters.map((item) => item.group))];
  const ordered = [
    ...preferred.filter((name) => availableGroups.includes(name)),
    ...availableGroups.filter((name) => !preferred.includes(name)).sort((a, b) => a.localeCompare(b, "zh-CN"))
  ];
  return { parameters, groups: ordered };
}
function sanitizeOverrides(raw, catalog) {
  const output = {};
  if (!raw || typeof raw !== "object" || !catalog) return output;
  const allowed = new Map(catalog.parameters.map((item) => [item.id, item]));
  for (const [id, rawValue] of Object.entries(raw)) {
    const item = allowed.get(id);
    const value = Number(rawValue);
    if (!item || !Number.isFinite(value)) continue;
    if (value < item.min - 1e-6 || value > item.max + 1e-6) continue;
    output[id] = round(value, 3);
  }
  return output;
}

// src/library.js
var DB_NAME = "lite2d-kanban";
var DB_VERSION = 1;
var MODELS = "models";
var FILES = "files";
var memoryModels = /* @__PURE__ */ new Map();
var memoryFiles = /* @__PURE__ */ new Map();
var databasePromise = null;
var durable = true;
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}
function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
  });
}
function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve) => {
    let indexed;
    try {
      indexed = globalThis.indexedDB;
    } catch {
      indexed = null;
    }
    if (!indexed) {
      durable = false;
      resolve(null);
      return;
    }
    let request;
    try {
      request = indexed.open(DB_NAME, DB_VERSION);
    } catch {
      durable = false;
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODELS)) db.createObjectStore(MODELS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(FILES)) {
        const files = db.createObjectStore(FILES, { keyPath: ["modelId", "path"] });
        files.createIndex("byModel", "modelId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      durable = false;
      resolve(null);
    };
    request.onblocked = () => {
      durable = false;
      resolve(null);
    };
  });
  return databasePromise;
}
function isDurableLibrary() {
  return durable;
}
async function listImportedModels() {
  const db = await openDatabase();
  if (!db) return [...memoryModels.values()].sort((a, b) => b.createdAt - a.createdAt);
  try {
    const tx = db.transaction(MODELS, "readonly");
    const rows = await requestResult(tx.objectStore(MODELS).getAll());
    return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    durable = false;
    return [...memoryModels.values()];
  }
}
async function saveImportedModel(meta, files) {
  const record = {
    id: meta.id,
    name: meta.name,
    entryPath: meta.entryPath,
    totalBytes: meta.totalBytes || 0,
    fileCount: files.length,
    expressionCount: meta.expressionCount || 0,
    createdAt: meta.createdAt || Date.now(),
    warnings: Array.isArray(meta.warnings) ? meta.warnings.slice(0, 8) : []
  };
  const db = await openDatabase();
  if (!db) {
    memoryModels.set(record.id, record);
    memoryFiles.set(record.id, files.map((item) => ({ path: item.path, size: item.size || 0, file: item.file })));
    return record;
  }
  const tx = db.transaction([MODELS, FILES], "readwrite");
  const done = transactionDone(tx);
  const models = tx.objectStore(MODELS);
  const store = tx.objectStore(FILES);
  const previous = await requestResult(store.index("byModel").getAllKeys(IDBKeyRange.only(record.id)));
  for (const key of previous) store.delete(key);
  models.put(record);
  for (const item of files) {
    const data = item.file instanceof Blob ? item.file : new Blob([item.file]);
    store.put({ modelId: record.id, path: item.path, size: item.size || data.size || 0, data });
  }
  await done;
  return record;
}
async function loadImportedModelFiles(id) {
  const db = await openDatabase();
  if (!db) {
    const files = memoryFiles.get(id);
    if (!files) throw new Error("\u627E\u4E0D\u5230\u8FD9\u4E2A\u672C\u5730\u6A21\u578B\u8D44\u6E90\u3002");
    return files.map((item) => ({ ...item }));
  }
  try {
    const tx = db.transaction(FILES, "readonly");
    const rows = await requestResult(tx.objectStore(FILES).index("byModel").getAll(IDBKeyRange.only(id)));
    if (!rows.length) throw new Error("\u627E\u4E0D\u5230\u8FD9\u4E2A\u672C\u5730\u6A21\u578B\u8D44\u6E90\u3002");
    return rows.map((row) => ({ path: row.path, size: row.size || 0, file: row.data }));
  } catch (error) {
    if (memoryFiles.has(id)) return memoryFiles.get(id).map((item) => ({ ...item }));
    throw error;
  }
}
async function deleteImportedModel(id) {
  memoryModels.delete(id);
  memoryFiles.delete(id);
  const db = await openDatabase();
  if (!db) return;
  const tx = db.transaction([MODELS, FILES], "readwrite");
  const done = transactionDone(tx);
  const store = tx.objectStore(FILES);
  const keys = await requestResult(store.index("byModel").getAllKeys(IDBKeyRange.only(id)));
  for (const key of keys) store.delete(key);
  tx.objectStore(MODELS).delete(id);
  await done;
}

// src/model-source.js
async function readBlobText(source) {
  if (typeof source === "string") return source;
  if (source && typeof source.text === "function") return source.text();
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    return new TextDecoder("utf-8").decode(source);
  }
  throw new TypeError("\u65E0\u6CD5\u8BFB\u53D6\u6587\u672C\u8D44\u6E90");
}
function parseJsonText(text) {
  return JSON.parse(String(text).replace(/^\uFEFF/, ""));
}
async function readBlobJson(source) {
  return parseJsonText(await readBlobText(source));
}
function blobSize(file) {
  return Number(file?.size) || 0;
}
function stageFolderFiles(files) {
  const list = Array.from(files || []);
  const entries = [];
  for (const file of list) {
    const raw = String(file.webkitRelativePath || file.relativePath || file.name || "").replace(/\\/g, "/");
    if (!raw) continue;
    entries.push({ path: raw.replace(/^\/+/, ""), file });
  }
  const withDirectory = entries.filter((entry) => entry.path.includes("/"));
  let rootDirectory = "";
  if (withDirectory.length > 0) {
    const first = withDirectory[0].path.split("/")[0];
    if (entries.every((entry) => entry.path.startsWith(`${first}/`))) rootDirectory = first;
  }
  return {
    rootDirectory,
    entries: entries.map((entry) => ({
      path: rootDirectory ? entry.path.slice(rootDirectory.length + 1) : entry.path,
      file: entry.file,
      size: blobSize(entry.file)
    }))
  };
}
function normalizeModelManifest(raw, rootDir, stagedEntries) {
  const errors = [];
  const warnings = [];
  if (!raw || typeof raw !== "object" || !raw.FileReferences || typeof raw.FileReferences !== "object") {
    return { ok: false, errors: ["\u4E0D\u662F\u6709\u6548\u7684 Live2D model3 \u6E05\u5355\uFF1A\u7F3A\u5C11 FileReferences\u3002"], warnings };
  }
  const root = normalizeAssetPath(rootDir || "") || "";
  const available = /* @__PURE__ */ new Map();
  for (const entry of stagedEntries) {
    const normalized = normalizeAssetPath(entry.path);
    if (!normalized) continue;
    let local;
    if (!root) local = normalized;
    else if (normalized.startsWith(`${root}/`)) local = normalized.slice(root.length + 1);
    else continue;
    available.set(local.toLowerCase(), { path: local, file: entry.file, size: entry.size ?? blobSize(entry.file) });
  }
  const used = /* @__PURE__ */ new Map();
  const keep = (ref, required, what) => {
    const normalized = normalizeAssetPath(ref);
    if (!normalized) {
      if (required) errors.push(`${what} \u8DEF\u5F84\u65E0\u6548\uFF1A${String(ref)}`);
      else warnings.push(`${what} \u8DEF\u5F84\u65E0\u6548\uFF0C\u5DF2\u8DF3\u8FC7`);
      return null;
    }
    const hit = available.get(normalized.toLowerCase());
    if (!hit) {
      if (required) errors.push(`\u7F3A\u5C11${what}\uFF1A${normalized}`);
      else warnings.push(`\u627E\u4E0D\u5230${what}\uFF0C\u5DF2\u8DF3\u8FC7\uFF1A${normalized}`);
      return null;
    }
    used.set(hit.path, hit);
    return normalized;
  };
  const refs = raw.FileReferences;
  const moc = keep(refs.Moc, true, "\u6A21\u578B\u6587\u4EF6\uFF08Moc\uFF09");
  const textures = [];
  if (!Array.isArray(refs.Textures) || refs.Textures.length === 0) {
    errors.push("\u6E05\u5355\u6CA1\u6709\u5217\u51FA\u8D34\u56FE\uFF08Textures\uFF09\u3002");
  } else {
    for (const texture of refs.Textures) {
      const kept = keep(texture, true, "\u8D34\u56FE");
      if (kept) textures.push(kept);
    }
  }
  if (errors.length > 0) return { ok: false, errors, warnings };
  if (raw.Version !== void 0 && Number(raw.Version) !== 3) {
    return { ok: false, errors: [`\u53EA\u652F\u6301 Live2D Cubism 3\u20135 \u7684 model3.json\uFF08\u6B64\u6587\u4EF6 Version=${String(raw.Version)}\uFF09\u3002`], warnings };
  }
  const manifest = { ...raw, FileReferences: { ...refs, Moc: moc, Textures: textures } };
  delete manifest.url;
  if (refs.Physics !== void 0) {
    const value = keep(refs.Physics, false, "\u7269\u7406\u6587\u4EF6\uFF08Physics\uFF09");
    if (value) manifest.FileReferences.Physics = value;
    else delete manifest.FileReferences.Physics;
  }
  if (refs.Pose !== void 0) {
    const value = keep(refs.Pose, false, "\u59FF\u52BF\u6587\u4EF6\uFF08Pose\uFF09");
    if (value) manifest.FileReferences.Pose = value;
    else delete manifest.FileReferences.Pose;
  }
  if (refs.DisplayInfo !== void 0) {
    const value = keep(refs.DisplayInfo, false, "\u663E\u793A\u4FE1\u606F\uFF08DisplayInfo\uFF09");
    if (value) manifest.FileReferences.DisplayInfo = value;
    else delete manifest.FileReferences.DisplayInfo;
  }
  if (refs.UserData !== void 0) {
    const value = keep(refs.UserData, false, "UserData");
    if (value) manifest.FileReferences.UserData = value;
    else delete manifest.FileReferences.UserData;
  }
  if (Array.isArray(refs.Expressions)) {
    const expressions = [];
    for (const [index, expression] of refs.Expressions.entries()) {
      if (!expression || typeof expression !== "object") continue;
      const file = keep(expression.File, false, `\u8868\u60C5 ${expression.Name || index + 1}`);
      if (!file) continue;
      const name = typeof expression.Name === "string" && expression.Name.trim() ? expression.Name.trim() : stripExtension(basename(file));
      expressions.push({ ...expression, Name: name, File: file });
    }
    manifest.FileReferences.Expressions = expressions;
  } else {
    delete manifest.FileReferences.Expressions;
  }
  if (refs.Motions && typeof refs.Motions === "object") {
    const groups = {};
    for (const [group, motions] of Object.entries(refs.Motions)) {
      if (!Array.isArray(motions)) continue;
      const kept = [];
      for (const [index, motion] of motions.entries()) {
        if (!motion || typeof motion !== "object") continue;
        const file = keep(motion.File, false, `${group} \u52A8\u4F5C ${index + 1}`);
        if (!file) continue;
        const clean = { ...motion, File: file };
        delete clean.Sound;
        kept.push(clean);
      }
      if (kept.length) groups[group] = kept;
    }
    if (Object.keys(groups).length) manifest.FileReferences.Motions = groups;
    else delete manifest.FileReferences.Motions;
  } else {
    delete manifest.FileReferences.Motions;
  }
  const allowedRefs = ["Moc", "Textures", "Physics", "Pose", "DisplayInfo", "UserData", "Expressions", "Motions"];
  for (const key of Object.keys(manifest.FileReferences)) {
    if (!allowedRefs.includes(key)) delete manifest.FileReferences[key];
  }
  return { ok: true, manifest, files: [...used.values()], errors, warnings };
}
async function analyzeModelEntry(entry, stagedEntries, selectedRootName) {
  try {
    const raw = await readBlobJson(entry.file);
    const rootDir = dirname(entry.path);
    const normalized = normalizeModelManifest(raw, rootDir, stagedEntries);
    const localEntryPath = rootDir ? entry.path.slice(rootDir.length + 1) : entry.path;
    return {
      ...normalized,
      files: normalized.ok ? [...normalized.files, { path: localEntryPath, file: entry.file, size: entry.size ?? blobSize(entry.file) }] : [],
      entryPath: localEntryPath,
      sourceEntryPath: entry.path,
      rootDir,
      name: rootDir ? basename(rootDir) : selectedRootName || stripExtension(basename(entry.path)),
      sourceRootName: selectedRootName || ""
    };
  } catch (error) {
    return { ok: false, errors: [`\u65E0\u6CD5\u8BFB\u53D6 ${entry.path}\uFF1A${error?.message || error}`], warnings: [], entryPath: entry.path };
  }
}
async function pickModelFromFolder(files) {
  const { rootDirectory, entries } = stageFolderFiles(files);
  const manifests = entries.filter((entry) => /\.model3\.json$/i.test(entry.path));
  if (manifests.length === 0) {
    const hasOld = entries.some((entry) => /\.model\.json$/i.test(entry.path));
    return {
      ok: false,
      errors: [hasOld ? "\u68C0\u6D4B\u5230\u65E7\u7248 .model.json\u3002\u8BF7\u9009\u62E9 Cubism 3\u20135 \u7684 .model3.json \u6A21\u578B\u6587\u4EF6\u5939\u3002" : "\u6240\u9009\u6587\u4EF6\u5939\u91CC\u6CA1\u6709 .model3.json\u3002\u8BF7\u9009\u62E9\u5305\u542B\u6A21\u578B\u6E05\u5355\u3001moc3\u3001\u8D34\u56FE\u548C\u8D44\u6E90\u7684\u6574\u4E2A\u6587\u4EF6\u5939\u3002"],
      warnings: [],
      candidates: []
    };
  }
  const candidates = [];
  for (const entry of manifests) candidates.push(await analyzeModelEntry(entry, entries, rootDirectory));
  const usable = candidates.filter((item) => item.ok);
  if (usable.length === 0) {
    return {
      ok: false,
      errors: candidates.flatMap((item) => item.errors.map((message) => `${basename(item.entryPath)}\uFF1A${message}`)),
      warnings: [],
      candidates: candidates.map(({ files: _files, manifest: _manifest, ...rest }) => rest)
    };
  }
  const score = (item) => {
    const stem = stripExtension(basename(item.entryPath));
    let value = 0;
    if (rootDirectory && stem === rootDirectory) value += 100;
    if (rootDirectory && stem.toLowerCase() === rootDirectory.toLowerCase()) value += 10;
    if (item.name && stem === item.name) value += 40;
    value -= item.warnings.length;
    return value;
  };
  usable.sort((a, b) => score(b) - score(a) || a.entryPath.localeCompare(b.entryPath));
  const chosen = usable[0];
  const totalBytes = chosen.files.reduce((sum, item) => sum + (item.size || 0), 0);
  return { ...chosen, candidates: candidates.map(({ files: _files, manifest: _manifest, ...rest }) => rest), totalBytes };
}
async function readExpressionTargets(files) {
  const ids = /* @__PURE__ */ new Set();
  for (const entry of files) {
    if (!/\.exp3\.json$/i.test(entry.path)) continue;
    try {
      const json = await readBlobJson(entry.file);
      if (Array.isArray(json?.Parameters)) {
        for (const parameter of json.Parameters) {
          if (typeof parameter?.Id === "string") ids.add(parameter.Id);
        }
      }
    } catch {
    }
  }
  return ids;
}
function fingerprintModel(name, manifestText, totalBytes) {
  const text = `${name}\0${manifestText}\0${totalBytes}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `user:${(hash >>> 0).toString(36)}`;
}
async function prepareImportedModel(files) {
  const picked = await pickModelFromFolder(files);
  if (!picked.ok) return picked;
  const staged = new Map(picked.files.map((item) => [item.path, item]));
  const rawFiles = [...staged.values()].map((item) => ({ path: item.path, file: item.file, size: item.size }));
  const rebuilt = normalizeModelManifest(picked.manifest, "", rawFiles);
  if (!rebuilt.ok) return rebuilt;
  const manifestText = JSON.stringify(rebuilt.manifest);
  const expressionTargetIds = [...await readExpressionTargets(rawFiles)];
  const totalBytes = rawFiles.reduce((sum, item) => sum + (item.size || 0), 0);
  return {
    ok: true,
    errors: [],
    warnings: [.../* @__PURE__ */ new Set([...picked.warnings, ...rebuilt.warnings])],
    entryPath: picked.entryPath,
    manifest: rebuilt.manifest,
    rawManifest: picked.manifest,
    files: rawFiles,
    name: picked.name,
    totalBytes,
    expressionTargetIds,
    fingerprint: fingerprintModel(picked.name, manifestText, totalBytes)
  };
}
function describeImport(result) {
  if (!result?.ok) return result?.errors?.[0] || "\u5BFC\u5165\u5931\u8D25";
  const expressions = result.manifest?.FileReferences?.Expressions?.length || 0;
  const warnings = result.warnings?.length ? `\uFF0C${result.warnings.length} \u6761\u8D44\u6E90\u63D0\u793A` : "";
  return `${result.name} \xB7 ${formatBytes(result.totalBytes)} \xB7 ${expressions} \u4E2A\u8868\u60C5${warnings}`;
}

// src/preset-source.js
var cached = null;
function decodeBase64(base64) {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
async function loadBundledPreset() {
  if (!cached) {
    cached = (async () => {
      const module = await import("./preset-maimai.mjs");
      const preset = module.PRESET_MAIMAI;
      if (!preset?.files) throw new Error("\u5185\u7F6E\u7684\u9EA6\u9EA6\u6A21\u578B\u5305\u635F\u574F\uFF0C\u8BF7\u91CD\u65B0\u5B89\u88C5\u6A21\u7EC4\u3002");
      const files = [];
      for (const [path, base64] of Object.entries(preset.files)) {
        const bytes = decodeBase64(base64);
        const file = new File([bytes], basename(path), { type: path.endsWith(".png") ? "image/png" : path.endsWith(".json") ? "application/json" : "application/octet-stream" });
        Object.defineProperty(file, "webkitRelativePath", { value: `${preset.name}/${path}`, configurable: true });
        files.push(file);
      }
      const result = await prepareImportedModel(files);
      if (!result.ok) throw new Error(result.errors?.join("\uFF1B") || "\u5185\u7F6E\u6A21\u578B\u6821\u9A8C\u5931\u8D25");
      result.id = PRESET_ID;
      result.name = preset.name || "\u9EA6\u9EA6";
      result.preset = true;
      result.gazeAnchor = preset.gazeAnchor || { x: 0.5, y: 0.4 };
      return result;
    })().catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}

// src/renderer.js
var runtimePromise = null;
async function getRuntime() {
  if (!runtimePromise) {
    runtimePromise = import("./runtime.mjs").then((runtime) => {
      runtime.Live2DModel.registerTicker(runtime.PIXI.Ticker);
      runtime.live2dConfig.logLevel = runtime.live2dConfig.LOG_LEVEL_ERROR || 2;
      try {
        runtime.PIXI.utils.skipHello();
      } catch {
      }
      return runtime;
    }).catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}
function mimeFor(path) {
  if (/\.png$/i.test(path)) return "image/png";
  if (/\.jpe?g$/i.test(path)) return "image/jpeg";
  if (/\.webp$/i.test(path)) return "image/webp";
  if (/\.json$/i.test(path)) return "application/json";
  return "application/octet-stream";
}
var PetRenderer = class _PetRenderer {
  constructor(runtime, canvas) {
    this.runtime = runtime;
    this.canvas = canvas;
    this.app = new runtime.PIXI.Application({
      view: canvas,
      width: 32,
      height: 32,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, Math.max(1, Number(globalThis.devicePixelRatio) || 1)),
      autoStart: true,
      powerPreference: "high-performance"
    });
    this.model = null;
    this.bounds = null;
    this.descriptor = null;
    this.overrides = /* @__PURE__ */ new Map();
    this.urls = /* @__PURE__ */ new Map();
    this.token = 0;
    this.disposed = false;
    this._beforeModelUpdate = () => this.applyOverrides();
  }
  static async create(canvas) {
    return new _PetRenderer(await getRuntime(), canvas);
  }
  _revokeUrls() {
    for (const url of this.urls.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
      }
    }
    this.urls.clear();
  }
  _destroyModel() {
    const old = this.model;
    this.model = null;
    this.bounds = null;
    this.descriptor = null;
    this.overrides.clear();
    if (old) {
      try {
        old.internalModel?.off?.("beforeModelUpdate", this._beforeModelUpdate);
      } catch {
      }
      try {
        this.app?.stage.removeChild(old);
      } catch {
      }
      try {
        old.destroy({ children: true, texture: true, baseTexture: true });
      } catch {
      }
    }
    this._revokeUrls();
  }
  _materialize(files) {
    const urls = /* @__PURE__ */ new Map();
    for (const item of files) {
      const key = normalizeAssetPath(item.path)?.toLowerCase();
      if (!key) continue;
      const blob = item.file instanceof Blob ? item.file : new Blob([item.file], { type: mimeFor(key) });
      urls.set(key, URL.createObjectURL(blob));
    }
    this.urls = urls;
  }
  async load(bundle, { expressionTargetIds = [] } = {}) {
    if (this.disposed) throw new Error("\u6E32\u67D3\u5668\u5DF2\u7ECF\u5173\u95ED\u3002");
    const token = ++this.token;
    this._destroyModel();
    this._materialize(bundle.files);
    let model;
    try {
      const R = this.runtime;
      const json = { ...bundle.manifest, url: `lite2d-model://${encodeURIComponent(bundle.name || "model")}/model.model3.json` };
      const settings = new R.Cubism4ModelSettings(json);
      settings.resolveURL = (reference) => {
        const key = normalizeAssetPath(reference)?.toLowerCase();
        const url = key ? this.urls.get(key) : null;
        if (!url) throw new Error(`\u6A21\u578B\u7F3A\u5C11\u8D44\u6E90\uFF1A${String(reference)}`);
        return url;
      };
      model = await R.Live2DModel.from(settings, {
        autoUpdate: true,
        autoInteract: false,
        motionPreload: "IDLE"
      });
      if (token !== this.token || this.disposed) {
        try {
          model.destroy({ children: true, texture: true, baseTexture: true });
        } catch {
        }
        return null;
      }
      this.model = model;
      this.bounds = modelBounds(model.internalModel);
      this.app.stage.addChild(model);
      const internal = model.internalModel;
      const core = internal.coreModel;
      internal.on("beforeModelUpdate", this._beforeModelUpdate);
      let cdi3 = null;
      const displayPath = normalizeAssetPath(bundle.manifest?.FileReferences?.DisplayInfo || "");
      if (displayPath) {
        const entry = bundle.files.find((item) => normalizeAssetPath(item.path)?.toLowerCase() === displayPath.toLowerCase());
        if (entry) {
          try {
            cdi3 = await readBlobJson(entry.file);
          } catch {
            cdi3 = null;
          }
        }
      }
      if (token !== this.token) {
        this._destroyModel();
        return null;
      }
      const expressions = (internal.settings?.expressions || []).map((item) => ({ name: item.Name, file: item.File }));
      const catalog = buildParameterCatalog({ core, cdi3, expressionTargetIds });
      const motionGroups = Object.keys(internal.settings?.motions || {});
      const textures = model.textures?.length || bundle.manifest.FileReferences.Textures?.length || 0;
      const descriptor = {
        name: bundle.name || "Live2D",
        preset: Boolean(bundle.preset),
        entryPath: bundle.entryPath || "",
        bounds: { ...this.bounds },
        parametersCount: core.getParameterCount(),
        expressions,
        catalog,
        motionGroups,
        textures,
        files: bundle.files.length,
        bytes: bundle.files.reduce((sum, item) => sum + (Number(item.size) || Number(item.file?.size) || 0), 0),
        warnings: bundle.warnings || []
      };
      this.descriptor = descriptor;
      return descriptor;
    } catch (error) {
      if (model) {
        try {
          this.app.stage.removeChild(model);
          model.destroy({ children: true, texture: true, baseTexture: true });
        } catch {
        }
      }
      if (token === this.token) this._revokeUrls();
      throw error;
    }
  }
  resize(width, height) {
    if (this.disposed || !this.app) return;
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    this.app.renderer.resize(w, h);
    if (this.model && this.bounds) {
      const scale = w / this.bounds.width;
      this.model.scale.set(scale);
      this.model.position.set(-this.bounds.x * scale, -this.bounds.y * scale);
    }
  }
  restoreOverrides(overrides, catalog) {
    this.overrides.clear();
    if (!catalog) return;
    const allowed = new Map(catalog.parameters.map((item) => [item.id, item]));
    for (const [id, value] of Object.entries(overrides || {})) {
      const info = allowed.get(id);
      const number = Number(value);
      if (!info || !Number.isFinite(number)) continue;
      this.overrides.set(id, round(Math.min(info.max, Math.max(info.min, number)), 3));
    }
  }
  applyOverrides() {
    if (!this.model || this.overrides.size === 0) return;
    const core = this.model.internalModel.coreModel;
    for (const [id, value] of this.overrides) {
      core.setParameterValueById(id, value, 1);
    }
  }
  setOverride(id, value) {
    if (value === null || value === void 0) this.overrides.delete(id);
    else this.overrides.set(id, Number(value));
    if (this.model && value !== null && value !== void 0) {
      try {
        this.model.internalModel.coreModel.setParameterValueById(id, Number(value), 1);
      } catch {
      }
    }
  }
  async setExpression(name) {
    if (!this.model) return false;
    const manager = this.model.internalModel.motionManager.expressionManager;
    if (!manager) return false;
    if (name === null || name === void 0 || name === "") {
      manager.resetExpression();
      return true;
    }
    return Boolean(await this.model.expression(name));
  }
  setGaze(x, y) {
    this.model?.internalModel?.focusController?.focus(x, y);
  }
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.token += 1;
    this._destroyModel();
    try {
      this.app?.destroy(false, { children: true, texture: true, baseTexture: true });
    } catch {
    }
    this.app = null;
  }
};

// src/companion.js
var STORAGE_KEY = "lite2d.workspace.v1";
var DEFAULTS = Object.freeze({ modelId: PRESET_ID, sizePct: 100, opacityPct: 100, followMouse: true });
function safeNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}
function normalizeWorkspace(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const workspace = { position: null, models: {} };
  if (source.position && Number.isFinite(Number(source.position.rx)) && Number.isFinite(Number(source.position.ry))) {
    workspace.position = { rx: clamp(Number(source.position.rx), 0, 1), ry: clamp(Number(source.position.ry), 0, 1) };
  }
  if (source.models && typeof source.models === "object") {
    for (const [id, state] of Object.entries(source.models)) {
      if (!state || typeof state !== "object") continue;
      const params = state.params && typeof state.params === "object" ? { ...state.params } : {};
      workspace.models[id] = {
        expression: typeof state.expression === "string" ? state.expression : null,
        params
      };
    }
  }
  return workspace;
}
function errorText(error) {
  return String(error?.message || error || "\u672A\u77E5\u9519\u8BEF");
}
var Companion = class {
  constructor(folium, section) {
    this.folium = folium;
    this.section = section;
    this.listeners = /* @__PURE__ */ new Set();
    this.workspace = { position: null, models: {} };
    this.library = [];
    this.config = { ...DEFAULTS };
    this.renderer = null;
    this.canvas = null;
    this.descriptor = null;
    this.state = "idle";
    this.error = null;
    this.importing = false;
    this.loadGeneration = 0;
    this.saveTimer = null;
    this.saveChain = Promise.resolve();
    this.disposed = false;
    this._settingsOff = null;
  }
  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(reason, detail = null) {
    for (const listener of [...this.listeners]) {
      try {
        listener(reason, detail);
      } catch (error) {
        this.folium.log.warn("[lite2d] \u754C\u9762\u5237\u65B0\u5931\u8D25\u3002", error);
      }
    }
  }
  readConfig(values = this.section.settings.get()) {
    return {
      modelId: typeof values.modelId === "string" && values.modelId ? values.modelId : PRESET_ID,
      sizePct: safeNumber(values.sizePct, DEFAULTS.sizePct, 50, 160),
      opacityPct: safeNumber(values.opacityPct, DEFAULTS.opacityPct, 35, 100),
      followMouse: values.followMouse !== false
    };
  }
  async init() {
    let saved;
    try {
      saved = await this.folium.storage.get(STORAGE_KEY);
    } catch (error) {
      this.folium.log.warn("[lite2d] \u65E0\u6CD5\u8BFB\u53D6\u672C\u5730\u5DE5\u4F5C\u533A\uFF0C\u5C06\u4F7F\u7528\u9ED8\u8BA4\u4F4D\u7F6E\u3002", error);
    }
    this.workspace = normalizeWorkspace(saved);
    let imported = [];
    try {
      imported = await listImportedModels();
    } catch (error) {
      this.folium.log.warn("[lite2d] \u65E0\u6CD5\u5217\u51FA\u672C\u5730\u5BFC\u5165\u7684\u6A21\u578B\u3002", error);
    }
    this.library = [
      {
        id: PRESET_ID,
        name: "\u9EA6\u9EA6",
        preset: true,
        expressionCount: 10,
        fileCount: 16,
        totalBytes: 762043,
        note: "\u5185\u7F6E\u9884\u8BBE"
      },
      ...imported.map((row) => ({ ...row, preset: false }))
    ];
    this.config = this.readConfig();
    if (!this.library.some((item) => item.id === this.config.modelId)) {
      this.config.modelId = PRESET_ID;
      this.section.settings.set({ modelId: PRESET_ID });
    }
    this._settingsOff = this.section.settings.onChange(() => {
      if (this.disposed) return;
      const previous = this.config;
      const next = this.readConfig();
      this.config = next;
      this.emit("config", { previous, current: next });
      if (previous.modelId !== next.modelId) void this.reloadActiveModel();
    });
  }
  getConfig() {
    return { ...this.config };
  }
  setSettings(patch) {
    this.section.settings.set(patch);
  }
  getLibrary() {
    return this.library.map((item) => ({ ...item }));
  }
  getActiveModelState() {
    const id = this.config.modelId;
    if (!this.workspace.models[id]) this.workspace.models[id] = { expression: null, params: {} };
    return this.workspace.models[id];
  }
  getSavedOverrides() {
    return { ...this.getActiveModelState().params };
  }
  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSave();
    }, 140);
  }
  flushSave() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const snapshot = JSON.stringify(this.workspace);
    this.saveChain = this.saveChain.then(async () => {
      if (this.disposed) return;
      try {
        await this.folium.storage.set(STORAGE_KEY, JSON.parse(snapshot));
      } catch (error) {
        this.folium.log.warn("[lite2d] \u4FDD\u5B58\u8BBE\u7F6E\u5931\u8D25\u3002", error);
      }
    });
    return this.saveChain;
  }
  async attachRenderer(canvas) {
    this.canvas = canvas;
    try {
      const created = await PetRenderer.create(canvas);
      if (this.disposed || this.canvas !== canvas) {
        created.destroy();
        return;
      }
      this.renderer = created;
      await this.reloadActiveModel();
    } catch (error) {
      if (this.disposed || this.canvas !== canvas) return;
      this.state = "error";
      this.error = `\u65E0\u6CD5\u521D\u59CB\u5316 WebGL \u6E32\u67D3\u5668\uFF1A${errorText(error)}`;
      this.folium.log.error(`[lite2d] ${this.error}`);
      this.emit("state");
    }
  }
  detachRenderer(canvas) {
    if (this.canvas !== canvas) return;
    this.loadGeneration += 1;
    this.canvas = null;
    if (this.renderer) {
      this.renderer.destroy();
      this.renderer = null;
    }
    this.descriptor = null;
    this.state = "idle";
    this.error = null;
  }
  async loadBundleFor(id) {
    if (id === PRESET_ID) return loadBundledPreset();
    const rows = await loadImportedModelFiles(id);
    for (const row of rows) {
      try {
        Object.defineProperty(row.file, "relativePath", { value: row.path, configurable: true });
      } catch {
        row.file = new File([row.file], row.path.split("/").pop() || "asset", { type: row.file.type || "" });
        Object.defineProperty(row.file, "relativePath", { value: row.path, configurable: true });
      }
    }
    const prepared = await prepareImportedModel(rows.map((row) => row.file));
    if (!prepared.ok) throw new Error(prepared.errors?.join("\uFF1B") || "\u8FD9\u4E2A\u6A21\u578B\u8D44\u6E90\u5DF2\u635F\u574F");
    prepared.id = id;
    const meta = this.library.find((item) => item.id === id);
    prepared.name = meta?.name || prepared.name;
    return prepared;
  }
  async reloadActiveModel() {
    if (this.disposed) return;
    const generation = ++this.loadGeneration;
    this.descriptor = null;
    this.error = null;
    if (!this.renderer) {
      this.state = "idle";
      this.emit("state");
      return;
    }
    this.state = "loading";
    this.emit("state");
    const id = this.config.modelId;
    try {
      const bundle = await this.loadBundleFor(id);
      if (generation !== this.loadGeneration || this.disposed || !this.renderer) return;
      const descriptor = await this.renderer.load(bundle, { expressionTargetIds: bundle.expressionTargetIds || [] });
      if (!descriptor || generation !== this.loadGeneration || this.disposed) return;
      descriptor.id = id;
      descriptor.gazeAnchor = bundle.gazeAnchor || { x: 0.5, y: 0.39 };
      const state = this.getActiveModelState();
      const cleanOverrides = sanitizeOverrides(state.params, descriptor.catalog);
      state.params = cleanOverrides;
      this.renderer.restoreOverrides(cleanOverrides, descriptor.catalog);
      let expression = state.expression;
      if (expression && descriptor.expressions.some((item) => item.name === expression)) {
        const applied = await this.renderer.setExpression(expression);
        if (!applied) expression = null;
      } else {
        expression = null;
      }
      state.expression = expression;
      if (generation !== this.loadGeneration) return;
      this.descriptor = descriptor;
      this.state = "ready";
      this.error = null;
      this.emit("state");
    } catch (error) {
      if (generation !== this.loadGeneration || this.disposed) return;
      this.state = "error";
      this.error = errorText(error);
      this.descriptor = null;
      this.folium.log.error(`[lite2d] \u65E0\u6CD5\u8F7D\u5165\u6A21\u578B ${id}\uFF1A${this.error}`);
      this.emit("state");
    }
  }
  getViewState() {
    return {
      config: this.getConfig(),
      library: this.getLibrary(),
      state: this.state,
      error: this.error,
      descriptor: this.descriptor,
      activeModelId: this.config.modelId,
      activeExpression: this.getActiveModelState().expression,
      overrides: this.descriptor ? sanitizeOverrides(this.getActiveModelState().params, this.descriptor.catalog) : {},
      importing: this.importing,
      durable: isDurableLibrary()
    };
  }
  async importFolder(fileList) {
    if (this.importing) return { ok: false, error: "\u6B63\u5728\u5BFC\u5165\u53E6\u4E00\u4E2A\u6A21\u578B\uFF0C\u8BF7\u7A0D\u5019\u3002" };
    this.importing = true;
    this.emit("library");
    try {
      const prepared = await prepareImportedModel(fileList);
      if (!prepared.ok) return { ok: false, error: prepared.errors?.join("\uFF1B") || "\u6CA1\u6709\u627E\u5230\u53EF\u7528\u7684 Live2D \u6A21\u578B\u3002" };
      if (prepared.totalBytes > MAX_IMPORT_BYTES) {
        return { ok: false, error: `\u6A21\u578B\u6709 ${formatBytes(prepared.totalBytes)}\uFF0C\u8D85\u8FC7 ${formatBytes(MAX_IMPORT_BYTES)} \u7684\u672C\u5730\u5BFC\u5165\u4E0A\u9650\u3002` };
      }
      const record = await saveImportedModel({
        id: prepared.fingerprint,
        name: prepared.name,
        entryPath: prepared.entryPath,
        totalBytes: prepared.totalBytes,
        expressionCount: prepared.manifest.FileReferences.Expressions?.length || 0,
        warnings: prepared.warnings
      }, prepared.files);
      const rows = await listImportedModels();
      this.library = [
        this.library.find((item) => item.preset),
        ...rows.map((row) => ({ ...row, preset: false }))
      ];
      this.emit("library");
      this.section.settings.set({ modelId: record.id });
      return { ok: true, id: record.id, name: record.name, summary: describeImport(prepared) };
    } catch (error) {
      return { ok: false, error: errorText(error) };
    } finally {
      this.importing = false;
      this.emit("library");
    }
  }
  async removeImported(id) {
    if (id === PRESET_ID) return;
    await deleteImportedModel(id);
    this.library = this.library.filter((item) => item.id !== id);
    delete this.workspace.models[id];
    if (this.config.modelId === id) this.section.settings.set({ modelId: PRESET_ID });
    this.emit("library");
    this.scheduleSave();
  }
  async setExpression(name) {
    if (!this.renderer || this.state !== "ready") return false;
    const wanted = typeof name === "string" && name ? name : null;
    let applied = false;
    try {
      applied = await this.renderer.setExpression(wanted);
    } catch (error) {
      this.folium.log.warn("[lite2d] \u5207\u6362\u8868\u60C5\u5931\u8D25\u3002", error);
      return false;
    }
    if (!applied) return false;
    this.getActiveModelState().expression = wanted;
    this.scheduleSave();
    this.emit("expression");
    return true;
  }
  setParameter(id, rawValue) {
    if (!this.descriptor) return;
    const info = this.descriptor.catalog.parameters.find((item) => item.id === id);
    const value = Number(rawValue);
    if (!info || !Number.isFinite(value)) return;
    const next = round(clamp(value, info.min, info.max), 3);
    this.getActiveModelState().params[id] = next;
    this.renderer?.setOverride(id, next);
    this.scheduleSave();
    this.emit("param", { id, value: next });
  }
  resetParameter(id) {
    if (!this.descriptor) return;
    const params = this.getActiveModelState().params;
    if (!(id in params)) return;
    delete params[id];
    this.renderer?.setOverride(id, null);
    this.scheduleSave();
    this.emit("param", { id, value: null });
  }
  resetAllParameters() {
    if (!this.descriptor) return;
    this.getActiveModelState().params = {};
    this.renderer?.restoreOverrides({}, this.descriptor.catalog);
    this.scheduleSave();
    this.emit("param", { id: null, value: null, all: true });
  }
  rememberPosition(position) {
    this.workspace.position = { rx: round(clamp(position.rx, 0, 1), 5), ry: round(clamp(position.ry, 0, 1), 5) };
    this.scheduleSave();
  }
  resetPosition() {
    this.workspace.position = null;
    this.scheduleSave();
    this.emit("position");
  }
  async retry() {
    await this.reloadActiveModel();
  }
  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.loadGeneration += 1;
    this._settingsOff?.();
    this._settingsOff = null;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      try {
        await this.folium.storage.set(STORAGE_KEY, this.workspace);
      } catch {
      }
    }
    this.detachRenderer(this.canvas);
    this.listeners.clear();
  }
};

// src/icons.js
var PATHS = {
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  pointer: '<path d="M4 4l6.8 16.2 2.1-6.1 6.1-2.1Z"/><path d="M14 14l6 6"/>',
  move: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  sparkles: '<path d="m12 3-1.9 5.8L4.3 10.7l5.8 1.9L12 18.4l1.9-5.8 5.8-1.9-5.8-1.9ZM5 3v4M3 5h4M19 17v4M17 19h4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M3 21v-5h5M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  power: '<path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"/>',
  wand: '<path d="m15 4 5 5M3 21 17.5 6.5M6 3v2M5 4h2M19 16v2M18 17h2M11 3v3M9.5 4.5h3"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>'
};
function icon(name, size = 18, strokeWidth = 1.8) {
  return `<svg class="l2d-icon" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.sparkles}</svg>`;
}

// src/inspector.js
var esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
function settingFill(value, min, max) {
  return `${Math.max(0, Math.min(100, (Number(value) - min) / (max - min) * 100))}%`;
}
function createInspector(companion, options = {}) {
  return new Inspector(companion, options);
}
var Inspector = class {
  constructor(companion, options) {
    this.companion = companion;
    this.embedded = Boolean(options.embedded);
    this.onClose = options.onClose || null;
    this.onLayout = options.onLayout || null;
    this.activeTab = "expressions";
    this.state = companion.getViewState();
    this.destroyed = false;
    this.paramCatalog = null;
    this.paramBuiltFor = null;
    this.paramMap = /* @__PURE__ */ new Map();
    this.paramRows = /* @__PURE__ */ new Map();
    this.paramState = { filter: "common", search: "" };
    this.modelBuiltFor = null;
    this.importMessage = null;
    this.pendingDelete = null;
    this.deleteTimer = null;
    this.panel = document.createElement("section");
    this.panel.className = "l2d-panel";
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-label", "lite2d\u770B\u677F\u5A18 \u8BBE\u7F6E");
    this.panel.innerHTML = `
            <header class="l2d-head">
                <div class="l2d-brand-mark">${icon("layers", 19)}</div>
                <div class="l2d-head-text">
                    <h2 class="l2d-title">lite2d\u770B\u677F\u5A18</h2>
                    <div class="l2d-subtitle"><span class="l2d-live-dot"></span><span class="l2d-subtitle-text" data-ref="subtitle">\u6B63\u5728\u8F7D\u5165\u2026</span></div>
                </div>
                <div class="l2d-head-actions">
                    ${this.embedded ? "" : `<button class="l2d-icon-btn" type="button" data-action="close" aria-label="\u5173\u95ED\u8BBE\u7F6E" title="\u5173\u95ED\u8BBE\u7F6E\uFF08Esc\uFF09">${icon("x", 18)}</button>`}
                </div>
            </header>
            <nav class="l2d-tabs" role="tablist" aria-label="\u6A21\u578B\u8BBE\u7F6E">
                <button class="l2d-tab" type="button" role="tab" data-tab="expressions" aria-selected="true">${icon("smile", 16)}<span>\u8868\u60C5</span><span class="l2d-tab-count" data-count="expressions">\xB7</span></button>
                <button class="l2d-tab" type="button" role="tab" data-tab="parameters" aria-selected="false" tabindex="-1">${icon("sliders", 16)}<span>\u53C2\u6570</span><span class="l2d-tab-count" data-count="parameters">\xB7</span></button>
                <button class="l2d-tab" type="button" role="tab" data-tab="model" aria-selected="false" tabindex="-1">${icon("folder", 15)}<span>\u6A21\u578B</span><span class="l2d-tab-count" data-count="model">\xB7</span></button>
            </nav>
            <div class="l2d-body" data-ref="body" role="tabpanel"></div>
            <footer class="l2d-footer">
                <span class="is-looking" data-ref="looking"></span>
                <span title="\u6309\u4F4F\u89D2\u8272\u62D6\u52A8\uFF0C\u53F3\u952E\u4E5F\u53EF\u4EE5\u6253\u5F00\u8BBE\u7F6E">${icon("move", 12)} \u62D6\u52A8\u79FB\u52A8 \xB7 \u53F3\u952E\u8BBE\u7F6E</span>
            </footer>`;
    if (this.embedded) {
      this.element = document.createElement("div");
      this.element.className = "l2d-inspector l2d-inspector--embedded";
      this.element.append(this.panel);
      this.toneHost = this.element;
    } else {
      this.element = this.panel;
      this.toneHost = this.panel;
    }
    this.refs = {
      subtitle: this.panel.querySelector('[data-ref="subtitle"]'),
      body: this.panel.querySelector('[data-ref="body"]'),
      looking: this.panel.querySelector('[data-ref="looking"]')
    };
    this.tabs = [...this.panel.querySelectorAll("[data-tab]")];
    this.panel.addEventListener("click", this.onClick);
    this.panel.addEventListener("input", this.onInput);
    this.panel.addEventListener("change", this.onChange);
    this.panel.addEventListener("keydown", this.onKeyDown);
    this.unsubscribe = companion.on((reason, detail) => this.refresh(reason, detail));
    this.refresh("init");
  }
  setTone(tone) {
    this.toneHost.dataset.tone = tone === "light" ? "light" : "dark";
  }
  setTab(tab) {
    if (!["expressions", "parameters", "model"].includes(tab)) return;
    this.activeTab = tab;
    for (const button of this.tabs) {
      const selected = button.dataset.tab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    this.renderBody();
    this.onLayout?.();
  }
  refresh(reason = "init", detail = null) {
    if (this.destroyed) return;
    const state = this.companion.getViewState();
    this.state = state;
    this.panel.dataset.state = state.state;
    this.toneHost.dataset.state = state.state;
    if (reason === "param") {
      this.updateParamRows(detail);
      return;
    }
    this.updateChrome();
    if (this.activeTab === "parameters") {
      if (reason === "state" || reason === "init" || this.paramCatalog !== state.descriptor?.catalog) {
        this.renderBody();
        this.onLayout?.();
      }
      return;
    }
    if (this.activeTab === "expressions") {
      if (reason === "param") return;
      this.renderBody();
      this.onLayout?.();
      return;
    }
    if (this.activeTab === "model") {
      if (reason === "param" || reason === "expression" || reason === "position") return;
      if (reason === "config" && detail?.previous?.modelId === detail?.current?.modelId && this.modelBuiltFor === state.config.modelId) {
        this.updateAppearanceControls();
        return;
      }
      this.renderBody();
      this.onLayout?.();
    }
  }
  updateChrome() {
    const state = this.state;
    const active = state.library.find((item) => item.id === state.activeModelId) || { name: "\u9EA6\u9EA6" };
    const name = state.descriptor?.name || active.name || "\u6A21\u578B";
    if (state.state === "ready") this.refs.subtitle.textContent = `${name} \xB7 \u5DF2\u8F7D\u5165`;
    else if (state.state === "loading") this.refs.subtitle.textContent = `\u6B63\u5728\u8F7D\u5165 ${name}\u2026`;
    else if (state.state === "error") this.refs.subtitle.textContent = `${name} \xB7 \u8F7D\u5165\u5931\u8D25`;
    else this.refs.subtitle.textContent = `${name} \xB7 \u672A\u8F7D\u5165`;
    const expressionCount = state.descriptor?.expressions?.length ?? active.expressionCount ?? "\xB7";
    const parameterCount = state.descriptor?.catalog?.parameters?.length ?? "\xB7";
    this.panel.querySelector('[data-count="expressions"]').textContent = String(expressionCount);
    this.panel.querySelector('[data-count="parameters"]').textContent = String(parameterCount);
    this.panel.querySelector('[data-count="model"]').textContent = String(state.library.length);
    const following = state.config.followMouse;
    this.refs.looking.innerHTML = `${icon(following ? "pointer" : "eye", 12)} ${following ? state.state === "ready" ? "\u9F20\u6807\u8DDF\u968F\u5DF2\u5F00\u542F" : "\u9F20\u6807\u8DDF\u968F\u5DF2\u542F\u7528" : "\u9F20\u6807\u8DDF\u968F\u5DF2\u5173\u95ED"}`;
    this.refs.looking.classList.toggle("is-looking", following);
  }
  loadingMarkup() {
    return `<div class="l2d-skeleton" aria-busy="true" aria-label="\u6A21\u578B\u8F7D\u5165\u4E2D">
            <div class="l2d-skeleton-line is-title"></div>
            <div class="l2d-skeleton-line" style="width:74%"></div>
            <div class="l2d-skeleton-line" style="width:58%"></div>
            <div class="l2d-skeleton-grid">${'<div class="l2d-skeleton-line"></div>'.repeat(6)}</div>
        </div>`;
  }
  unavailableMarkup() {
    return `<div class="l2d-empty">
            <div class="l2d-empty-icon">${icon("sparkles", 21)}</div>
            <strong>${this.state.state === "error" ? "\u6A21\u578B\u8F7D\u5165\u5931\u8D25" : "\u6B63\u5728\u8F7D\u5165\u6A21\u578B"}</strong>
            <span>${this.state.state === "error" ? esc(this.state.error || "\u672A\u77E5\u9519\u8BEF") : "\u8F7D\u5165\u5B8C\u6210\u540E\u4F1A\u663E\u793A\u53EF\u7528\u7684\u8868\u60C5\u548C\u53C2\u6570\u3002"}</span>
            ${this.state.state === "error" ? `<button type="button" class="l2d-secondary-btn" data-tab-jump="model">${icon("folder", 13)} \u67E5\u770B\u6A21\u578B\u8D44\u6E90</button>` : ""}
        </div>`;
  }
  renderBody() {
    const body = this.refs.body;
    const state = this.state;
    body.className = "l2d-body";
    this.paramRows = /* @__PURE__ */ new Map();
    this.modelBuiltFor = null;
    if (this.activeTab === "expressions") {
      if (state.state === "ready" && state.descriptor) body.innerHTML = this.expressionsMarkup();
      else if (state.state === "loading" || state.state === "idle") body.innerHTML = this.loadingMarkup();
      else body.innerHTML = this.unavailableMarkup();
    } else if (this.activeTab === "parameters") {
      if (state.state === "ready" && state.descriptor) {
        body.classList.add("is-params");
        this.renderParams();
      } else if (state.state === "loading" || state.state === "idle") {
        body.innerHTML = this.loadingMarkup();
      } else {
        body.innerHTML = this.unavailableMarkup();
      }
    } else {
      body.innerHTML = this.modelMarkup();
      this.modelBuiltFor = state.config.modelId;
      this.panel.querySelector('[data-ref="dir-input"]')?.setAttribute("webkitdirectory", "");
      const input = this.panel.querySelector('[data-ref="dir-input"]');
      if (input) {
        input.webkitdirectory = true;
        input.multiple = true;
      }
    }
  }
  expressionsMarkup() {
    const state = this.state;
    const descriptor = state.descriptor;
    const list = descriptor.expressions || [];
    const active = state.activeExpression;
    const cards = [];
    cards.push(`<button type="button" class="l2d-expr" data-expression="" aria-pressed="${active === null}" title="\u505C\u6B62\u5F53\u524D\u8868\u60C5"><span class="l2d-expr-name">\u6E05\u9664\u8868\u60C5</span><span class="l2d-expr-check">${icon("check", 10, 2.6)}</span></button>`);
    for (const expression of list) {
      const pressed = active === expression.name;
      cards.push(`<button type="button" class="l2d-expr" data-expression="${esc(expression.name)}" aria-pressed="${pressed}" title="${pressed ? "\u518D\u6B21\u70B9\u51FB\u6E05\u9664\u8868\u60C5" : esc(expression.name)}"><span class="l2d-expr-name">${esc(expression.name)}</span><span class="l2d-expr-check">${icon("check", 10, 2.6)}</span></button>`);
    }
    const count = list.length;
    const note = count === 0 ? "\u8BE5\u6A21\u578B\u7684\u6E05\u5355\u672A\u58F0\u660E\u8868\u60C5\u6587\u4EF6\uFF08FileReferences.Expressions\uFF09\u3002" : "\u540D\u79F0\u6765\u81EA\u6A21\u578B\u8D44\u6E90\u3002\u518D\u6B21\u70B9\u51FB\u5DF2\u9009\u9879\u53EF\u6E05\u9664\u8868\u60C5\u3002";
    return `<div class="l2d-intro"><div><h3>\u8868\u60C5</h3><p>${count ? `\u5207\u6362 ${esc(descriptor.name)} \u7684\u8868\u60C5\u3002` : "\u5F53\u524D\u6A21\u578B\u6CA1\u6709\u53EF\u7528\u8868\u60C5\u3002"}</p></div><span class="l2d-pill">${count} \u9879</span></div>
            <div class="l2d-expr-grid">${cards.join("")}</div>
            <div class="l2d-expr-note">${icon("info", 12)}<span>${note}</span></div>`;
  }
  renderParams() {
    const state = this.state;
    const descriptor = state.descriptor;
    const catalog = descriptor.catalog;
    if (this.paramCatalog !== catalog) {
      this.paramCatalog = catalog;
      const hasCommon = catalog.parameters.some((item) => item.common);
      this.paramState = { filter: hasCommon ? "common" : catalog.groups[0] || "all", search: "" };
    }
    if (this.paramState.filter !== "common" && this.paramState.filter !== "all" && !catalog.groups.includes(this.paramState.filter)) {
      this.paramState.filter = catalog.parameters.some((item) => item.common) ? "common" : catalog.groups[0] || "all";
    }
    this.paramMap = new Map(catalog.parameters.map((item) => [item.id, item]));
    const count = catalog.parameters.length;
    const overrides = state.overrides;
    const activeCount = Object.keys(overrides).length;
    const common = catalog.parameters.filter((item) => item.common).length;
    const chips = [];
    if (common > 0) chips.push(`<button type="button" class="l2d-chip" data-filter="common" aria-pressed="false">\u5E38\u7528 <small>${common}</small></button>`);
    for (const group of catalog.groups) {
      const amount = catalog.parameters.filter((item) => item.group === group).length;
      chips.push(`<button type="button" class="l2d-chip" data-filter="${esc(group)}" aria-pressed="false">${esc(group)} <small>${amount}</small></button>`);
    }
    this.refs.body.innerHTML = `<div class="l2d-param-head">
                <div class="l2d-intro"><div><h3>\u53C2\u6570</h3><p>\u62D6\u52A8\u6ED1\u6746\u5373\u65F6\u751F\u6548\uFF1B\u6BCF\u9879\u5747\u53EF\u5355\u72EC\u6062\u590D\u9ED8\u8BA4\u3002</p></div><button type="button" class="l2d-text-btn" data-action="reset-params" ${activeCount ? "" : "disabled"}>${icon("reset", 12)} \u91CD\u7F6E\u53C2\u6570${activeCount ? ` <span data-ref="override-count">${activeCount}</span>` : ""}</button></div>
                <label class="l2d-search${this.paramState.search ? " has-value" : ""}" data-ref="search">${icon("search", 14)}<input type="search" data-ref="param-search" autocomplete="off" spellcheck="false" placeholder="\u641C\u7D22\u540D\u79F0\u6216\u53C2\u6570 ID" value="${esc(this.paramState.search)}" aria-label="\u641C\u7D22\u53C2\u6570"><button type="button" class="l2d-search-clear" data-action="clear-search" aria-label="\u6E05\u7A7A\u641C\u7D22">${icon("x", 13)}</button></label>
                <div class="l2d-chips" role="group" aria-label="\u53C2\u6570\u5206\u7EC4">${chips.join("")}</div>
            </div>
            <div class="l2d-param-scroll" data-ref="param-list"></div>
            <div class="l2d-param-tip">${icon("lock", 11)}<span>\u89C6\u7EBF\u4E0E\u5934\u90E8\u671D\u5411\u7531\u9F20\u6807\u8DDF\u968F\u63A7\u5236\uFF1B\u624B\u52A8\u4FEE\u6539\u4EC5\u4FDD\u5B58\u5728\u672C\u673A\u3002</span></div>`;
    if (count === 0) {
      this.refs.body.querySelector('[data-ref="param-list"]').innerHTML = '<div class="l2d-params-empty">\u5F53\u524D\u6A21\u578B\u6CA1\u6709\u53EF\u624B\u52A8\u8C03\u6574\u7684\u53C2\u6570\u3002</div>';
      return;
    }
    this.updateChipStyles();
    this.renderParamList();
  }
  updateChipStyles() {
    for (const chip of this.panel.querySelectorAll(".l2d-chip")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.filter === this.paramState.filter));
    }
  }
  renderParamList() {
    if (this.activeTab !== "parameters" || !this.paramCatalog) return;
    const list = this.panel.querySelector('[data-ref="param-list"]');
    if (!list) return;
    const catalog = this.paramCatalog;
    const search = this.paramState.search.trim().toLowerCase();
    let items;
    if (search) {
      items = catalog.parameters.filter((item) => item.label.toLowerCase().includes(search) || item.id.toLowerCase().includes(search) || item.group.toLowerCase().includes(search));
    } else if (this.paramState.filter === "common") {
      items = catalog.parameters.filter((item) => item.common);
    } else if (this.paramState.filter === "all") {
      items = catalog.parameters;
    } else {
      items = catalog.parameters.filter((item) => item.group === this.paramState.filter);
    }
    this.paramRows = /* @__PURE__ */ new Map();
    if (items.length === 0) {
      list.innerHTML = `<div class="l2d-params-empty">${search ? `\u6CA1\u6709\u627E\u5230\u548C\u300C${esc(this.paramState.search.trim())}\u300D\u6709\u5173\u7684\u53C2\u6570\u3002<br>\u8BD5\u8BD5 ID\uFF0C\u4F8B\u5982 Mouth \u6216 Eye\u3002` : "\u8FD9\u4E2A\u5206\u7EC4\u91CC\u6CA1\u6709\u53EF\u8C03\u53C2\u6570\u3002"}</div>`;
      return;
    }
    const overrides = this.companion.getViewState().overrides;
    const chunks = [];
    let lastGroup = null;
    for (const [index, item] of items.entries()) {
      if (!search && this.paramState.filter === "all" && item.group !== lastGroup) {
        chunks.push(`<div class="l2d-param-group-title">${esc(item.group)}</div>`);
      }
      lastGroup = item.group;
      const has = Object.prototype.hasOwnProperty.call(overrides, item.id);
      const value = has ? overrides[item.id] : item.defaultValue;
      const id = `l2d-param-${index}`;
      chunks.push(`<div class="l2d-param-row${has ? " is-active" : ""}" data-param-id="${esc(item.id)}">
                <div class="l2d-param-top">
                    <label class="l2d-param-label" for="${id}"><span class="l2d-param-name">${esc(item.label)}</span><span class="l2d-param-id">${esc(item.id)}</span></label>
                    <span class="l2d-param-value">${formatSliderValue(value, item.step)}</span>
                    <button type="button" class="l2d-param-reset" data-param-reset="${esc(item.id)}" title="\u6062\u590D\u9ED8\u8BA4\u503C ${formatSliderValue(item.defaultValue, item.step)}" aria-label="\u91CD\u7F6E ${esc(item.label)}" ${has ? "" : "disabled"}>${icon("reset", 12)}</button>
                </div>
                <input class="l2d-range" id="${id}" type="range" data-param="${esc(item.id)}" min="${item.min}" max="${item.max}" step="${item.step}" value="${value}" aria-label="${esc(item.label)}" style="--fill:${settingFill(value, item.min, item.max)}">
            </div>`);
    }
    list.innerHTML = chunks.join("");
    for (const row of list.querySelectorAll(".l2d-param-row")) {
      this.paramRows.set(row.dataset.paramId, {
        row,
        input: row.querySelector('input[type="range"]'),
        value: row.querySelector(".l2d-param-value"),
        reset: row.querySelector(".l2d-param-reset")
      });
    }
  }
  updateParamRows(detail) {
    if (this.activeTab !== "parameters" || !this.paramCatalog) return;
    const overrides = this.companion.getViewState().overrides;
    const activeCount = Object.keys(overrides).length;
    const resetAll = this.refs.body.querySelector('[data-action="reset-params"]');
    if (resetAll) {
      resetAll.disabled = activeCount === 0;
      resetAll.innerHTML = `${icon("reset", 12)} \u91CD\u7F6E\u53C2\u6570${activeCount ? ` <span>${activeCount}</span>` : ""}`;
    }
    const ids = detail?.all || !detail?.id ? [...this.paramRows.keys()] : [detail.id];
    for (const id of ids) {
      const dom = this.paramRows.get(id);
      const info = this.paramMap.get(id);
      if (!dom || !info) continue;
      const has = Object.prototype.hasOwnProperty.call(overrides, id);
      const value = has ? overrides[id] : info.defaultValue;
      dom.row.classList.toggle("is-active", has);
      dom.input.value = String(value);
      dom.input.style.setProperty("--fill", settingFill(value, info.min, info.max));
      dom.value.textContent = formatSliderValue(value, info.step);
      dom.reset.disabled = !has;
    }
  }
  modelMarkup() {
    const state = this.state;
    const activeId = state.activeModelId;
    const cards = state.library.map((item) => {
      const current = item.id === activeId;
      const desc = item.preset ? `\u5185\u7F6E\u9884\u8BBE \xB7 ${item.expressionCount || 10} \u4E2A\u8868\u60C5` : `${formatBytes(item.totalBytes || 0)} \xB7 ${item.expressionCount || 0} \u4E2A\u8868\u60C5 \xB7 ${item.fileCount || 0} \u4E2A\u6587\u4EF6`;
      return `<div class="l2d-model-card" role="button" tabindex="0" data-model-id="${esc(item.id)}" aria-current="${current}" aria-label="\u4F7F\u7528\u6A21\u578B ${esc(item.name)}">
                <div class="l2d-model-avatar">${icon("layers", 17)}</div>
                <div class="l2d-model-info"><div class="l2d-model-name-row"><span class="l2d-model-name">${esc(item.name)}</span>${item.preset ? '<span class="l2d-badge">\u9884\u8BBE</span>' : '<span class="l2d-badge is-local">\u672C\u5730</span>'}</div><div class="l2d-model-desc">${esc(desc)}</div></div>
                ${item.preset ? "" : `<button type="button" class="l2d-model-delete${this.pendingDelete === item.id ? " is-confirm" : ""}" data-delete-model="${esc(item.id)}" aria-label="${this.pendingDelete === item.id ? "\u518D\u6B21\u70B9\u51FB\u786E\u8BA4\u5220\u9664" : `\u79FB\u9664\u6A21\u578B ${esc(item.name)}`}" title="${this.pendingDelete === item.id ? "\u518D\u70B9\u4E00\u6B21\u786E\u8BA4\u5220\u9664" : "\u79FB\u9664\u6B64\u672C\u5730\u6A21\u578B"}">${icon(this.pendingDelete === item.id ? "trash" : "x", 15)}</button>`}
                <span class="l2d-model-check" aria-hidden="true">${icon("check", 13, 2.6)}</span>
            </div>`;
    }).join("");
    let message = "";
    if (state.importing && !this.importMessage) message = '<div class="l2d-import-result is-pending" role="status">\u6B63\u5728\u8BFB\u53D6\u6E05\u5355\u4E0E\u8D44\u6E90\u2026</div>';
    else if (this.importMessage) message = `<div class="l2d-import-result is-${this.importMessage.type}" role="status">${esc(this.importMessage.text)}</div>`;
    const config = state.config;
    const ready = state.state === "ready" && state.descriptor;
    const runtimeLine = ready ? `${state.descriptor.catalog.parameters.length} \u4E2A\u53EF\u8C03\u53C2\u6570` : state.state === "loading" ? "\u8F7D\u5165\u4E2D\u2026" : state.state === "error" ? "\u8F7D\u5165\u5931\u8D25" : "";
    return `<div class="l2d-intro"><div><h3>\u6A21\u578B\u8D44\u6E90</h3><p>\u9009\u62E9\u6A21\u578B\uFF0C\u6216\u4ECE\u672C\u673A\u5BFC\u5165 Live2D \u6A21\u578B\u6587\u4EF6\u5939\u3002</p></div><span class="l2d-pill">${state.library.length} \u9879</span></div>
            <div class="l2d-model-list">${cards}</div>
            <input type="file" data-ref="dir-input" webkitdirectory directory multiple hidden tabindex="-1" aria-hidden="true">
            <button type="button" class="l2d-import-btn" data-action="import-model" ${state.importing ? "disabled" : ""}>${state.importing ? '<span class="l2d-spinner"></span>\u6B63\u5728\u8BFB\u53D6\u6A21\u578B\u6587\u4EF6\u5939\u2026' : `${icon("upload", 15)} \u5BFC\u5165\u6A21\u578B\u6587\u4EF6\u5939`}</button>
            <div class="l2d-import-note">${icon("info", 12)}<span>\u9009\u62E9\u5305\u542B .model3.json\u3001.moc3 \u4E0E\u8D34\u56FE\u7684\u6A21\u578B\u6587\u4EF6\u5939\uFF08Cubism 3\u20135\uFF09\u3002\u4EC5\u8F7D\u5165\u6E05\u5355\u5F15\u7528\u7684\u8D44\u6E90\uFF0C\u6587\u4EF6\u4FDD\u5B58\u5728\u672C\u673A\u3002</span></div>
            ${message}
            <div class="l2d-divider"></div>
            <h4 class="l2d-subhead">\u5916\u89C2\u4E0E\u884C\u4E3A</h4>
            <div class="l2d-setting"><span class="l2d-setting-label">\u5927\u5C0F</span><input class="l2d-range" type="range" data-setting="sizePct" min="50" max="160" step="1" value="${config.sizePct}" aria-label="\u663E\u793A\u5927\u5C0F" style="--fill:${settingFill(config.sizePct, 50, 160)}"><span class="l2d-setting-value" data-setting-value="sizePct">${config.sizePct}%</span></div>
            <div class="l2d-setting"><span class="l2d-setting-label">\u4E0D\u900F\u660E\u5EA6</span><input class="l2d-range" type="range" data-setting="opacityPct" min="35" max="100" step="1" value="${config.opacityPct}" aria-label="\u4E0D\u900F\u660E\u5EA6" style="--fill:${settingFill(config.opacityPct, 35, 100)}"><span class="l2d-setting-value" data-setting-value="opacityPct">${config.opacityPct}%</span></div>
            <div class="l2d-toggle-row"><div class="l2d-toggle-copy"><div class="l2d-toggle-title">\u9F20\u6807\u8DDF\u968F</div><div class="l2d-toggle-desc">\u8BA9\u89C6\u7EBF\u4E0E\u5934\u90E8\u671D\u9F20\u6807\u6240\u5728\u65B9\u5411\u8F6C\u52A8\u3002</div></div><button type="button" class="l2d-switch" role="switch" data-action="toggle-follow" aria-label="\u9F20\u6807\u8DDF\u968F" aria-checked="${config.followMouse}"></button></div>
            <div class="l2d-model-actions"><button type="button" class="l2d-secondary-btn" data-action="reset-position">${icon("reset", 13)} \u6062\u590D\u9ED8\u8BA4\u4F4D\u7F6E</button><span class="l2d-model-runtime">${esc(runtimeLine)}</span></div>`;
  }
  updateAppearanceControls() {
    const config = this.state.config;
    for (const input of this.panel.querySelectorAll("[data-setting]")) {
      const key = input.dataset.setting;
      if (key === "sizePct") {
        input.value = String(config.sizePct);
        input.style.setProperty("--fill", settingFill(config.sizePct, 50, 160));
      } else {
        input.value = String(config.opacityPct);
        input.style.setProperty("--fill", settingFill(config.opacityPct, 35, 100));
      }
    }
    const size = this.panel.querySelector('[data-setting-value="sizePct"]');
    const opacity = this.panel.querySelector('[data-setting-value="opacityPct"]');
    if (size) size.textContent = `${config.sizePct}%`;
    if (opacity) opacity.textContent = `${config.opacityPct}%`;
    const sw = this.panel.querySelector('[data-action="toggle-follow"]');
    if (sw) sw.setAttribute("aria-checked", String(config.followMouse));
  }
  onClick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const tab = target.closest("[data-tab]");
    if (tab) {
      this.setTab(tab.dataset.tab);
      return;
    }
    const jump = target.closest("[data-tab-jump]");
    if (jump) {
      this.setTab(jump.dataset.tabJump);
      return;
    }
    const action = target.closest("[data-action]")?.dataset.action;
    if (action === "close") {
      this.onClose?.();
      return;
    }
    if (action === "clear-search") {
      const input = this.panel.querySelector('[data-ref="param-search"]');
      if (input) {
        input.value = "";
        this.paramState.search = "";
        this.panel.querySelector(".l2d-search")?.classList.remove("has-value");
        this.renderParamList();
        input.focus();
      }
      return;
    }
    if (action === "reset-params") {
      this.companion.resetAllParameters();
      return;
    }
    if (action === "toggle-follow") {
      this.companion.setSettings({ followMouse: !this.state.config.followMouse });
      return;
    }
    if (action === "reset-position") {
      this.companion.resetPosition();
      this.companion.folium.ui.toast("\u5DF2\u6062\u590D\u9ED8\u8BA4\u4F4D\u7F6E\u3002", { type: "info" });
      return;
    }
    if (action === "import-model") {
      this.panel.querySelector('[data-ref="dir-input"]')?.click();
      return;
    }
    const expression = target.closest("[data-expression]");
    if (expression) {
      void this.chooseExpression(expression);
      return;
    }
    const resetParam = target.closest("[data-param-reset]");
    if (resetParam) {
      this.companion.resetParameter(resetParam.dataset.paramReset);
      return;
    }
    const chip = target.closest(".l2d-chip");
    if (chip) {
      this.paramState.filter = chip.dataset.filter;
      this.updateChipStyles();
      this.renderParamList();
      return;
    }
    const remove = target.closest("[data-delete-model]");
    if (remove) {
      event.stopPropagation();
      void this.confirmDelete(remove.dataset.deleteModel);
      return;
    }
    const card = target.closest("[data-model-id]");
    if (card && card.dataset.modelId !== this.state.activeModelId) {
      this.importMessage = null;
      this.companion.setSettings({ modelId: card.dataset.modelId });
    }
  };
  onInput = (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.dataset.param) {
      this.companion.setParameter(target.dataset.param, Number(target.value));
      return;
    }
    if (target.dataset.setting === "sizePct") {
      this.companion.setSettings({ sizePct: Number(target.value) });
      return;
    }
    if (target.dataset.setting === "opacityPct") {
      this.companion.setSettings({ opacityPct: Number(target.value) });
      return;
    }
    if (target.dataset.ref === "param-search") {
      this.paramState.search = target.value;
      this.panel.querySelector(".l2d-search")?.classList.toggle("has-value", Boolean(target.value));
      this.renderParamList();
    }
  };
  onChange = (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.dataset.ref === "dir-input") {
      void this.importChosen(target);
    }
  };
  onKeyDown = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.matches(".l2d-model-card") && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      target.click();
    } else if (target.matches(".l2d-range") && (event.key === "Home" || event.key === "End") && target.dataset.param) {
      event.preventDefault();
      const info = this.paramMap.get(target.dataset.param);
      if (info) this.companion.setParameter(info.id, event.key === "Home" ? info.min : info.max);
    } else if (target.matches("[data-tab]") && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const index = this.tabs.indexOf(target);
      const next = this.tabs[(index + (event.key === "ArrowRight" ? 1 : this.tabs.length - 1)) % this.tabs.length];
      this.setTab(next.dataset.tab);
      next.focus();
    }
  };
  async chooseExpression(button) {
    if (button.classList.contains("is-pending")) return;
    const wanted = button.dataset.expression || null;
    const target = wanted && wanted === this.state.activeExpression ? null : wanted;
    button.classList.add("is-pending");
    const ok = await this.companion.setExpression(target);
    if (!ok) {
      button.classList.remove("is-pending");
      this.companion.folium.ui.toast("\u8868\u60C5\u8F7D\u5165\u5931\u8D25\uFF0C\u8BF7\u9009\u62E9\u5176\u4ED6\u8868\u60C5\u3002", { type: "error" });
    }
  }
  async importChosen(input) {
    const files = Array.from(input.files || []);
    input.value = "";
    if (!files.length) return;
    this.importMessage = null;
    this.pendingDelete = null;
    const result = await this.companion.importFolder(files);
    if (result.ok) {
      this.importMessage = { type: "success", text: `\u5DF2\u5BFC\u5165\u300C${result.summary}\u300D\u5E76\u8BBE\u4E3A\u5F53\u524D\u6A21\u578B\u3002` };
      this.companion.folium.ui.toast(`\u6A21\u578B\u300C${result.name}\u300D\u5DF2\u5BFC\u5165\u3002`, { type: "success", durationMs: 2600 });
    } else {
      this.importMessage = { type: "error", text: result.error };
      this.companion.folium.ui.toast("\u6A21\u578B\u5BFC\u5165\u5931\u8D25\uFF0C\u8BE6\u60C5\u89C1\u300C\u6A21\u578B\u300D\u9875\u3002", { type: "error", durationMs: 3400 });
    }
    if (this.activeTab === "model") this.renderBody();
    this.onLayout?.();
  }
  async confirmDelete(id) {
    if (this.companion.importing) return;
    if (this.pendingDelete !== id) {
      this.pendingDelete = id;
      if (this.activeTab === "model") this.renderBody();
      if (this.deleteTimer) clearTimeout(this.deleteTimer);
      this.deleteTimer = setTimeout(() => {
        this.deleteTimer = null;
        this.pendingDelete = null;
        if (!this.destroyed && this.activeTab === "model") this.renderBody();
      }, 2800);
      return;
    }
    if (this.deleteTimer) clearTimeout(this.deleteTimer);
    this.deleteTimer = null;
    this.pendingDelete = null;
    try {
      await this.companion.removeImported(id);
      this.companion.folium.ui.toast("\u5DF2\u79FB\u9664\u672C\u5730\u6A21\u578B\u8D44\u6E90\u3002", { type: "info" });
      if (this.activeTab === "model") this.renderBody();
    } catch (error) {
      this.companion.folium.ui.toast("\u79FB\u9664\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002", { type: "error" });
    }
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.deleteTimer) clearTimeout(this.deleteTimer);
    this.unsubscribe?.();
    this.panel.removeEventListener("click", this.onClick);
    this.panel.removeEventListener("input", this.onInput);
    this.panel.removeEventListener("change", this.onChange);
    this.panel.removeEventListener("keydown", this.onKeyDown);
    this.element.remove();
  }
};

// src/styles.js
var STYLES = `
.l2d-root, .l2d-inspector {
    --l2d-ink: #f4f4f5;
    --l2d-muted: #a1a1aa;
    --l2d-faint: #787880;
    --l2d-panel: #1b1b1e;
    --l2d-card: #262629;
    --l2d-card-hover: #303034;
    --l2d-line: rgba(255, 255, 255, .085);
    --l2d-line-strong: rgba(255, 255, 255, .17);
    --l2d-accent: var(--folium-accent, #ff7a45);
    --l2d-accent-soft: color-mix(in srgb, var(--l2d-accent) 14%, transparent);
    --l2d-accent-ink: #20140e;
    --l2d-danger: #f87171;
    --l2d-success: #86efac;
    --l2d-track: #3f3f46;
    --l2d-shadow: 0 18px 52px rgba(0, 0, 0, .46), 0 2px 8px rgba(0, 0, 0, .22);
    --l2d-font: var(--folium-font, "Inter", "Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", system-ui, sans-serif);
    --l2d-mono: "Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
    font-family: var(--l2d-font);
    color: var(--l2d-ink);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
}
.l2d-root[data-tone="light"], .l2d-inspector[data-tone="light"] {
    --l2d-ink: #18181b;
    --l2d-muted: #52525b;
    --l2d-faint: #71717a;
    --l2d-panel: #fafafa;
    --l2d-card: #f1f1f2;
    --l2d-card-hover: #e7e7e9;
    --l2d-line: rgba(24, 24, 27, .1);
    --l2d-line-strong: rgba(24, 24, 27, .2);
    --l2d-accent-soft: color-mix(in srgb, var(--l2d-accent) 13%, transparent);
    --l2d-danger: #dc2626;
    --l2d-success: #15803d;
    --l2d-track: #d4d4d8;
    --l2d-shadow: 0 18px 48px rgba(24, 24, 27, .18), 0 2px 8px rgba(24, 24, 27, .08);
}
.l2d-root, .l2d-root *, .l2d-inspector, .l2d-inspector * { box-sizing: border-box; }
.l2d-root button, .l2d-inspector button, .l2d-root input, .l2d-inspector input { font: inherit; color: inherit; }
.l2d-root button, .l2d-inspector button { -webkit-tap-highlight-color: transparent; }
.l2d-root [hidden], .l2d-inspector [hidden] { display: none !important; }
.l2d-icon { display: block; flex: 0 0 auto; }

/* ---------- Floating layer ---------- */
.l2d-root { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: clip; line-height: 1.4; }
.l2d-pet {
    position: absolute; left: 0; top: 0; z-index: 8; width: 340px; height: 364px;
    pointer-events: auto; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none;
    outline: none; isolation: isolate; border-radius: 12px;
}
.l2d-pet.is-dragging { cursor: grabbing; }
.l2d-canvas {
    display: block; width: 100%; height: 100%; opacity: 0; border: 0; outline: none; background: transparent;
    transition: opacity .18s ease; filter: drop-shadow(0 10px 12px rgba(0, 0, 0, .22));
    -webkit-user-drag: none;
}
.l2d-root[data-tone="light"] .l2d-canvas { filter: drop-shadow(0 10px 12px rgba(24, 24, 27, .15)); }
.l2d-root[data-state="ready"] .l2d-canvas { opacity: var(--l2d-opacity, 1); }
.l2d-root[data-state="loading"] .l2d-pet, .l2d-root[data-state="error"] .l2d-pet { pointer-events: none; }
.l2d-root[data-state="loading"] .l2d-dock, .l2d-root[data-state="error"] .l2d-dock { opacity: 0 !important; pointer-events: none !important; }
.l2d-pet.is-dragging .l2d-canvas { transition: none; }

.l2d-dock {
    position: absolute; top: 3px; right: 4px; z-index: 6; display: flex; align-items: center; gap: 3px;
    padding: 3px; border-radius: 10px; border: 1px solid var(--l2d-line); color: var(--l2d-ink);
    background: var(--l2d-panel); box-shadow: 0 8px 24px rgba(0, 0, 0, .26);
    cursor: default; opacity: 0; transition: opacity .14s ease; pointer-events: none;
}
.l2d-root[data-state="ready"] .l2d-pet:hover .l2d-dock,
.l2d-root[data-state="ready"] .l2d-pet:focus-within .l2d-dock,
.l2d-pet[data-panel-open="true"] .l2d-dock { opacity: 1; pointer-events: auto; }
.l2d-dock-brand { display: flex; align-items: center; gap: 5px; padding: 0 6px 0 5px; font-size: 11px; font-weight: 550; letter-spacing: .01em; color: var(--l2d-muted); white-space: nowrap; }
.l2d-dock-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--l2d-accent); }
.l2d-open-btn {
    display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px 0 8px; border: 0; border-radius: 7px;
    color: var(--l2d-accent-ink) !important; background: var(--l2d-accent);
    font-size: 12px; font-weight: 650; letter-spacing: .01em; cursor: pointer; white-space: nowrap;
    transition: filter .12s ease;
}
.l2d-open-btn:hover { filter: brightness(1.08); }
.l2d-open-btn:active { filter: brightness(.95); }
.l2d-open-btn:focus-visible, .l2d-inspector button:focus-visible, .l2d-inspector input:focus-visible, .l2d-model-card:focus-visible { outline: 2px solid var(--l2d-accent); outline-offset: 2px; }

/* ---------- Loading / error cards ---------- */
.l2d-loading, .l2d-error {
    position: fixed; right: 24px; bottom: 24px; z-index: 4; pointer-events: auto; display: none;
    align-items: center; gap: 10px; padding: 11px 15px 11px 12px; border-radius: 12px; border: 1px solid var(--l2d-line);
    background: var(--l2d-panel); box-shadow: var(--l2d-shadow); color: var(--l2d-ink); font-size: 12.5px; font-weight: 550;
}
.l2d-root[data-state="loading"] .l2d-loading { display: flex; }
.l2d-root[data-state="error"] .l2d-error { display: flex; flex-direction: column; align-items: flex-start; width: min(330px, calc(100vw - 32px)); padding: 15px; }
.l2d-spinner { width: 18px; height: 18px; flex: 0 0 auto; border-radius: 50%; border: 2px solid var(--l2d-track); border-top-color: var(--l2d-accent); animation: l2d-spin .8s linear infinite; }
@keyframes l2d-spin { to { transform: rotate(360deg); } }
.l2d-error-head { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 650; }
.l2d-error-badge { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; color: var(--l2d-danger); background: color-mix(in srgb, var(--l2d-danger) 11%, transparent); }
.l2d-error-msg { margin: 1px 0 0; color: var(--l2d-muted); font-size: 11.5px; line-height: 1.55; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; max-height: 86px; overflow: auto; }
.l2d-error-actions { display: flex; gap: 7px; margin-top: 3px; }
.l2d-error-actions button { height: 30px; padding: 0 12px; border-radius: 8px; cursor: pointer; border: 1px solid var(--l2d-line); background: var(--l2d-card); font-size: 12px; font-weight: 600; }
.l2d-error-actions button:hover { background: var(--l2d-card-hover); }
.l2d-error-actions button.is-primary { border-color: transparent; background: var(--l2d-accent); color: var(--l2d-accent-ink) !important; }

/* ---------- Inspector shell ---------- */
.l2d-panel {
    position: fixed; left: 24px; top: 24px; z-index: 8; display: flex; flex-direction: column;
    width: min(392px, calc(100vw - 24px)); height: min(594px, calc(100dvh - 24px)); overflow: hidden;
    border-radius: 16px; border: 1px solid var(--l2d-line); background: var(--l2d-panel); box-shadow: var(--l2d-shadow);
    pointer-events: auto; opacity: 0; visibility: hidden; transform: translateY(5px); transform-origin: right bottom;
    transition: opacity .14s ease, transform .16s ease, visibility .16s;
    cursor: default; text-align: left; line-height: 1.4; user-select: none; -webkit-user-select: none;
}
.l2d-pet[data-panel-open="true"] > .l2d-panel { opacity: 1; visibility: visible; transform: translateY(0); }
.l2d-head { display: flex; align-items: center; gap: 10px; padding: 16px 14px 12px 18px; flex: 0 0 auto; }
.l2d-brand-mark { width: 36px; height: 36px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 10px; color: var(--l2d-accent); background: var(--l2d-card); border: 1px solid var(--l2d-line); }
.l2d-head-text { min-width: 0; flex: 1 1 auto; }
.l2d-title { margin: 0; font-size: 15px; line-height: 1.3; font-weight: 650; letter-spacing: .005em; color: var(--l2d-ink); white-space: nowrap; }
.l2d-subtitle { display: flex; align-items: center; gap: 6px; margin-top: 4px; color: var(--l2d-muted); font-size: 11px; font-weight: 450; white-space: nowrap; overflow: hidden; }
.l2d-subtitle-text { overflow: hidden; text-overflow: ellipsis; }
.l2d-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--l2d-accent); flex: 0 0 auto; }
.l2d-root[data-state="error"] .l2d-live-dot, .l2d-inspector[data-state="error"] .l2d-live-dot { background: var(--l2d-danger); }
.l2d-head-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.l2d-icon-btn { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 7px; border: 0; background: transparent; color: var(--l2d-muted) !important; cursor: pointer; transition: background .12s ease, color .12s ease; }
.l2d-icon-btn:hover { background: var(--l2d-card-hover); color: var(--l2d-ink) !important; }
.l2d-tabs { display: flex; align-items: stretch; gap: 22px; margin: 0 18px; padding: 0; flex: 0 0 auto; border-bottom: 1px solid var(--l2d-line); }
.l2d-tab { position: relative; height: 37px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0 1px; border: 0; border-radius: 0; background: transparent; color: var(--l2d-muted) !important; font-size: 12.5px; font-weight: 550; cursor: pointer; transition: color .14s ease; white-space: nowrap; }
.l2d-tab:hover { color: var(--l2d-ink) !important; }
.l2d-tab[aria-selected="true"] { color: var(--l2d-ink) !important; font-weight: 650; }
.l2d-tab[aria-selected="true"]::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--l2d-accent); }
.l2d-tab[aria-selected="true"] .l2d-icon { color: var(--l2d-accent); }
.l2d-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 16px; padding: 0 4px; border-radius: 5px; color: var(--l2d-faint); background: var(--l2d-card); font-family: var(--l2d-mono); font-size: 9px; font-weight: 500; }
.l2d-tab[aria-selected="true"] .l2d-tab-count { color: var(--l2d-muted); background: var(--l2d-card-hover); }

.l2d-body { flex: 1 1 auto; min-height: 0; padding: 15px 18px 12px; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--l2d-track) transparent; }
.l2d-body::-webkit-scrollbar, .l2d-param-scroll::-webkit-scrollbar { width: 6px; }
.l2d-body::-webkit-scrollbar-thumb, .l2d-param-scroll::-webkit-scrollbar-thumb { background: var(--l2d-track); border-radius: 999px; }
.l2d-footer { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 34px; padding: 7px 18px 9px; border-top: 1px solid var(--l2d-line); color: var(--l2d-faint); font-size: 10.5px; font-weight: 450; white-space: nowrap; }
.l2d-footer span { display: inline-flex; align-items: center; gap: 5px; }
.l2d-footer .is-looking { color: var(--l2d-muted); }

/* ---------- Shared inspector pieces ---------- */
.l2d-intro { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.l2d-intro h3 { margin: 0; color: var(--l2d-ink); font-size: 13.5px; line-height: 1.4; font-weight: 650; letter-spacing: .005em; }
.l2d-intro p { margin: 3px 0 0; color: var(--l2d-muted); font-size: 11.5px; line-height: 1.5; }
.l2d-pill { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 6px; background: var(--l2d-card); color: var(--l2d-muted); font-size: 10.5px; font-weight: 500; white-space: nowrap; }
.l2d-text-btn { display: inline-flex; align-items: center; gap: 4px; padding: 4px 7px; margin: -4px -5px -4px 0; border: 0; border-radius: 7px; background: transparent; color: var(--l2d-muted) !important; font-size: 11px; font-weight: 550; cursor: pointer; white-space: nowrap; transition: background .12s, color .12s; }
.l2d-text-btn:hover:not(:disabled) { color: var(--l2d-accent) !important; background: var(--l2d-accent-soft); }
.l2d-text-btn:disabled { opacity: .38; cursor: default; }
.l2d-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; min-height: 210px; padding: 24px; border-radius: 10px; border: 1px solid var(--l2d-line); background: var(--l2d-card); color: var(--l2d-muted); text-align: center; font-size: 12px; line-height: 1.55; }
.l2d-empty strong { color: var(--l2d-ink); font-size: 13px; font-weight: 600; }
.l2d-empty .l2d-empty-icon { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 10px; background: var(--l2d-card-hover); color: var(--l2d-muted); margin-bottom: 2px; }
.l2d-skeleton { padding: 3px 0; }
.l2d-skeleton-line { height: 12px; border-radius: 5px; margin: 10px 0; background: var(--l2d-card); overflow: hidden; position: relative; }
.l2d-skeleton-line::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,.055), transparent); transform: translateX(-100%); animation: l2d-shimmer 1.5s ease-in-out infinite; }
.l2d-skeleton-line.is-title { width: 36%; height: 15px; margin-bottom: 17px; }
.l2d-skeleton-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; }
.l2d-skeleton-grid .l2d-skeleton-line { height: 42px; margin: 0; border-radius: 9px; }
@keyframes l2d-shimmer { to { transform: translateX(100%); } }

/* ---------- Expressions ---------- */
.l2d-expr-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding-bottom: 2px; }
.l2d-expr {
    position: relative; display: flex; align-items: center; min-width: 0; height: 42px; padding: 0 28px 0 12px;
    border: 1px solid transparent; border-radius: 9px; color: var(--l2d-ink) !important; background: var(--l2d-card);
    cursor: pointer; text-align: left; overflow: hidden; transition: background .13s ease, border-color .13s ease;
}
.l2d-expr:hover { background: var(--l2d-card-hover); }
.l2d-expr:active { background: var(--l2d-line-strong); }
.l2d-expr.is-pending { opacity: .6; pointer-events: none; }
.l2d-expr[aria-pressed="true"] { border-color: color-mix(in srgb, var(--l2d-accent) 68%, transparent); background: var(--l2d-accent-soft); }
.l2d-expr-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 500; letter-spacing: .005em; }
.l2d-expr[aria-pressed="true"] .l2d-expr-name { font-weight: 600; }
.l2d-expr-check { position: absolute; top: 50%; right: 10px; width: 16px; height: 16px; display: none; place-items: center; border-radius: 50%; background: var(--l2d-accent); color: var(--l2d-accent-ink); transform: translateY(-50%); }
.l2d-expr[aria-pressed="true"] .l2d-expr-check { display: grid; }
.l2d-expr-note { display: flex; align-items: center; gap: 6px; margin-top: 11px; padding: 0 1px; color: var(--l2d-faint); font-size: 10.5px; line-height: 1.5; }
.l2d-expr-note .l2d-icon { color: var(--l2d-muted); }

/* ---------- Parameters ---------- */
.l2d-body.is-params { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 8px; }
.l2d-param-head { flex: 0 0 auto; }
.l2d-search { position: relative; display: flex; align-items: center; margin-bottom: 9px; }
.l2d-search .l2d-icon { position: absolute; left: 10px; color: var(--l2d-faint); pointer-events: none; }
.l2d-search input { width: 100%; height: 34px; padding: 0 30px 0 32px; border-radius: 8px; border: 1px solid var(--l2d-line); outline: none; background: var(--l2d-card); color: var(--l2d-ink); font-size: 12px; line-height: normal; transition: border-color .13s, background .13s; }
.l2d-search input::placeholder { color: var(--l2d-faint); }
.l2d-search input:focus { border-color: var(--l2d-line-strong); background: var(--l2d-card-hover); }
.l2d-search-clear { position: absolute; right: 5px; width: 24px; height: 24px; display: none; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--l2d-muted) !important; cursor: pointer; }
.l2d-search.has-value .l2d-search-clear { display: grid; }
.l2d-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 9px; }
.l2d-chip { height: 24px; padding: 0 9px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--l2d-muted) !important; font-size: 11px; font-weight: 500; cursor: pointer; transition: background .13s, color .13s; white-space: nowrap; }
.l2d-chip:hover { background: var(--l2d-card); color: var(--l2d-ink) !important; }
.l2d-chip[aria-pressed="true"] { color: var(--l2d-accent) !important; background: var(--l2d-accent-soft); }
.l2d-chip small { margin-left: 2px; opacity: .65; font-size: 9.5px; font-family: var(--l2d-mono); font-weight: 400; }
.l2d-param-scroll { position: relative; flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; margin: 0 -7px 0 0; padding: 1px 7px 4px 0; scrollbar-width: thin; scrollbar-color: var(--l2d-track) transparent; }
.l2d-param-group-title { display: flex; align-items: center; gap: 8px; margin: 10px 1px 5px; color: var(--l2d-faint); font-size: 10px; font-weight: 550; letter-spacing: .04em; }
.l2d-param-group-title:first-child { margin-top: 2px; }
.l2d-param-group-title::after { content: ""; flex: 1; height: 1px; background: var(--l2d-line); }
.l2d-param-row { padding: 8px 10px 7px; margin-bottom: 5px; border-radius: 9px; border: 1px solid transparent; background: var(--l2d-card); transition: background .13s, border-color .13s; }
.l2d-param-row:hover { background: var(--l2d-card-hover); }
.l2d-param-row.is-active { background: var(--l2d-accent-soft); border-color: color-mix(in srgb, var(--l2d-accent) 32%, transparent); }
.l2d-param-top { display: flex; align-items: center; gap: 8px; height: 19px; margin-bottom: 4px; }
.l2d-param-label { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 7px; overflow: hidden; }
.l2d-param-name { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--l2d-ink); font-size: 12px; font-weight: 500; }
.l2d-param-id { flex: 0 4 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--l2d-faint); font-family: var(--l2d-mono); font-size: 9px; font-weight: 400; }
.l2d-param-value { flex: 0 0 auto; min-width: 34px; text-align: right; color: var(--l2d-muted); font-family: var(--l2d-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; }
.l2d-param-row.is-active .l2d-param-value { color: var(--l2d-accent); }
.l2d-param-reset { flex: 0 0 auto; width: 20px; height: 20px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--l2d-faint) !important; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .12s, color .12s, background .12s; }
.l2d-param-row.is-active .l2d-param-reset { opacity: 1; pointer-events: auto; }
.l2d-param-reset:hover { color: var(--l2d-ink) !important; background: var(--l2d-card-hover); }

.l2d-range { --fill: 50%; -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 16px; margin: 0; padding: 0; border: 0; outline: none; background: transparent; cursor: pointer; }
.l2d-range::-webkit-slider-runnable-track { width: 100%; height: 4px; border-radius: 999px; background: linear-gradient(to right, var(--l2d-accent) 0%, var(--l2d-accent) var(--fill), var(--l2d-track) var(--fill), var(--l2d-track) 100%); }
.l2d-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 13px; height: 13px; margin-top: -4.5px; border-radius: 50%; border: 2px solid var(--l2d-accent); background: var(--l2d-panel); box-shadow: none; transition: box-shadow .12s ease; }
.l2d-range:hover::-webkit-slider-thumb { box-shadow: 0 0 0 3px var(--l2d-accent-soft); }
.l2d-range::-moz-range-track { height: 4px; border-radius: 999px; background: var(--l2d-track); }
.l2d-range::-moz-range-progress { height: 4px; border-radius: 999px; background: var(--l2d-accent); }
.l2d-range::-moz-range-thumb { width: 11px; height: 11px; border-radius: 50%; border: 2px solid var(--l2d-accent); background: var(--l2d-panel); }
.l2d-param-tip { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; padding-top: 7px; color: var(--l2d-faint); font-size: 10px; line-height: 1.4; }
.l2d-param-tip .l2d-icon { color: var(--l2d-faint); }
.l2d-params-empty { padding: 26px 16px; text-align: center; color: var(--l2d-muted); font-size: 12px; line-height: 1.6; }

/* ---------- Model resources and appearance ---------- */
.l2d-model-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 9px; }
.l2d-model-card { display: flex; align-items: center; gap: 10px; min-height: 53px; padding: 7px 9px; border-radius: 10px; border: 1px solid transparent; background: var(--l2d-card); cursor: pointer; transition: background .13s, border-color .13s; }
.l2d-model-card:hover { background: var(--l2d-card-hover); }
.l2d-model-card[aria-current="true"] { border-color: color-mix(in srgb, var(--l2d-accent) 50%, transparent); background: var(--l2d-accent-soft); }
.l2d-model-avatar { width: 36px; height: 36px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 8px; background: var(--l2d-card-hover); color: var(--l2d-muted); font-size: 12px; font-weight: 600; font-family: var(--l2d-mono); }
.l2d-model-card[aria-current="true"] .l2d-model-avatar { color: var(--l2d-accent); background: color-mix(in srgb, var(--l2d-accent) 12%, var(--l2d-card)); }
.l2d-model-info { flex: 1; min-width: 0; }
.l2d-model-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.l2d-model-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--l2d-ink); font-size: 12.5px; font-weight: 600; }
.l2d-badge { display: inline-flex; align-items: center; height: 17px; padding: 0 5px; border-radius: 4px; font-size: 9px; font-weight: 550; color: var(--l2d-accent); background: var(--l2d-accent-soft); flex: 0 0 auto; }
.l2d-badge.is-local { color: var(--l2d-muted); background: var(--l2d-card-hover); }
.l2d-model-desc { margin-top: 3px; color: var(--l2d-muted); font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.l2d-model-check { width: 20px; height: 20px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 50%; color: var(--l2d-faint); opacity: .4; }
.l2d-model-card[aria-current="true"] .l2d-model-check { opacity: 1; color: var(--l2d-accent-ink); background: var(--l2d-accent); }
.l2d-model-delete { width: 26px; height: 26px; flex: 0 0 auto; display: grid; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--l2d-faint) !important; cursor: pointer; }
.l2d-model-delete:hover, .l2d-model-delete.is-confirm { color: var(--l2d-danger) !important; background: color-mix(in srgb, var(--l2d-danger) 10%, transparent); }
.l2d-import-btn { display: flex; align-items: center; justify-content: center; gap: 7px; width: 100%; height: 36px; border-radius: 9px; border: 1px solid var(--l2d-line-strong); background: var(--l2d-card); color: var(--l2d-ink) !important; font-size: 12px; font-weight: 550; cursor: pointer; transition: background .13s, border-color .13s; }
.l2d-import-btn .l2d-icon { color: var(--l2d-accent); }
.l2d-import-btn:hover:not(:disabled) { background: var(--l2d-card-hover); border-color: color-mix(in srgb, var(--l2d-accent) 48%, transparent); }
.l2d-import-btn:disabled { opacity: .62; cursor: wait; }
.l2d-import-btn .l2d-spinner { width: 14px; height: 14px; border-width: 1.8px; }
.l2d-import-note { display: flex; align-items: flex-start; gap: 6px; margin: 7px 1px 0; color: var(--l2d-faint); font-size: 10.5px; line-height: 1.55; }
.l2d-import-note .l2d-icon { margin-top: 1px; color: var(--l2d-faint); }
.l2d-import-result { margin-top: 8px; padding: 8px 10px; border-radius: 8px; font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
.l2d-import-result.is-error { color: var(--l2d-danger); background: color-mix(in srgb, var(--l2d-danger) 8%, transparent); border: 1px solid color-mix(in srgb, var(--l2d-danger) 22%, transparent); }
.l2d-import-result.is-success { color: var(--l2d-ink); background: var(--l2d-card); border: 1px solid var(--l2d-line); }
.l2d-import-result.is-pending { color: var(--l2d-muted); background: var(--l2d-card); border: 1px solid var(--l2d-line); }
.l2d-divider { height: 1px; margin: 15px 0 13px; background: var(--l2d-line); }
.l2d-subhead { margin: 0 0 8px; color: var(--l2d-ink); font-size: 12.5px; font-weight: 600; letter-spacing: .005em; }
.l2d-setting { display: grid; grid-template-columns: 72px minmax(0, 1fr) 42px; align-items: center; gap: 9px; min-height: 29px; margin-bottom: 3px; }
.l2d-setting-label { color: var(--l2d-muted); font-size: 11.5px; font-weight: 450; }
.l2d-setting-value { color: var(--l2d-muted); font-family: var(--l2d-mono); font-size: 10.5px; text-align: right; font-variant-numeric: tabular-nums; }
.l2d-toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 6px; padding: 8px 1px 0; }
.l2d-toggle-copy { min-width: 0; }
.l2d-toggle-title { color: var(--l2d-ink); font-size: 11.5px; font-weight: 500; }
.l2d-toggle-desc { margin-top: 2px; color: var(--l2d-faint); font-size: 10.5px; line-height: 1.45; }
.l2d-switch { position: relative; flex: 0 0 auto; width: 36px; height: 20px; padding: 0; border: 0; border-radius: 999px; background: var(--l2d-track); cursor: pointer; transition: background .16s; }
.l2d-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--l2d-muted); transition: transform .18s ease, background .16s; }
.l2d-switch[aria-checked="true"] { background: var(--l2d-accent); }
.l2d-switch[aria-checked="true"]::after { transform: translateX(16px); background: #ffffff; }
.l2d-model-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
.l2d-secondary-btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--l2d-line); background: var(--l2d-card); color: var(--l2d-ink) !important; font-size: 10.5px; font-weight: 500; cursor: pointer; transition: background .13s, border-color .13s; }
.l2d-secondary-btn:hover { background: var(--l2d-card-hover); border-color: var(--l2d-line-strong); }
.l2d-model-runtime { color: var(--l2d-faint); font-family: var(--l2d-mono); font-size: 9.5px; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* ---------- Embedded host settings reuse the same inspector ---------- */
.l2d-embed { display: block; width: 100%; line-height: 1.4; background: transparent; }
.l2d-inspector--embedded { display: flex; justify-content: flex-start; width: 100%; max-width: 460px; padding: 2px 0 4px; }
.l2d-inspector--embedded .l2d-panel { position: relative; left: auto; top: auto; flex: 1 1 auto; width: 100%; max-width: 430px; height: min(594px, calc(100dvh - 48px)); min-height: 430px; opacity: 1; visibility: visible; pointer-events: auto; transform: none; transition: none; box-shadow: none; }
.l2d-inspector--embedded .l2d-head { padding-top: 14px; }
@media (max-height: 560px) {
    .l2d-panel { height: calc(100dvh - 20px); }
    .l2d-head { padding-top: 12px; padding-bottom: 9px; }
    .l2d-footer { min-height: 29px; padding-top: 5px; padding-bottom: 6px; }
}
@media (prefers-reduced-motion: reduce) {
    .l2d-dock, .l2d-panel, .l2d-canvas, .l2d-expr, .l2d-switch::after { transition-duration: .01ms !important; }
    .l2d-spinner, .l2d-skeleton-line::after { animation-duration: 2.4s !important; }
}
`;

// src/overlay.js
var BASE_WIDTH = 340;
var ESTIMATED_ASPECT = 1.075;
function mountOverlay(companion, ctx, container) {
  const view = new OverlayView(companion, ctx, container);
  return () => view.destroy();
}
var OverlayView = class {
  constructor(companion, ctx, container) {
    this.companion = companion;
    this.ctx = ctx;
    this.container = container;
    this.disposed = false;
    this.panelOpen = false;
    this.drag = null;
    this.pointer = null;
    this.resizeRaf = 0;
    this.layoutRaf = 0;
    this.viewport = { width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) };
    this.tone = ctx.getTheme?.()?.isDaylight ? "light" : "dark";
    const width = Math.round(BASE_WIDTH * clamp(Number(companion.config.sizePct) || 100, 50, 160) / 100);
    this.width = width;
    this.height = Math.round(width * ESTIMATED_ASPECT);
    this.x = 0;
    this.y = 0;
    this.style = document.createElement("style");
    this.style.dataset.lite2d = "overlay-style";
    this.style.textContent = STYLES;
    this.root = document.createElement("div");
    this.root.className = "l2d-root";
    this.root.dataset.tone = this.tone;
    this.root.dataset.state = "idle";
    this.root.dataset.open = "false";
    this.root.innerHTML = `
            <div class="l2d-loading" role="status" aria-live="polite"><span class="l2d-spinner"></span><span>\u6B63\u5728\u8F7D\u5165\u6A21\u578B\u2026</span></div>
            <div class="l2d-error" role="alert">
                <div class="l2d-error-head"><span class="l2d-error-badge">${icon("info", 18)}</span><span>\u6A21\u578B\u8F7D\u5165\u5931\u8D25</span></div>
                <p class="l2d-error-msg" data-ref="error-message"></p>
                <div class="l2d-error-actions"><button type="button" class="is-primary" data-action="retry">\u91CD\u8BD5</button><button type="button" data-action="open-model">\u6A21\u578B\u8BBE\u7F6E</button></div>
            </div>
            <div class="l2d-pet" data-panel-open="false" aria-label="lite2d\u770B\u677F\u5A18">
                <canvas class="l2d-canvas" width="340" height="365" aria-label="Live2D \u6A21\u578B"></canvas>
                <div class="l2d-dock" role="toolbar" aria-label="\u6A21\u578B\u5FEB\u6377\u64CD\u4F5C">
                    <span class="l2d-dock-brand"><span class="l2d-dock-dot"></span>lite2d</span>
                    <button type="button" class="l2d-open-btn" data-action="open-settings" aria-haspopup="dialog" aria-expanded="false" title="\u6253\u5F00\u8BBE\u7F6E\uFF08\u4E5F\u53EF\u53F3\u952E\u6A21\u578B\uFF09">${icon("settings", 14, 2)}<span>\u8BBE\u7F6E</span></button>
                </div>
            </div>`;
    container.append(this.style, this.root);
    this.pet = this.root.querySelector(".l2d-pet");
    this.canvas = this.root.querySelector(".l2d-canvas");
    this.gear = this.root.querySelector('[data-action="open-settings"]');
    this.errorMessage = this.root.querySelector('[data-ref="error-message"]');
    this.root.dataset.state = companion.state || "idle";
    this.inspector = createInspector(companion, {
      embedded: false,
      onClose: () => this.closePanel(),
      onLayout: () => this.layoutPanel()
    });
    this.inspector.setTone(this.tone);
    this.pet.append(this.inspector.element);
    this.applyDomSize();
    this.onPointerMove = (event) => {
      if (this.disposed) return;
      if (event.pointerType === "touch") return;
      this.pointer = { x: event.clientX, y: event.clientY };
      if (this.drag && this.drag.pointerId === event.pointerId) {
        this.dragMove(event);
      }
      this.updateGaze();
    };
    this.onPointerUp = (event) => {
      if (this.drag && this.drag.pointerId === event.pointerId) this.endDrag(event);
    };
    this.onPointerCancel = (event) => {
      if (this.drag && this.drag.pointerId === event.pointerId) this.endDrag(event);
    };
    this.onResize = () => {
      if (this.disposed || this.resizeRaf) return;
      this.resizeRaf = requestAnimationFrame(() => {
        this.resizeRaf = 0;
        if (this.disposed) return;
        this.viewport = { width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) };
        if (this.companion.state === "ready" && this.companion.descriptor) {
          this.renderer?.resize(this.width, this.height);
          this.restorePositionFromMemory();
        }
        this.layoutPanel();
        this.updateGaze();
      });
    };
    this.onKeyDown = (event) => {
      if (event.key === "Escape" && this.panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closePanel();
      }
    };
    this.onDocumentPointerDown = (event) => {
      if (this.panelOpen && !event.composedPath().includes(this.root)) this.closePanel();
    };
    this.onContextMenu = (event) => {
      if (this.drag) return;
      event.preventDefault();
      this.openPanel("expressions");
    };
    this.onCanvasPointerDown = (event) => this.beginDrag(event);
    this.onThemeChange = () => {
      this.tone = this.ctx.getTheme?.()?.isDaylight ? "light" : "dark";
      this.root.dataset.tone = this.tone;
      this.inspector.setTone(this.tone);
    };
    this.onRootClick = (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-action]") : null;
      if (!button) return;
      if (button.dataset.action === "open-settings") this.openPanel("expressions");
      else if (button.dataset.action === "retry") void this.companion.retry();
      else if (button.dataset.action === "open-model") this.openPanel("model");
    };
    this.gear.setAttribute("aria-expanded", "false");
    this.canvas.addEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.addEventListener("contextmenu", this.onContextMenu);
    this.canvas.addEventListener("dragstart", (event) => event.preventDefault());
    this.root.addEventListener("click", this.onRootClick);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("pointerup", this.onPointerUp, { passive: true });
    window.addEventListener("pointercancel", this.onPointerCancel, { passive: true });
    window.addEventListener("resize", this.onResize, { passive: true });
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("pointerdown", this.onDocumentPointerDown, true);
    this.unsubscribeCompanion = companion.on((reason, detail) => this.onCompanion(reason, detail));
    this.unsubscribeContext = ctx.onChange?.(() => this.onThemeChange()) || null;
    this.root.dataset.state = companion.state || "idle";
    this.handleCompanionState();
    void this.boot();
  }
  get renderer() {
    return this.companion.renderer;
  }
  applyDomSize() {
    this.pet.style.width = `${this.width}px`;
    this.pet.style.height = `${this.height}px`;
    this.pet.style.left = `${this.x}px`;
    this.pet.style.top = `${this.y}px`;
  }
  async boot() {
    try {
      await this.companion.attachRenderer(this.canvas);
      if (this.disposed) {
        this.companion.detachRenderer(this.canvas);
        return;
      }
      this.handleCompanionState();
    } catch (error) {
      if (this.disposed) return;
      this.root.dataset.state = "error";
      this.errorMessage.textContent = String(error?.message || error);
    }
  }
  onCompanion(reason, detail) {
    if (this.disposed) return;
    if (reason === "state") {
      this.handleCompanionState();
    } else if (reason === "config") {
      const previous = detail?.previous;
      const current = detail?.current || this.companion.config;
      if (previous?.sizePct !== current.sizePct && this.companion.state === "ready" && this.companion.descriptor) {
        this.applyGeometry();
      }
      this.root.style.setProperty("--l2d-opacity", String(clamp((Number(current.opacityPct) || 100) / 100, 0.35, 1)));
      if (!current.followMouse) this.renderer?.setGaze(0, 0);
      else this.updateGaze();
    } else if (reason === "position") {
      this.restorePositionFromMemory();
      this.layoutPanel();
      this.updateGaze();
    }
  }
  handleCompanionState() {
    const state = this.companion.state || "idle";
    this.root.dataset.state = state;
    if (state === "error") {
      this.errorMessage.textContent = this.companion.error || "\u672A\u77E5\u9519\u8BEF";
      return;
    }
    if (state === "ready" && this.companion.descriptor) {
      this.applyGeometry();
      this.updateGaze();
    }
  }
  applyGeometry() {
    const descriptor = this.companion.descriptor;
    const renderer = this.renderer;
    if (!descriptor || !renderer) return;
    const config = this.companion.config;
    const width = Math.max(80, Math.round(BASE_WIDTH * clamp(config.sizePct, 50, 160) / 100));
    const height = Math.max(60, Math.round(width * descriptor.bounds.height / descriptor.bounds.width));
    this.width = width;
    this.height = height;
    renderer.resize(width, height);
    this.root.style.setProperty("--l2d-opacity", String(clamp(config.opacityPct / 100, 0.35, 1)));
    this.restorePositionFromMemory();
    this.layoutPanel();
    this.updateGaze();
  }
  restorePositionFromMemory() {
    this.viewport = { width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) };
    const position = restorePosition(this.companion.workspace.position, this.viewport, this.width, this.height);
    this.x = position.x;
    this.y = position.y;
    this.applyDomSize();
  }
  updateGaze() {
    const renderer = this.renderer;
    const descriptor = this.companion.descriptor;
    if (!renderer || !descriptor || this.companion.state !== "ready") return;
    if (!this.companion.config.followMouse || !this.pointer) {
      renderer.setGaze(0, 0);
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const anchor = descriptor.gazeAnchor || { x: 0.5, y: 0.4 };
    const vector = gazeVector(
      this.pointer.x,
      this.pointer.y,
      rect.left + rect.width * anchor.x,
      rect.top + rect.height * anchor.y,
      this.viewport
    );
    renderer.setGaze(vector.x, vector.y);
  }
  beginDrag(event) {
    if (event.button !== 0 || this.companion.state !== "ready" || this.disposed) return;
    if (event.target instanceof Element && event.target.closest(".l2d-panel, .l2d-dock")) return;
    event.preventDefault();
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: this.x,
      originY: this.y,
      moved: false
    };
    try {
      this.canvas.setPointerCapture?.(event.pointerId);
    } catch {
    }
    this.pet.classList.add("is-dragging");
    this.root.dataset.dragging = "true";
  }
  dragMove(event) {
    const drag = this.drag;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    const next = clampPosition({ x: drag.originX + dx, y: drag.originY + dy }, { width: window.innerWidth, height: window.innerHeight }, this.width, this.height);
    this.x = next.x;
    this.y = next.y;
    this.pet.style.left = `${this.x}px`;
    this.pet.style.top = `${this.y}px`;
    this.viewport = { width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) };
    this.layoutPanel();
    this.updateGaze();
  }
  endDrag(event) {
    const drag = this.drag;
    if (!drag) return;
    try {
      this.canvas.releasePointerCapture?.(drag.pointerId);
    } catch {
    }
    this.drag = null;
    this.pet.classList.remove("is-dragging");
    delete this.root.dataset.dragging;
    if (drag.moved) {
      const encoded = encodePosition({ x: this.x, y: this.y }, { width: window.innerWidth, height: window.innerHeight }, this.width, this.height);
      this.companion.rememberPosition(encoded);
    }
    this.updateGaze();
  }
  openPanel(tab = "expressions") {
    if (this.disposed) return;
    this.panelOpen = true;
    this.pet.dataset.panelOpen = "true";
    this.root.dataset.open = "true";
    this.gear.setAttribute("aria-expanded", "true");
    this.inspector.setTone(this.tone);
    this.inspector.setTab(tab);
    this.layoutPanel();
    if (this.layoutRaf) cancelAnimationFrame(this.layoutRaf);
    this.layoutRaf = requestAnimationFrame(() => {
      this.layoutRaf = 0;
      this.layoutPanel();
    });
  }
  closePanel() {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.pet.dataset.panelOpen = "false";
    this.root.dataset.open = "false";
    this.gear.setAttribute("aria-expanded", "false");
    if (this.layoutRaf) {
      cancelAnimationFrame(this.layoutRaf);
      this.layoutRaf = 0;
    }
  }
  layoutPanel() {
    if (!this.panelOpen || this.disposed || !this.inspector) return;
    const panel = this.inspector.element;
    if (!panel || !panel.isConnected) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const panelWidth = panel.offsetWidth || 392;
    const panelHeight = panel.offsetHeight || 594;
    const maxLeft = Math.max(margin, vw - panelWidth - margin);
    const maxTop = Math.max(margin, vh - panelHeight - margin);
    const gap = 14;
    const leftSpace = this.x - gap - margin;
    const rightSpace = vw - (this.x + this.width) - gap - margin;
    let left;
    if (leftSpace >= panelWidth) {
      left = this.x - gap - panelWidth;
    } else if (rightSpace >= panelWidth) {
      left = this.x + this.width + gap;
    } else if (leftSpace >= rightSpace) {
      left = Math.max(margin, this.x - gap - panelWidth);
    } else {
      left = Math.min(maxLeft, this.x + this.width + gap);
    }
    left = clamp(left, margin, maxLeft);
    const top = clamp(this.y + this.height - panelHeight - 3, margin, maxTop);
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeCompanion?.();
    this.unsubscribeContext?.();
    this.canvas.removeEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
    this.root.removeEventListener("click", this.onRootClick);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerCancel);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    if (this.layoutRaf) cancelAnimationFrame(this.layoutRaf);
    this.inspector?.destroy();
    this.companion.detachRenderer(this.canvas);
    this.style.remove();
    this.root.remove();
  }
};

// src/main.js
var label = (zh, en) => ({ "zh-CN": zh, en, "zh-TW": zh });
function mountSettingsPanel(container, ctx, companion) {
  const style = document.createElement("style");
  style.dataset.lite2d = "embedded-style";
  style.textContent = STYLES;
  const wrapper = document.createElement("div");
  wrapper.className = "l2d-embed";
  const inspector = createInspector(companion, { embedded: true });
  const applyTone = () => inspector.setTone(ctx.getTheme?.()?.isDaylight ? "light" : "dark");
  applyTone();
  wrapper.append(inspector.element);
  container.append(style, wrapper);
  const offTheme = typeof ctx.onChange === "function" ? ctx.onChange(applyTone) : null;
  return () => {
    offTheme?.();
    inspector.destroy();
    style.remove();
    wrapper.remove();
  };
}
async function activate(folium) {
  if (folium.env?.context === "export") return;
  let companion = null;
  const section = folium.registries.settingsSections.register({
    id: "companion",
    label: label("lite2d\u770B\u677F\u5A18", "lite2d Companion"),
    description: label(
      "\u901A\u7528 Live2D \u6A21\u578B\u52A0\u8F7D\u5668\u3002\u542F\u52A8\u540E\u663E\u793A\u5728\u53F3\u4E0B\u89D2\uFF1A\u60AC\u505C\u663E\u793A\u8BBE\u7F6E\u5165\u53E3\uFF0C\u53EF\u5207\u6362\u8868\u60C5\u3001\u8C03\u6574\u53C2\u6570\u3001\u5BFC\u5165\u672C\u5730\u6A21\u578B\u6587\u4EF6\u5939\uFF1B\u6309\u4F4F\u6A21\u578B\u53EF\u62D6\u52A8\u3002\u5185\u7F6E\u9884\u8BBE\u7531\u63D0\u4F9B\u7684\u300C\u9EA6\u9EA6\u300D\u6A21\u578B\u6587\u4EF6\u7EC4\u6210\u3002",
      "A general-purpose Live2D model loader. Hover the model to open settings, switch expressions, tune parameters, or import a local model folder. Drag to reposition. The supplied \u9EA6\u9EA6 model is bundled as the default preset."
    ),
    settings: [
      {
        key: "modelId",
        type: "text",
        label: label("\u6A21\u578B\u8D44\u6E90", "Model resource"),
        description: label("\u5F53\u524D\u4F7F\u7528\u7684\u6A21\u578B\u3002\u7531\u4E0B\u65B9\u7684\u53EF\u89C6\u5316\u9762\u677F\u9009\u62E9\u5185\u7F6E\u9884\u8BBE\u6216\u672C\u5730\u5BFC\u5165\u7684\u8D44\u6E90\u3002", "Active resource, selected in the visual panel below."),
        defaultValue: PRESET_ID,
        placeholder: PRESET_ID
      },
      {
        key: "sizePct",
        type: "number",
        label: label("\u663E\u793A\u5927\u5C0F", "Size"),
        description: label("\u767E\u5206\u4E4B\u767E\u65F6\u7EA6 340 \u50CF\u7D20\u5BBD\u3002", "At 100% the character is about 340 CSS pixels wide."),
        defaultValue: 100,
        min: 50,
        max: 160,
        step: 1
      },
      {
        key: "opacityPct",
        type: "number",
        label: label("\u4E0D\u900F\u660E\u5EA6", "Opacity"),
        defaultValue: 100,
        min: 35,
        max: 100,
        step: 1
      },
      {
        key: "followMouse",
        type: "boolean",
        label: label("\u9F20\u6807\u8DDF\u968F", "Follow pointer"),
        description: label("\u8BA9\u773C\u775B\u548C\u5934\u90E8\u6301\u7EED\u671D\u9F20\u6807\u6240\u5728\u65B9\u5411\u8F6C\u52A8\u3002", "Keeps the eyes and head turned toward the pointer."),
        defaultValue: true
      }
    ],
    settingsPanel: (container, ctx) => mountSettingsPanel(container, ctx, companion)
  });
  companion = new Companion(folium, section);
  await companion.init();
  const layer = folium.registries.stageLayers.register({
    id: "pet",
    slot: "app.overlay",
    order: 620,
    interactive: false,
    mount: (container, ctx) => mountOverlay(companion, ctx, container)
  });
  folium.log.info("[lite2d] \u5DF2\u52A0\u8F7D\uFF1B\u5185\u7F6E\u9884\u8BBE\uFF1A\u9EA6\u9EA6\u3002");
  return async () => {
    try {
      layer.unregister();
    } catch {
    }
    await companion.dispose();
  };
}
export {
  activate as default
};

import { createSettingsBackup, parseSettingsBackup } from "../lib/settings-transfer.js";
import { buildBiliVideoUrl } from "../lib/transcript-util.js";

export const STORAGE_PREFIX = "bili-digest:userscript:v1:";
const CHANGE_KEY = `${STORAGE_PREFIX}__changes`;
const DATA_KEYS = /^(?:settings|theme|videoHistory|contentDisplayConfig|(?:notes|transcript|asr_transcript|active_track|translation|digest|chat):[^\r\n]+)$/;
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

/** 每个业务键独立保存；不把 API Key 放进网站 localStorage 或页面全局对象。 */
export function createUserscriptStorage(gm) {
  const listeners = new Set();
  const known = new Map();
  let cachedBytes = 0;
  const forget = key => {
    const previous = known.get(key);
    if (previous) cachedBytes -= previous.bytes;
    known.delete(key);
  };
  const remember = (key, value) => {
    forget(key);
    if (key.startsWith("__") || value === undefined) return;
    const json = JSON.stringify(value);
    const bytes = json.length * 2;
    if (bytes > 128 * 1024) return;
    known.set(key, { json, bytes });
    cachedBytes += bytes;
    while (known.size > 32 || cachedBytes > 1024 * 1024) forget(known.keys().next().value);
  };
  const notify = (changes, remote = false) => {
    for (const listener of listeners) listener(clone(changes), "local", remote);
  };
  const read = (key, cache = true) => {
    const value = gm.getValue(STORAGE_PREFIX + key, undefined);
    if (cache) remember(key, value);
    return clone(value);
  };
  const keys = () => gm.listValues().filter(key => key.startsWith(STORAGE_PREFIX) && key !== CHANGE_KEY)
    .map(key => key.slice(STORAGE_PREFIX.length)).filter(key => !key.startsWith("__"));
  const publish = changes => {
    notify(changes);
    gm.setValue(CHANGE_KEY, { keys: Object.keys(changes), revision: crypto.randomUUID() });
  };
  const changeListenerId = gm.addValueChangeListener(CHANGE_KEY, (_key, _old, signal, remote) => {
    if (!remote || !Array.isArray(signal?.keys)) return;
    const changes = {};
    for (const key of signal.keys) {
      if (typeof key !== "string" || key.startsWith("__")) continue;
      const oldValue = known.has(key) ? JSON.parse(known.get(key).json) : undefined;
      const newValue = read(key);
      changes[key] = { oldValue, newValue };
    }
    notify(changes, true);
  });
  return {
    onChanged: {
      addListener: listener => listeners.add(listener),
      removeListener: listener => listeners.delete(listener),
    },
    local: {
      async get(query = null) {
        const requested = query === null ? keys() : typeof query === "string" ? [query]
          : Array.isArray(query) ? query : Object.keys(query);
        const result = {};
        for (const key of requested) {
          const value = read(key, query !== null);
          if (value !== undefined) result[key] = value;
          else if (query && !Array.isArray(query) && typeof query === "object") result[key] = clone(query[key]);
        }
        return result;
      },
      async set(values) {
        const changes = {};
        for (const [key, value] of Object.entries(values)) {
          const oldValue = read(key);
          if (JSON.stringify(oldValue) === JSON.stringify(value)) continue;
          gm.setValue(STORAGE_PREFIX + key, clone(value));
          remember(key, value);
          changes[key] = { oldValue, newValue: clone(value) };
        }
        if (Object.keys(changes).length) publish(changes);
      },
      async remove(query) {
        const changes = {};
        for (const key of Array.isArray(query) ? query : [query]) {
          const oldValue = read(key);
          gm.deleteValue(STORAGE_PREFIX + key);
          forget(key);
          changes[key] = { oldValue, newValue: undefined };
        }
        if (Object.keys(changes).length) publish(changes);
      },
    },
    dispose() {
      gm.removeValueChangeListener(changeListenerId);
      listeners.clear();
      known.clear();
      cachedBytes = 0;
    },
    cacheStats() { return { entries: known.size, bytes: cachedBytes }; },
  };
}

export function createDataBackup(values, { includeApiKeys = false } = {}) {
  const data = Object.fromEntries(Object.entries(clone(values)).filter(([key]) => DATA_KEYS.test(key)));
  if (data.settings) data.settings = JSON.parse(createSettingsBackup(data.settings, { includeApiKey: includeApiKeys })).settings;
  return {
    format: "bili-digest-userscript-data", version: 1,
    exportedAt: new Date().toISOString(), includesApiKeys: includeApiKeys, data,
  };
}

export function parseDataBackup(text) {
  const payload = JSON.parse(text);
  if (payload?.format !== "bili-digest-userscript-data" || payload.version !== 1 ||
    !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    throw new Error("不是有效的哔哩精读完整数据备份");
  }
  const data = {};
  for (const [key, value] of Object.entries(payload.data)) {
    if (!DATA_KEYS.test(key)) throw new Error(`备份含有不支持的数据项：${key.slice(0, 80)}`);
    if (key === "settings") {
      assertRecord(value, key);
      data.settings = parseSettingsBackup(createSettingsBackup(value, { includeApiKey: true })).settings;
    } else if (key === "theme") {
      if (!["dark", "light"].includes(value)) throw new Error("备份主题值无效");
      data[key] = value;
    } else if ((key.startsWith("notes:") || key === "videoHistory" || key.startsWith("chat:")) && !Array.isArray(value)) {
      throw new Error(`备份列表格式无效：${key}`);
    } else {
      data[key] = validateDataValue(key, value);
    }
  }
  const includesApiKeys =
    Object.hasOwn(data.settings || {}, "aiApiKey") ||
    Object.hasOwn(data.settings || {}, "asrGroqApiKey") ||
    Object.hasOwn(data.settings || {}, "webSearchApiKey");
  return { data, includesApiKeys };
}

function assertRecord(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`备份对象格式无效：${label}`);
}

function safeNumber(value, label, fallback = 0) {
  const number = value === undefined || value === null ? fallback :
    typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(number) || number < 0 || number > Number.MAX_SAFE_INTEGER) throw new Error(`备份数值无效：${label}`);
  return number;
}

function safeText(value, label, fallback = "") {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string") throw new Error(`备份文本格式无效：${label}`);
  return value;
}

function validateDataValue(key, value) {
  const [type, videoId] = key.split(":");
  if (type === "contentDisplayConfig") {
    assertRecord(value, key);
    return { showMarkButton: value.showMarkButton !== false,
      videoActionButtonSize: Math.min(80, Math.max(36, safeNumber(value.videoActionButtonSize, key, 44))) };
  }
  if (type !== "videoHistory" && !/^BV[0-9A-Za-z]{10}$/.test(videoId)) throw new Error(`备份视频标识无效：${key}`);
  if (type === "notes") {
    return value.map(note => {
      assertRecord(note, key);
      if (typeof note.id !== "string" || !note.id || note.id.length > 200) throw new Error("备份含有无效笔记标识");
      if (note.videoId && note.videoId !== videoId) throw new Error("备份笔记与视频标识不匹配");
      const timestamp = safeNumber(note.timestamp, "笔记时间");
      const page = Math.max(1, Math.floor(safeNumber(note.page, "笔记分 P", 1)));
      return { ...note, videoId, timestamp, page, text: safeText(note.text, "笔记正文"),
        videoTitle: safeText(note.videoTitle, "笔记标题"), author: safeText(note.author, "笔记作者"),
        createdAt: safeNumber(note.createdAt, "笔记创建时间"), updatedAt: safeNumber(note.updatedAt, "笔记修改时间"),
        url: buildBiliVideoUrl(videoId, page, timestamp) };
    });
  }
  if (type === "videoHistory") {
    return value.map(item => {
      assertRecord(item, key);
      if (!/^BV[0-9A-Za-z]{10}$/.test(item.bvid)) throw new Error("备份历史视频标识无效");
      const result = { ...item };
      for (const field of ["cid", "aid", "page", "currentTime", "duration", "authorMid", "lastVisitedAt"]) {
        if (item[field] !== undefined) result[field] = safeNumber(item[field], `历史 ${field}`);
      }
      return result;
    });
  }
  if (type === "chat") {
    return value.map(message => {
      assertRecord(message, key);
      if (!["user", "assistant"].includes(message.role)) throw new Error("备份对话角色无效");
      return { ...message, content: safeText(message.content, "对话正文") };
    });
  }
  if (type === "active_track") return safeText(value, key);
  assertRecord(value, key);
  const result = { ...value };
  if (value.fetchedAt !== undefined) result.fetchedAt = safeNumber(value.fetchedAt, key);
  if (["transcript", "asr_transcript"].includes(type)) {
    if (!Array.isArray(value.segments)) throw new Error("备份字幕列表无效");
    result.segments = value.segments.map(segment => {
      assertRecord(segment, key);
      const from = safeNumber(segment.from, "字幕开始时间");
      const to = safeNumber(segment.to, "字幕结束时间");
      if (to < from) throw new Error("备份字幕结束时间早于开始时间");
      return { ...segment, from, to, content: safeText(segment.content, "字幕正文") };
    });
  } else if (type === "digest") {
    for (const list of ["chapters", "keyQuotes"]) {
      if (value[list] === undefined) continue;
      if (!Array.isArray(value[list])) throw new Error(`备份概览 ${list} 列表无效`);
      result[list] = value[list].map(item => { assertRecord(item, key); return { ...item, time: safeNumber(item.time, "概览时间") }; });
    }
  } else if (type === "translation") {
    if (!Array.isArray(value.texts) || value.texts.some(text => typeof text !== "string")) throw new Error("备份翻译列表无效");
  }
  return result;
}

/** 先写回数据再移除多余项；写入失败时补偿回原状态，保留独立回退快照。 */
export async function applyDataSafely(local, next, updateSettings) {
  const current = Object.fromEntries(Object.entries(await local.get(null)).filter(([key]) => DATA_KEYS.test(key)));
  const apply = async values => {
    const writes = { ...values };
    const expected = new Set(Object.keys(values));
    if (writes.settings && updateSettings) {
      await updateSettings(writes.settings);
      delete writes.settings;
      delete writes.contentDisplayConfig;
      expected.add("contentDisplayConfig");
    }
    await local.set(writes);
    const all = await local.get(null);
    await local.remove(Object.keys(all).filter(key => DATA_KEYS.test(key) && !expected.has(key)));
  };
  try { await apply(next); }
  catch (error) {
    try { await apply(current); }
    catch { throw new Error(`写入失败，自动回退也未完成；恢复前快照仍保留，请重试：${error.message}`); }
    throw new Error(`写入失败，已自动回退原数据：${error.message}`);
  }
}

/** 合并笔记和历史，防止恢复旧备份时丢掉当前记录。 */
export function mergeRestoredData(current, restored) {
  const merged = { ...clone(restored) };
  for (const [key, value] of Object.entries(merged)) {
    if (key === "settings") merged.settings = { ...current.settings, ...value };
    else if (key.startsWith("notes:")) {
      const notes = new Map((current[key] || []).map(note => [note.id, note]));
      for (const note of value) {
        if (!note || typeof note.id !== "string" || !note.id) throw new Error("备份含有无效笔记标识");
        const saved = notes.get(note.id);
        if (!saved || (note.updatedAt || note.createdAt || 0) >= (saved.updatedAt || saved.createdAt || 0)) notes.set(note.id, note);
      }
      merged[key] = [...notes.values()];
    } else if (key === "videoHistory") {
      const items = new Map();
      for (const item of [...(current.videoHistory || []), ...value]) {
        if (!item || typeof item.bvid !== "string") continue;
        const identity = `${item.bvid}:${item.page || 1}`;
        if ((item.lastVisitedAt || 0) >= (items.get(identity)?.lastVisitedAt || 0)) items.set(identity, item);
      }
      merged.videoHistory = [...items.values()].sort((a, b) => (b.lastVisitedAt || 0) - (a.lastVisitedAt || 0)).slice(0, 50);
    }
  }
  return merged;
}

import { createSettingsBackup, parseSettingsBackup } from "../lib/settings-transfer.js";

export const STORAGE_PREFIX = "bili-digest:userscript:v1:";
const CHANGE_KEY = `${STORAGE_PREFIX}__changes`;
const DATA_KEYS = /^(?:settings|theme|videoHistory|contentDisplayConfig|(?:notes|transcript|asr_transcript|active_track|translation|digest|chat):[^\r\n]+)$/;
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

/** 每个业务键独立保存；不把 API Key 放进网站 localStorage 或页面全局对象。 */
export function createUserscriptStorage(gm) {
  const listeners = new Set();
  const known = new Map();
  const notify = (changes, remote = false) => {
    for (const listener of listeners) listener(clone(changes), "local", remote);
  };
  const read = key => {
    const value = gm.getValue(STORAGE_PREFIX + key, undefined);
    known.set(key, clone(value));
    return clone(value);
  };
  const keys = () => gm.listValues().filter(key => key.startsWith(STORAGE_PREFIX) && key !== CHANGE_KEY)
    .map(key => key.slice(STORAGE_PREFIX.length));
  const publish = changes => {
    notify(changes);
    gm.setValue(CHANGE_KEY, { keys: Object.keys(changes), revision: crypto.randomUUID() });
  };
  const changeListenerId = gm.addValueChangeListener(CHANGE_KEY, (_key, _old, signal, remote) => {
    if (!remote || !Array.isArray(signal?.keys)) return;
    const changes = {};
    for (const key of signal.keys) {
      if (typeof key !== "string" || key.startsWith("__")) continue;
      const oldValue = known.get(key);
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
          const value = read(key);
          if (value !== undefined) result[key] = value;
          else if (query && !Array.isArray(query) && typeof query === "object") result[key] = clone(query[key]);
        }
        return result;
      },
      async set(values) {
        const changes = {};
        for (const [key, value] of Object.entries(values)) {
          const oldValue = read(key);
          gm.setValue(STORAGE_PREFIX + key, clone(value));
          known.set(key, clone(value));
          changes[key] = { oldValue, newValue: clone(value) };
        }
        if (Object.keys(changes).length) publish(changes);
      },
      async remove(query) {
        const changes = {};
        for (const key of Array.isArray(query) ? query : [query]) {
          const oldValue = read(key);
          gm.deleteValue(STORAGE_PREFIX + key);
          known.delete(key);
          changes[key] = { oldValue, newValue: undefined };
        }
        if (Object.keys(changes).length) publish(changes);
      },
    },
    dispose() {
      gm.removeValueChangeListener(changeListenerId);
      listeners.clear();
    },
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
      data.settings = parseSettingsBackup(createSettingsBackup(value, { includeApiKey: true })).settings;
    } else if (key === "theme") {
      if (!["dark", "light"].includes(value)) throw new Error("备份主题值无效");
      data[key] = value;
    } else if ((key.startsWith("notes:") || key === "videoHistory" || key.startsWith("chat:")) && !Array.isArray(value)) {
      throw new Error(`备份列表格式无效：${key}`);
    } else {
      data[key] = value;
    }
  }
  const includesApiKeys = Boolean(data.settings?.aiApiKey || data.settings?.asrGroqApiKey);
  return { data, includesApiKeys };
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

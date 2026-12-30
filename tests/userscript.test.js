import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { createUserscriptStorage, createDataBackup, parseDataBackup, mergeRestoredData, applyDataSafely, STORAGE_PREFIX } from "../userscript/storage.js";
import { createUserscriptFetch, RESOURCE_PREFIX } from "../userscript/network.js";
import { createChromeBridge } from "../userscript/bridge.js";
import { downloadBiliAudio } from "../background.js";
import { buildUserscript, USERSCRIPT_VERSION } from "../scripts/build-userscript.mjs";

const copy = value => value === undefined ? undefined : structuredClone(value);
function gmFixture() {
  const values = new Map([["unrelated-script", "must stay"]]);
  const listeners = new Map();
  let counter = 0;
  const instance = role => ({
    getValue(key, fallback) { return copy(values.has(key) ? values.get(key) : fallback); },
    setValue(key, value) {
      const old = copy(values.get(key));
      values.set(key, copy(value));
      for (const listener of listeners.values()) if (listener.key === key) listener.callback(key, old, copy(value), listener.role !== role);
    },
    deleteValue(key) { values.delete(key); },
    listValues() { return [...values.keys()]; },
    addValueChangeListener(key, callback) { const id = ++counter; listeners.set(id, { key, callback, role }); return id; },
    removeValueChangeListener(id) { listeners.delete(id); },
  });
  return { values, instance };
}

test("油猴存储与网站/其他脚本隔离，兼容 Chrome get/set/remove", async () => {
  const fixture = gmFixture();
  const storage = createUserscriptStorage(fixture.instance("tab1"));
  const source = { settings: { aiApiKey: "fixture" }, "notes:BV1xx411c7mD": [{ id: "n1", text: "笔记" }] };
  await storage.local.set(source);
  source.settings.aiApiKey = "mutated";
  assert.equal((await storage.local.get("settings")).settings.aiApiKey, "fixture");
  const read = await storage.local.get(null);
  assert.equal(read["unrelated-script"], undefined);
  assert.equal(read.__changes, undefined);
  assert.deepEqual(await storage.local.get({ absent: "default" }), { absent: "default" });
  await storage.local.remove("settings");
  assert.deepEqual(await storage.local.get("settings"), {});
  assert.equal(fixture.values.get("unrelated-script"), "must stay");
  storage.dispose();
});

test("跨标签页存储通知能够发现新笔记键和删除，无整库覆盖", async () => {
  const fixture = gmFixture();
  const a = createUserscriptStorage(fixture.instance("a"));
  const b = createUserscriptStorage(fixture.instance("b"));
  const changes = [];
  b.onChanged.addListener((data, area, remote) => changes.push({ data, area, remote }));
  await a.local.set({ "notes:BV1xx411c7mD": [{ id: "n" }] });
  assert.equal(changes[0].remote, true);
  assert.equal(changes[0].area, "local");
  assert.equal(changes[0].data["notes:BV1xx411c7mD"].newValue[0].id, "n");
  await b.local.set({ "notes:BV1Q541167Qg": [{ id: "b" }] });
  await a.local.remove("notes:BV1xx411c7mD");
  assert.equal(changes.at(-1).data["notes:BV1xx411c7mD"].newValue, undefined);
  assert.equal((await a.local.get("notes:BV1Q541167Qg"))["notes:BV1Q541167Qg"][0].id, "b");
  a.dispose(); b.dispose();
});

test("完整备份默认排除密钥和内部快照，显式包含密钥也能恢复", () => {
  const values = { settings: { aiApiKey: "fixture-ai", asrGroqApiKey: "fixture-asr", aiModel: "m", thinkingLevel: "high" },
    theme: "dark", videoHistory: [], "notes:BV1xx411c7mD": [{ id: "n", text: "笔记" }], __restoreBackup: { secret: "hidden" } };
  const safe = createDataBackup(values);
  assert.ok(!JSON.stringify(safe).includes("fixture-ai"));
  assert.ok(!JSON.stringify(safe).includes("fixture-asr"));
  assert.equal(safe.data.__restoreBackup, undefined);
  assert.equal(parseDataBackup(JSON.stringify(safe)).includesApiKeys, false);
  const full = parseDataBackup(JSON.stringify(createDataBackup(values, { includeApiKeys: true })));
  assert.equal(full.data.settings.aiApiKey, "fixture-ai");
  assert.equal(full.includesApiKeys, true);
  assert.equal(full.data["notes:BV1xx411c7mD"][0].text, "笔记");
});

test("恢复合并笔记与历史，保留无密钥备份下的当前密钥和较新笔记", () => {
  const current = { settings: { aiApiKey: "keep" }, "notes:BV1xx411c7mD": [{ id: "same", text: "new", updatedAt: 10 }, { id: "current" }],
    videoHistory: [{ bvid: "BV1xx411c7mD", page: 1, lastVisitedAt: 10 }] };
  const imported = { settings: { aiModel: "new-model" }, "notes:BV1xx411c7mD": [{ id: "same", text: "old", updatedAt: 5 }, { id: "imported" }],
    videoHistory: [{ bvid: "BV1xx411c7mD", page: 1, lastVisitedAt: 5 }, { bvid: "BV1xx411c7mD", page: 2, lastVisitedAt: 6 }] };
  const merged = mergeRestoredData(current, imported);
  assert.equal(merged.settings.aiApiKey, "keep");
  assert.equal(merged["notes:BV1xx411c7mD"].length, 3);
  assert.equal(merged["notes:BV1xx411c7mD"][0].text, "new");
  assert.equal(merged.videoHistory.length, 2);
  assert.equal(merged.videoHistory[0].lastVisitedAt, 10);
});

test("无效/未知完整备份数据不会导入内部键", () => {
  assert.throws(() => parseDataBackup("{}"), /不是有效/);
  assert.throws(() => parseDataBackup(JSON.stringify({ format: "bili-digest-userscript-data", version: 1, data: { __restoreBackup: {} } })), /不支持/);
  assert.throws(() => parseDataBackup(JSON.stringify({ format: "bili-digest-userscript-data", version: 1, data: { videoHistory: {} } })), /列表格式/);
});

function gmLoaded(response, inspect = () => {}) {
  return options => {
    inspect(options);
    queueMicrotask(() => options.onload(response));
    return { abort() { options.onabort(); } };
  };
}

test("内嵌提示词不产生网络请求，缺失资源明确 404", async () => {
  const fetch = createUserscriptFetch(() => { throw new Error("不能联网"); }, { "prompts/chat.md": "fixture prompt" });
  assert.equal(await (await fetch(RESOURCE_PREFIX + "prompts/chat.md")).text(), "fixture prompt");
  assert.equal((await fetch(RESOURCE_PREFIX + "missing")).status, 404);
});

test("AI 请求通过 GM 跨域、禁用 cookie，保留授权头和 JSON", async () => {
  const fetch = createUserscriptFetch(gmLoaded({ status: 200, responseHeaders: "Content-Type: application/json\r\nX-Extra: yes", response: new TextEncoder().encode('{"data":[]}').buffer }, options => {
    assert.equal(options.anonymous, true);
    assert.equal(options.responseType, "arraybuffer");
    assert.equal(options.headers.authorization, "Bearer fixture");
    assert.equal(options.data, '{"model":"m"}');
  }));
  const response = await fetch("https://api.example.com/v1", { method: "POST", headers: { Authorization: "Bearer fixture" }, body: '{"model":"m"}' });
  assert.equal(response.headers.get("x-extra"), "yes");
  assert.deepEqual(await response.json(), { data: [] });
});

test("B站字幕/音轨请求携带浏览器 cookie、Referer 和语言头", async () => {
  const fetch = createUserscriptFetch(gmLoaded({ status: 200, response: new Uint8Array([1, 2, 3]).buffer }, options => {
    assert.equal(options.anonymous, false);
    assert.equal(options.headers.referer, "https://www.bilibili.com/");
    assert.match(options.headers["accept-language"], /zh-CN/);
    assert.equal(options.headers["cache-control"], "no-cache");
    assert.equal(options.fetch, false);
  }));
  assert.equal((await (await fetch("https://fixture.bilivideo.com/audio")).blob()).size, 3);
});

test("B站 GM 请求覆盖同名头而非重复传出，CN 媒体也使用 XHR", async () => {
  const fetch = createUserscriptFetch(gmLoaded({ status: 200, response: new Uint8Array([255, 0, 128]).buffer }, options => {
    assert.equal(options.fetch, false);
    assert.equal(options.anonymous, false);
    assert.equal(options.responseType, "arraybuffer");
    assert.equal(options.headers.referer, "https://www.bilibili.com/");
    assert.equal(options.headers["cache-control"], "no-cache");
    assert.equal(options.headers.pragma, "no-cache");
    assert.match(options.headers["accept-language"], /^zh-CN/);
    const names = Object.keys(options.headers).map(name => name.toLowerCase());
    assert.equal(names.length, new Set(names).size);
  }));
  const response = await fetch("https://fixture.bilivideo.cn/audio", { headers: {
    referer: "https://wrong.example/", "Cache-Control": "max-age=600", Pragma: "cache", "Accept-Language": "en-US",
  } });
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([255, 0, 128]));
});

test("油猴实际下载函数通过 GM 从 403 主音轨切换 CN 备用音轨且保留二进制", async () => {
  const urls = [];
  const payload = new Uint8Array([0, 255, 128, 1]);
  const fetchImpl = createUserscriptFetch(options => {
    urls.push(options.url);
    assert.equal(options.headers.referer, "https://www.bilibili.com/");
    assert.equal(options.fetch, false);
    queueMicrotask(() => options.onload({
      status: urls.length === 1 ? 403 : 200,
      responseHeaders: "Content-Type: audio/mp4",
      response: urls.length === 1 ? new ArrayBuffer(0) : payload.buffer,
    }));
    return { abort() {} };
  });
  const audio = await downloadBiliAudio({ baseUrl: "https://primary.bilivideo.com/audio",
    backupUrl: ["https://backup.bilivideo.cn/audio"], mimeType: "audio/mp4" }, { fetchImpl, chromeApi: { runtime: {} } });
  assert.deepEqual(urls, ["https://primary.bilivideo.com/audio", "https://backup.bilivideo.cn/audio"]);
  assert.deepEqual(new Uint8Array(await audio.arrayBuffer()), payload);
  assert.equal(audio.type, "audio/mp4");
});

test("Groq 音频上传传递 FormData，不自行破坏 multipart 边界", async () => {
  const body = new FormData(); body.append("file", new Blob(["audio"]), "audio.mp4");
  const fetch = createUserscriptFetch(gmLoaded({ status: 200, responseText: "{}" }, options => {
    assert.equal(options.data, body);
    assert.equal(options.headers["content-type"], undefined);
  }));
  await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", body });
});

test("GM 下载进度超过音频上限时拒绝并中止底层请求", async () => {
  let aborted = false;
  const fetch = createUserscriptFetch(options => {
    queueMicrotask(() => options.onprogress({ loaded: 5 }));
    return { abort() { aborted = true; options.onabort(); } };
  });
  await assert.rejects(fetch("https://fixture.bilivideo.cn/audio", { maxResponseBytes: 4 }), { name: "AudioSizeError" });
  assert.equal(aborted, true);
});

test("GM 没有进度事件时也检查最终音频大小，同步回调仍取消请求", async () => {
  let aborted = false;
  const fetch = createUserscriptFetch(options => {
    options.onload({ status: 200, response: new Uint8Array([1, 2, 3, 4, 5]).buffer });
    return { abort() { aborted = true; } };
  });
  await assert.rejects(fetch("https://fixture.bilivideo.cn/audio", { maxResponseBytes: 4 }), { name: "AudioSizeError" });
  assert.equal(aborted, true);
});

test("GM 下载超时由共用函数传到 AbortSignal，备用地址成功", async () => {
  let calls = 0;
  let aborted = 0;
  const fetchImpl = createUserscriptFetch(options => {
    if (++calls === 2) queueMicrotask(() => options.onload({ status: 200, response: new Uint8Array([1, 2, 3]).buffer }));
    return { abort() { aborted++; options.onabort(); } };
  });
  const blob = await downloadBiliAudio({ baseUrl: "https://primary.bilivideo.com/audio", backupUrl: ["https://backup.bilivideo.cn/audio"] }, {
    fetchImpl, chromeApi: { runtime: {} }, perUrlTimeoutMs: 15, totalTimeoutMs: 1000,
  });
  assert.equal(calls, 2);
  assert.equal(aborted, 1);
  assert.equal(blob.size, 3);
});

test("GM 流在加载完成前交付，状态与正文传递到标准 Response", async () => {
  let complete;
  const incoming = new ReadableStream({ start(controller) { complete = controller; controller.enqueue(new TextEncoder().encode("first")); } });
  const fetch = createUserscriptFetch(options => {
    assert.equal(options.responseType, "stream");
    queueMicrotask(() => options.onloadstart({ status: 200, responseHeaders: "Content-Type: text/event-stream", response: incoming }));
    return { abort() {} };
  });
  const response = await fetch("https://api.example.com/v1", { method: "POST", body: '{"stream":true}' });
  const reader = response.body.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "first");
  complete.enqueue(new TextEncoder().encode("second")); complete.close();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "second");
  assert.equal((await reader.read()).done, true);
});

test("stream 初始未知状态会等待 HTTP 状态，而非把错误强行变成 200", async () => {
  const incoming = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("denied")); controller.close(); } });
  const fetch = createUserscriptFetch(options => {
    queueMicrotask(() => {
      options.onloadstart({ status: 0, response: incoming });
      options.onreadystatechange({ status: 401, responseHeaders: "Content-Type: text/plain" });
    });
    return { abort() {} };
  });
  const response = await fetch("https://api.example.com/v1", { body: '{"stream":true}' });
  assert.equal(response.ok, false);
  assert.equal(response.status, 401);
  assert.equal(await response.text(), "denied");
});

test("AbortSignal 取消流和底层 GM 请求，不遗留挂起读取", async () => {
  let aborted = false;
  const incoming = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1])); } });
  const fetch = createUserscriptFetch(options => {
    queueMicrotask(() => options.onloadstart({ status: 200, response: incoming }));
    return { abort() { aborted = true; options.onabort(); } };
  });
  const controller = new AbortController();
  const response = await fetch("https://api.example.com/v1", { body: '{"stream":true}', signal: controller.signal });
  const reader = response.body.getReader();
  await reader.read();
  const pending = reader.read();
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(aborted, true);
});

test("HTTP 错误状态/网络错误/不安全地址不会伪装成功", async () => {
  const fetch = createUserscriptFetch(gmLoaded({ status: 403, responseText: "Forbidden" }));
  assert.equal((await fetch("https://api.example.com/v1")).status, 403);
  await assert.rejects(fetch("http://api.example.com/v1"), /只允许 HTTPS/);
  const failing = createUserscriptFetch(options => { queueMicrotask(options.onerror); return { abort() {} }; });
  await assert.rejects(failing("https://api.example.com/v1"), /跨域请求失败/);
});

test("消息桥路由后台/内容/侧栏，支持异步回复与广播且不递归", async () => {
  const fixture = gmFixture();
  const storage = createUserscriptStorage(fixture.instance("test"));
  let opened = false;
  const tabs = [];
  const bridge = createChromeBridge({ storage, openPanel: () => { opened = true; }, openTab: url => tabs.push(url), getCurrentUrl: () => "https://www.bilibili.com/video/BV1xx411c7mD", version: "0.9.13" });
  assert.equal(bridge.sidepanel.runtime.getManifest().version, "0.9.13");
  bridge.background.runtime.onMessage.addListener((message, _sender, reply) => {
    queueMicrotask(() => reply({ action: message.action })); return true;
  });
  bridge.content.runtime.onMessage.addListener((message, _sender, reply) => { reply({ bvid: "BV1xx411c7mD", action: message.action }); return false; });
  let progress;
  bridge.sidepanel.runtime.onMessage.addListener(message => { progress = message; });
  assert.deepEqual(await bridge.sidepanel.runtime.sendMessage({ action: "getSettings" }), { action: "getSettings" });
  assert.equal((await bridge.sidepanel.tabs.sendMessage(1, { action: "getVideoContext" })).bvid, "BV1xx411c7mD");
  await bridge.background.runtime.sendMessage({ action: "translationProgress", progress: 50 });
  assert.equal(progress.progress, 50);
  await bridge.background.sidePanel.open(); assert.equal(opened, true);
  const newTab = await bridge.sidepanel.tabs.create({ url: "https://www.bilibili.com/video/BV1Q541167Qg" });
  assert.equal(newTab.id, undefined);
  assert.equal(tabs.length, 1);
  await assert.rejects(bridge.sidepanel.tabs.create({ url: "javascript:alert(1)" }), /只允许/);
  storage.dispose();
});

test("流式空 HTTP 响应明确返回状态，不因 Response 空正文限制挂起", async () => {
  const incoming = new ReadableStream({ start(controller) { controller.close(); } });
  const fetch = createUserscriptFetch(options => {
    queueMicrotask(() => options.onloadstart({ status: 204, response: incoming }));
    return { abort() {} };
  });
  const response = await fetch("https://api.example.com/v1", { body: '{"stream":true}' });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
});

test("原扩展迁移工具只读取数据，默认排除旧供应商密钥和 cookie", async () => {
  const source = await readFile(new URL("../userscript/export-extension-data.js", import.meta.url), "utf8");
  const original = { settings: { aiApiKey: "fixture-ai", asrGroqApiKey: "fixture-groq", aiModel: "m", providers: { p: { apiKey: "fixture-legacy" } } },
    "notes:BV1xx411c7mD": [{ id: "n", text: "笔记" }], cookie: "fixture-cookie", unrelated: "outside" };
  let exported;
  await runInNewContext(source, {
    chrome: { runtime: { id: "fixture-extension" }, storage: { local: { async get() { return original; } } } },
    copy(text) { exported = text; }, console: { info() {} },
  });
  assert.ok(!exported.includes("fixture-ai"));
  assert.ok(!exported.includes("fixture-groq"));
  assert.ok(!exported.includes("fixture-legacy"));
  assert.ok(!exported.includes("fixture-cookie"));
  assert.ok(!exported.includes("outside"));
  assert.equal(original.settings.aiApiKey, "fixture-ai");
  assert.equal(parseDataBackup(exported).data["notes:BV1xx411c7mD"][0].text, "笔记");
});

test("备份时间字段拒绝 HTML 属性注入，数值字符串规范化", () => {
  const backup = data => JSON.stringify({ format: "bili-digest-userscript-data", version: 1, data });
  assert.throws(() => parseDataBackup(backup({ "notes:BV1xx411c7mD": [{ id: "n", text: "note", timestamp: '0" autofocus onfocus=alert(1)' }] })), /数值无效/);
  assert.throws(() => parseDataBackup(backup({ "digest:BV1xx411c7mD:1:zh": { keyQuotes: [{ text: "quote", time: '0" onclick=alert(1)' }] } })), /数值无效/);
  const parsed = parseDataBackup(backup({ "notes:BV1xx411c7mD": [{ id: "n", text: "note", timestamp: "12.5", page: "2", url: "javascript:alert(1)" }] }));
  assert.equal(parsed.data["notes:BV1xx411c7mD"][0].timestamp, 12.5);
  assert.match(parsed.data["notes:BV1xx411c7mD"][0].url, /^https:\/\/www.bilibili.com\/video\//);
});

test("空密钥也属于会覆盖当前密钥的备份", () => {
  const payload = { format: "bili-digest-userscript-data", version: 1, data: { settings: { aiApiKey: "" } } };
  assert.equal(parseDataBackup(JSON.stringify(payload)).includesApiKeys, true);
});

test("备份拒绝不匹配的视频、无效字幕和未知对话角色", () => {
  for (const data of [
    { "notes:BV1xx411c7mD": [{ id: "n", videoId: "BV1Q541167Qg", text: "note" }] },
    { "transcript:BV1xx411c7mD:1:zh": { segments: [{ from: 2, to: 1, content: "text" }] } },
    { "chat:BV1xx411c7mD:1": [{ role: "system", content: "untrusted" }] },
  ]) assert.throws(() => parseDataBackup(JSON.stringify({ format: "bili-digest-userscript-data", version: 1, data })), /无效|不匹配|早于/);
});

test("大对象不驻留缓存，批量读取不加载恢复快照", async () => {
  const fixture = gmFixture();
  const gm = fixture.instance("perf");
  const storage = createUserscriptStorage(gm);
  gm.setValue(STORAGE_PREFIX + "__restoreBackup", { large: "x".repeat(200_000) });
  for (let index = 0; index < 60; index++) gm.setValue(STORAGE_PREFIX + "cache:" + index, { body: "x".repeat(70_000) });
  const bulk = await storage.local.get(null);
  assert.equal(bulk.__restoreBackup, undefined);
  assert.deepEqual(storage.cacheStats(), { entries: 0, bytes: 0 });
  for (let index = 0; index < 60; index++) await storage.local.get("cache:" + index);
  assert.deepEqual(storage.cacheStats(), { entries: 0, bytes: 0 });
  assert.equal((await storage.local.get("__restoreBackup")).__restoreBackup.large.length, 200_000);
  storage.dispose();
});

test("小对象缓存有上限，重复保存不写入或广播", async () => {
  const fixture = gmFixture();
  const storage = createUserscriptStorage(fixture.instance("perf"));
  let notifications = 0;
  storage.onChanged.addListener(() => notifications++);
  for (let index = 0; index < 60; index++) await storage.local.set({ ["small:" + index]: { data: "x".repeat(16_000) } });
  assert.ok(storage.cacheStats().entries <= 32);
  assert.ok(storage.cacheStats().bytes <= 1024 * 1024);
  const previous = notifications;
  await storage.local.set({ "small:59": { data: "x".repeat(16_000) } });
  assert.equal(notifications, previous);
  storage.dispose();
});

test("回退先写后删，写入失败自动补偿回原数据", async () => {
  const fixture = gmFixture();
  const storage = createUserscriptStorage(fixture.instance("rollback"));
  const original = { settings: { aiModel: "current" }, "notes:BV1xx411c7mD": [{ id: "new", text: "keep" }] };
  await storage.local.set(original);
  const events = [];
  let failOnce = true;
  const local = {
    get: storage.local.get,
    async set(values) { events.push("set"); if (failOnce) { failOnce = false; throw new Error("write fixture"); } await storage.local.set(values); },
    async remove(keys) { events.push("remove"); await storage.local.remove(keys); },
  };
  await assert.rejects(applyDataSafely(local, { settings: { aiModel: "old" } }), /已自动回退/);
  assert.equal(events[0], "set");
  assert.deepEqual(await storage.local.get(null), original);
  await applyDataSafely(storage.local, { settings: { aiModel: "restored" } });
  assert.equal((await storage.local.get(null))["notes:BV1xx411c7mD"], undefined);
  storage.dispose();
});

test("GM 流式回调中的非法 HTTP 状态会拒绝请求而非悬挂", async () => {
  const incoming = new ReadableStream({ start(controller) { controller.close(); } });
  const fetch = createUserscriptFetch(options => {
    queueMicrotask(() => options.onloadstart({ status: 700, response: incoming }));
    return { abort() {} };
  });
  await assert.rejects(fetch("https://api.example.com/v1", { body: '{"stream":true}' }), /status|range/i);
});

test("没有 AbortSignal 的请求也有总超时并取消 GM", async () => {
  let aborted = false;
  const fetch = createUserscriptFetch(() => ({ abort() { aborted = true; } }), {}, { timeoutMs: 10 });
  await assert.rejects(fetch("https://api.example.com/v1"), { name: "TimeoutError" });
  assert.equal(aborted, true);
});

test("buildUserscript 生成带自动更新头与内联图标的脚本和轻量 meta.js", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "zhenye-build-test-"));
  try {
    const out = path.join(tmpDir, "zhenye.user.js");
    const built = await buildUserscript({ outfile: out });
    assert.equal(built.version, USERSCRIPT_VERSION);
    assert.ok(built.metaOutfile.endsWith("zhenye.meta.js"));
    assert.ok(built.metaBytes > 0 && built.metaBytes < 2048);

    const userText = await readFile(built.outfile, "utf8");
    const metaText = await readFile(built.metaOutfile, "utf8");
    for (const token of [
      "// @name         帧页 · 视频阅读台",
      "// @namespace    local.zhenye.video-reader",
      `// @version      ${USERSCRIPT_VERSION}`,
      "// @homepageURL  https://github.com/zjc1772665101-source/Zhenyue",
      "// @supportURL   https://github.com/zjc1772665101-source/Zhenyue/issues",
      "// @updateURL    https://github.com/zjc1772665101-source/Zhenyue/releases/latest/download/zhenye.meta.js",
      "// @downloadURL  https://github.com/zjc1772665101-source/Zhenyue/releases/latest/download/zhenye.user.js",
    ]) {
      assert.ok(userText.includes(token), `user.js missing ${token}`);
      assert.ok(metaText.includes(token), `meta.js missing ${token}`);
    }
    assert.ok(userText.includes("// @icon         data:image/png;base64,"));
    assert.ok(!metaText.includes("// @icon"));
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseOrigin } from "../lib/host-permissions.js";
import { downloadBiliAudio } from "../background.js";

test("音频下载先设置本扩展 CDN 来源头，主地址 403 时继续备用地址", async () => {
  const calls = [];
  const chromeApi = {
    runtime: { id: "abcdefghijklmnopabcdefghijklmnop" },
    declarativeNetRequest: { async updateSessionRules(update) { calls.push(update); } },
  };
  const blob = await downloadBiliAudio({
    baseUrl: "https://primary.bilivideo.com/audio",
    backup_url: ["https://backup.bilivideo.cn/audio"],
    mimeType: "audio/mp4",
  }, {
    chromeApi,
    async fetchImpl(url, init) {
      assert.equal(calls.length >= 1, true);
      calls.push(url);
      assert.equal(init.headers.Pragma, "no-cache");
      return url.includes("primary") ? new Response(null, { status: 403 }) : new Response(new Uint8Array([0, 1, 255]));
    },
  });
  const rule = calls[0].addRules[0];
  assert.deepEqual(calls[0].removeRuleIds, [rule.id]);
  assert.deepEqual(rule.condition.initiatorDomains, [chromeApi.runtime.id]);
  assert.deepEqual(rule.condition.requestDomains, ["bilivideo.com", "bilivideo.cn", "hdslb.com", "bilibili.com"]);
  assert.deepEqual(rule.action.requestHeaders, [{ header: "Referer", operation: "set", value: "https://www.bilibili.com/" }]);
  assert.deepEqual(calls.slice(1), ["https://primary.bilivideo.com/audio", "https://backup.bilivideo.cn/audio"]);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), new Uint8Array([0, 1, 255]));
  assert.equal(blob.type, "audio/mp4");
});

test("来源头规则失败时不发请求，下一次点击可以重新设置规则", async () => {
  let attempts = 0;
  let requests = 0;
  const options = {
    chromeApi: { runtime: { id: "fixture" }, declarativeNetRequest: {
      async updateSessionRules() { if (++attempts === 1) throw new Error("fixture rule failure"); },
    } },
    async fetchImpl() { requests++; return new Response("audio", { headers: { "Content-Type": "audio/mp4" } }); },
  };
  const stream = { baseUrl: "https://fixture.bilivideo.cn/audio" };
  await assert.rejects(downloadBiliAudio(stream, options), /fixture rule failure/);
  assert.equal(requests, 0);
  await downloadBiliAudio(stream, options);
  assert.equal(requests, 1);
});

test("油猴无扩展 ID 时使用 GM fetch，非法媒体地址不发请求", async () => {
  let requests = 0;
  const options = { chromeApi: { runtime: {} }, async fetchImpl() { requests++; return new Response("audio", { headers: { "Content-Type": "audio/mp4" } }); } };
  await downloadBiliAudio({ base_url: "https://fixture.bilivideo.com/audio" }, options);
  assert.equal(requests, 1);
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://bilivideo.com.evil.example/audio" }, options), /白名单/);
  assert.equal(requests, 1);
});

test("所有音频地址均被拒绝时保留明确 403 错误", async () => {
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/audio" }, {
    chromeApi: undefined, fetchImpl: async () => new Response(null, { status: 403 }),
  }), /浏览器下载音频失败：HTTP 403/);
});

test("parseOrigin 解析常见 Base URL", () => {
  assert.equal(parseOrigin("https://api.deepseek.com"), "https://api.deepseek.com");
  assert.equal(parseOrigin("https://api.openai.com/v1/"), "https://api.openai.com");
  assert.equal(parseOrigin("http://localhost:11434/v1"), "http://localhost:11434");
  assert.equal(parseOrigin("http://127.0.0.1:11434/v1"), "http://127.0.0.1:11434");
  assert.equal(parseOrigin("http://[::1]:11434/v1"), null);
  assert.equal(parseOrigin(" https://api.anthropic.com/v1 "), "https://api.anthropic.com");
  assert.equal(parseOrigin("http://api.deepseek.com/v1"), null);
  assert.equal(parseOrigin(""), null);
  assert.equal(parseOrigin("随便写的地址"), null);
  assert.equal(parseOrigin("ftp://example.com"), null);
  assert.equal(parseOrigin("https://"), null);
});

test("manifest 静态允许 HTTPS 与本机 AI 端点且不再动态申请", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  assert.ok(manifest.host_permissions.includes("https://*/*"));
  assert.ok(manifest.host_permissions.includes("http://localhost/*"));
  assert.ok(manifest.host_permissions.includes("http://127.0.0.1/*"));
  assert.equal("optional_host_permissions" in manifest, false);
});

test("音轨主备 URL 去重，不重复尝试同一失败地址", async () => {
  const urls = [];
  const primary = "https://fixture.bilivideo.com/audio";
  const backup = "https://backup.bilivideo.cn/audio";
  await downloadBiliAudio({ baseUrl: primary, base_url: primary, backupUrl: [primary, backup], backup_url: [backup] }, {
    chromeApi: undefined,
    async fetchImpl(url) { urls.push(url); return url === primary ? new Response(null, { status: 403 }) : new Response("audio", { headers: { "Content-Type": "audio/mp4" } }); },
  });
  assert.deepEqual(urls, [primary, backup]);
});

test("200 文本错误页释放后回退备用地址，不作为音频上传", async () => {
  let cancelled = false;
  let calls = 0;
  await downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a", backupUrl: ["https://fixture.bilivideo.cn/b"] }, {
    chromeApi: undefined,
    async fetchImpl() {
      if (++calls === 2) return new Response("audio", { headers: { "Content-Type": "audio/mp4" } });
      return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    },
  });
  assert.equal(cancelled, true);
  assert.equal(calls, 2);
});

test("声明的超大音频在读取前中止，没有重复下载镜像", async () => {
  let cancelled = false;
  let calls = 0;
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a", backupUrl: ["https://fixture.bilivideo.cn/b"] }, {
    chromeApi: undefined, maxBytes: 4,
    async fetchImpl() {
      calls++;
      return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "Content-Length": "100" } });
    },
  }), { name: "AudioSizeError" });
  assert.equal(cancelled, true);
  assert.equal(calls, 1);
});

test("没有 Content-Length 的音频按实际流量限制大小并取消读取", async () => {
  let cancelled = false;
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a" }, {
    chromeApi: undefined, maxBytes: 4,
    async fetchImpl() {
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.enqueue(new Uint8Array([4, 5])); },
        cancel() { cancelled = true; },
      }));
    },
  }), { name: "AudioSizeError" });
  assert.equal(cancelled, true);
});

test("正常音频精确达到大小上限时完整保留内容", async () => {
  const blob = await downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a" }, {
    chromeApi: undefined, maxBytes: 4,
    fetchImpl: async () => new Response(new Uint8Array([0, 128, 255, 1])),
  });
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), new Uint8Array([0, 128, 255, 1]));
});

test("主地址挂起时超时中止并回退，不依赖底层立即响应 abort", async () => {
  let firstSignal;
  let calls = 0;
  const blob = await downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a", backupUrl: ["https://fixture.bilivideo.cn/b"] }, {
    chromeApi: undefined, perUrlTimeoutMs: 15, totalTimeoutMs: 1000,
    fetchImpl(url, init) { if (++calls === 1) { firstSignal = init.signal; return new Promise(() => {}); } return Promise.resolve(new Response("audio", { headers: { "Content-Type": "audio/mp4" } })); },
  });
  assert.equal(firstSignal.aborted, true);
  assert.equal(await blob.text(), "audio");
});

test("响应头成功但正文挂起也受下载超时限制并释放流", async () => {
  let cancelled = false;
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a" }, {
    chromeApi: undefined, perUrlTimeoutMs: 15,
    fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled = true; } })),
  }), /音频下载超时/);
  assert.equal(cancelled, true);
});

test("总下载预算用完后不会继续请求备用地址", async () => {
  let calls = 0;
  await assert.rejects(downloadBiliAudio({ baseUrl: "https://fixture.bilivideo.com/a", backupUrl: ["https://fixture.bilivideo.cn/b"] }, {
    chromeApi: undefined, perUrlTimeoutMs: 1000, totalTimeoutMs: 15,
    fetchImpl() { calls++; return new Promise(() => {}); },
  }), /总等待时间/);
  assert.equal(calls, 1);
});

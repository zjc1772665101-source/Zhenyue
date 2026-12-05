import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeWebSearchConfig,
  resolveWebSearchEndpoint,
  buildWebSearchRequest,
  parseWebSearchResults,
  buildWebSearchQuery,
  formatWebSearchContext,
  isSafeHttpUrl,
  searchWebWithProvider,
} from "../lib/web-search.js";

test("normalizeWebSearchConfig 规范化服务商与条数上限", () => {
  const exa = normalizeWebSearchConfig({ webSearchApiKey: " exa-key ", webSearchMaxResults: 99 });
  assert.equal(exa.provider, "exa");
  assert.equal(exa.apiKey, "exa-key");
  assert.equal(exa.maxResults, 10);

  const tavily = normalizeWebSearchConfig({ webSearchProvider: "tavily", webSearchMaxResults: 0 });
  assert.equal(tavily.provider, "tavily");
  assert.equal(tavily.maxResults, 1);
});

test("resolveWebSearchEndpoint 与 buildWebSearchRequest 正确构造 Exa 与 Tavily 请求", () => {
  const exaCfg = normalizeWebSearchConfig({ webSearchProvider: "exa", webSearchApiKey: "exa-secret" });
  assert.equal(resolveWebSearchEndpoint(exaCfg), "https://api.exa.ai/search");
  const exaReq = buildWebSearchRequest(exaCfg, "JSR RAW 超分");
  assert.equal(exaReq.headers["x-api-key"], "exa-secret");
  assert.equal(exaReq.body.type, "auto");
  assert.equal(exaReq.body.numResults, 5);
  assert.deepEqual(exaReq.body.contents, { highlights: { maxCharacters: 600 }, text: false });

  const tavilyCfg = normalizeWebSearchConfig({
    webSearchProvider: "tavily",
    webSearchApiKey: "tvly-secret",
    webSearchBaseUrl: "https://proxy.example.com/tavily/",
    webSearchMaxResults: 3,
  });
  assert.equal(resolveWebSearchEndpoint(tavilyCfg), "https://proxy.example.com/tavily/search");
  const tavilyReq = buildWebSearchRequest(tavilyCfg, "test");
  assert.equal(tavilyReq.headers.Authorization, "Bearer tvly-secret");
  assert.equal(tavilyReq.body.max_results, 3);
});

test("buildWebSearchRequest 拒绝明文非回环 HTTP 端点", () => {
  const bad = normalizeWebSearchConfig({
    webSearchProvider: "exa",
    webSearchApiKey: "exa-k",
    webSearchBaseUrl: "http://evil.example.com/search",
  });
  assert.throws(() => buildWebSearchRequest(bad, "test"), /HTTPS/);
});

test("parseWebSearchResults 提取高亮摘要、去重并过滤非 http/https 危险链接", () => {
  const results = parseWebSearchResults("exa", {
    results: [
      {
        title: "Exa 官方文档",
        url: "https://docs.exa.ai/reference/search",
        highlights: ["第一段高亮", "第二段高亮"],
        publishedDate: "2026-08-21",
      },
      {
        title: "重复链接应跳过",
        url: "https://docs.exa.ai/reference/search",
        highlights: ["重复"],
      },
      {
        title: "恶意链接",
        url: "javascript:alert(1)",
        highlights: ["bad"],
      },
    ],
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Exa 官方文档");
  assert.match(results[0].snippet, /第一段高亮.*第二段高亮/);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("https://exa.ai"), true);
});

test("buildWebSearchQuery 为带指代词的短问句自动补全视频标题上下文", () => {
  assert.equal(
    buildWebSearchQuery("这个技术最新进展如何？", "这™才叫计算摄影|JSR 16bitRAW超分"),
    "这™才叫计算摄影 JSR 16bitRAW超分 这个技术最新进展如何？",
  );
  const longQuestion = "请帮我详细比较 Sony A7R5 与 Nikon Z8 在 16bit RAW 像素位移多帧合成上的噪点与动态范围表现差异";
  assert.equal(buildWebSearchQuery(longQuestion, "无关标题"), longQuestion);
});

test("formatWebSearchContext 生成带编号的参考资料块", () => {
  const ctx = formatWebSearchContext([
    { title: "标题A", url: "https://a.example.com", snippet: "摘要A", publishedDate: "2026-01-01" },
  ]);
  assert.match(ctx, /^\[1\] 标题A（2026-01-01）/);
  assert.match(ctx, /链接：https:\/\/a\.example\.com/);
  assert.match(ctx, /摘要：摘要A/);
});

test("searchWebWithProvider 支持成功检索、脱敏报错与外部 AbortSignal 中止", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          results: [{ title: "结果1", url: "https://example.com/1", highlights: ["内容1"] }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    const res = await searchWebWithProvider(
      { webSearchProvider: "exa", webSearchApiKey: "exa-top-secret" },
      "query",
    );
    assert.equal(res.results.length, 1);
    assert.equal(res.label, "Exa");

    // 错误脱敏
    globalThis.fetch = async () => new Response("Invalid key exa-top-secret", { status: 401 });
    await assert.rejects(
      searchWebWithProvider({ webSearchProvider: "exa", webSearchApiKey: "exa-top-secret" }, "query"),
      (err) => /API Key 无效/.test(err.message) && !err.message.includes("exa-top-secret"),
    );

    // 外部中止
    const ac = new AbortController();
    globalThis.fetch = async (_url, init) =>
      new Promise((_resolve, reject) => {
        const onAbort = () => reject(new DOMException("aborted", "AbortError"));
        if (init.signal.aborted) onAbort();
        else init.signal.addEventListener("abort", onAbort, { once: true });
        setTimeout(() => ac.abort(), 10);
      });
    await assert.rejects(
      searchWebWithProvider({ webSearchProvider: "exa", webSearchApiKey: "exa-top-secret" }, "query", {
        signal: ac.signal,
      }),
      (err) => err?.name === "AbortError" && err?.userAborted === true,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  detectProviderKind,
  migrateLegacySettings,
  normalizeProviderConfig,
  resolveTaskConfig,
  completionUrl,
  modelsUrl,
  parseModelList,
  buildCompletionBody,
  describeHttpError,
  parseLooseJson,
  requestAiCompletion,
  requestAiCompletionStream,
} from "../lib/ai.js";

const MESSAGES = [{ role: "user", content: "你好" }];

test("detectProviderKind 按 Base URL 识别服务", () => {
  assert.equal(detectProviderKind("https://api.deepseek.com"), "deepseek");
  assert.equal(detectProviderKind("https://api.anthropic.com/v1/"), "anthropic");
  assert.equal(detectProviderKind("https://api.openai.com/v1"), "openai");
  assert.equal(detectProviderKind("http://localhost:11434/v1"), "openai");
});

test("migrateLegacySettings 迁移旧版供应商配置", () => {
  const migrated = migrateLegacySettings({
    aiProvider: "moonshot",
    providers: {
      moonshot: { apiKey: "sk-kimi", baseUrl: "", model: "" },
    },
  });
  assert.equal(migrated.aiApiKey, "sk-kimi");
  assert.equal(migrated.aiBaseUrl, "https://api.moonshot.cn/v1");
  assert.equal(migrated.aiModel, "kimi-k3");
});

test("migrateLegacySettings 迁移旧版 deepseekApiKey", () => {
  const migrated = migrateLegacySettings({
    deepseekApiKey: "sk-old",
    providers: { deepseek: { apiKey: "", baseUrl: "", model: "" } },
  });
  assert.equal(migrated.aiApiKey, "sk-old");
  assert.equal(migrated.aiBaseUrl, "https://api.deepseek.com");
  assert.equal(migrated.aiModel, "deepseek-v4-flash");
});

test("migrateLegacySettings 已是新 schema 时保持不变", () => {
  const settings = { aiApiKey: "sk-new", aiBaseUrl: "https://x", aiModel: "m" };
  assert.equal(migrateLegacySettings(settings), settings);
});

test("normalizeProviderConfig 解析新 schema 并推断类型", () => {
  const config = normalizeProviderConfig({
    aiApiKey: "sk-a",
    aiBaseUrl: "https://api.anthropic.com/v1",
    aiModel: "claude-sonnet-4-5",
  });
  assert.equal(config.apiKey, "sk-a");
  assert.equal(config.model, "claude-sonnet-4-5");
  assert.equal(config.kind, "anthropic");
});

test("completionUrl 去掉末尾斜杠再拼接", () => {
  assert.equal(
    completionUrl("https://api.deepseek.com"),
    "https://api.deepseek.com/chat/completions",
  );
  assert.equal(
    completionUrl("https://api.openai.com/v1/"),
    "https://api.openai.com/v1/chat/completions",
  );
  assert.equal(
    completionUrl("https://api.openai.com/v1/chat/completions"),
    "https://api.openai.com/v1/chat/completions",
  );
});

test("modelsUrl 去掉末尾斜杠再拼接", () => {
  assert.equal(modelsUrl("https://api.openai.com/v1/"), "https://api.openai.com/v1/models");
  assert.equal(modelsUrl("https://api.deepseek.com"), "https://api.deepseek.com/models");
  assert.equal(
    modelsUrl("https://api.openai.com/v1/chat/completions"),
    "https://api.openai.com/v1/models",
  );
});

test("AI 请求拒绝非回环 HTTP Base URL", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("不应发起请求");
  };
  try {
    await assert.rejects(
      requestAiCompletion(
        { apiKey: "sk-test", baseUrl: "http://api.example.com/v1", model: "m", kind: "openai" },
        MESSAGES,
      ),
      /必须使用 HTTPS/,
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI 请求允许本机回环 HTTP Base URL", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(url, "http://localhost:11434/v1/chat/completions");
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: "ok" } }] }),
    };
  };
  try {
    assert.equal(
      await requestAiCompletion(
        { apiKey: "local", baseUrl: "http://localhost:11434/v1", model: "m", kind: "openai" },
        MESSAGES,
      ),
      "ok",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("流式响应在 EOF flush TextDecoder 并解析尾部数据", async () => {
  const originalFetch = globalThis.fetch;
  const NativeTextDecoder = globalThis.TextDecoder;
  const text = 'data: {"choices":[{"delta":{"content":"你好"}}]}';
  const bytes = new TextEncoder().encode(text);
  class DeferredTextDecoder {
    constructor() {
      this.pending = [];
    }

    decode(value, options) {
      if (options?.stream) {
        this.pending.push(value);
        return "";
      }
      const merged = new Uint8Array(this.pending.reduce((total, item) => total + item.length, 0));
      let offset = 0;
      for (const item of this.pending) {
        merged.set(item, offset);
        offset += item.length;
      }
      return new NativeTextDecoder().decode(merged);
    }
  }
  globalThis.TextDecoder = DeferredTextDecoder;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  });
  try {
    const deltas = [];
    const result = await requestAiCompletionStream(
      { apiKey: "sk-test", baseUrl: "https://api.example.com/v1", model: "m", kind: "openai" },
      MESSAGES,
      { onDelta: (delta) => deltas.push(delta) },
    );
    assert.equal(result, "你好");
    assert.deepEqual(deltas, ["你好"]);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.TextDecoder = NativeTextDecoder;
  }
});

test("parseModelList 兼容 data 与 models 结构并去重排序", () => {
  assert.deepEqual(
    parseModelList({
      data: [{ id: "gpt-5" }, { id: "gpt-4o" }, { id: "gpt-4o" }],
    }),
    ["gpt-4o", "gpt-5"],
  );
  assert.deepEqual(
    parseModelList({ models: [{ name: "llama3:latest" }, { id: "qwen-plus" }] }),
    ["llama3:latest", "qwen-plus"],
  );
  assert.deepEqual(parseModelList(null), []);
  assert.deepEqual(parseModelList({ data: [{ other: "x" }] }), []);
});

test("buildCompletionBody 仅 DeepSeek 带 thinking", () => {
  const deepseek = buildCompletionBody(
    { kind: "deepseek", model: "deepseek-v4-flash" },
    MESSAGES,
  );
  assert.deepEqual(deepseek.thinking, { type: "disabled" });
  assert.equal(deepseek.response_format, undefined);

  const anthropic = buildCompletionBody(
    { kind: "anthropic", model: "claude-sonnet-4-5" },
    MESSAGES,
  );
  assert.equal(anthropic.thinking, undefined);
});

test("buildCompletionBody 按思考等级设置参数", () => {
  const deepseekHigh = buildCompletionBody(
    { kind: "deepseek", model: "deepseek-v4-flash", thinkingLevel: "high" },
    MESSAGES,
  );
  assert.deepEqual(deepseekHigh.thinking, { type: "enabled" });
  assert.equal(deepseekHigh.reasoning_effort, "high");

  const openaiMedium = buildCompletionBody(
    { kind: "openai", model: "gpt-5.6-terra", thinkingLevel: "medium" },
    MESSAGES,
  );
  assert.equal(openaiMedium.thinking, undefined);
  assert.equal(openaiMedium.reasoning_effort, "medium");

  const anthropicHigh = buildCompletionBody(
    { kind: "anthropic", model: "claude-sonnet-4-5", thinkingLevel: "high" },
    MESSAGES,
  );
  assert.equal(anthropicHigh.thinking, undefined);
  assert.equal(anthropicHigh.reasoning_effort, undefined);
});

test("normalizeProviderConfig 解析思考等级并兜底", () => {
  assert.equal(
    normalizeProviderConfig({
      aiApiKey: "sk-x",
      aiBaseUrl: "https://api.deepseek.com",
      aiModel: "m",
      thinkingLevel: "high",
    }).thinkingLevel,
    "high",
  );
  assert.equal(
    normalizeProviderConfig({ aiBaseUrl: "https://api.openai.com/v1" })
      .thinkingLevel,
    "off",
  );
});

test("buildCompletionBody json 模式：OpenAI 兼容加 response_format，Anthropic 不加", () => {
  const openai = buildCompletionBody(
    { kind: "openai", model: "gpt-5.6-terra" },
    MESSAGES,
    { json: true },
  );
  assert.deepEqual(openai.response_format, { type: "json_object" });

  const anthropic = buildCompletionBody(
    { kind: "anthropic", model: "claude-sonnet-4-5" },
    MESSAGES,
    { json: true },
  );
  assert.equal(anthropic.response_format, undefined);
});

test("describeHttpError 覆盖常见状态码", () => {
  assert.match(describeHttpError(401), /无效/);
  assert.match(describeHttpError(403), /无权/);
  assert.match(describeHttpError(429), /限流/);
  assert.equal(describeHttpError(400), "HTTP 400");
});

test("parseLooseJson 容忍前后多余文本", () => {
  assert.deepEqual(parseLooseJson('说明文字 {"a": 1} 尾巴'), { a: 1 });
  assert.throws(() => parseLooseJson("没有 JSON"), /无法解析/);
});

const COMPAT_CONFIG = {
  apiKey: "sk-fixture-secret", baseUrl: "https://api.example.com/v1",
  model: "fixture-model", kind: "openai", thinkingLevel: "default",
};

function jsonResponse(payload) {
  return new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } });
}

function sseResponse(events) {
  const text = events.map(event => `data: ${JSON.stringify(event)}\r\n\r\n`).join("") + "data: [DONE]";
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      // 逐字节分片同时覆盖跨块中文 UTF-8 和 SSE 边界。
      for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    },
  }), { headers: { "Content-Type": "text/event-stream" } });
}

async function withFixtureFetch(fetcher, task) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetcher;
  try { await task(); } finally { globalThis.fetch = previous; }
}

test("非流式空正文只回退一次，JSON 概览由 prompt 约束并拼接最终正文", async () => {
  const bodies = [];
  await withFixtureFetch(async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1
      ? jsonResponse({ choices: [{ message: { content: null, reasoning_content: "不能作为答案" }, finish_reason: "stop" }] })
      : sseResponse([
        { choices: [{ delta: { reasoning_content: "思考" } }] },
        { choices: [{ delta: { content: '{"摘要":"' } }] },
        { choices: [{ delta: { content: '你好"}' }, finish_reason: "stop" }] },
        { choices: [], usage: { completion_tokens: 10 } },
      ]);
  }, async () => {
    const result = await requestAiCompletion(COMPAT_CONFIG, MESSAGES, { json: true });
    assert.deepEqual(parseLooseJson(result), { 摘要: "你好" });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].stream, false);
    assert.deepEqual(bodies[0].response_format, { type: "json_object" });
    assert.equal(bodies[1].stream, true);
    assert.equal(bodies[1].response_format, undefined);
    assert.match(bodies[1].messages.at(-1).content, /JSON/);
  });
});

test("非流式请求收到 SSE 仍能读取，无需再请求", async () => {
  let calls = 0;
  await withFixtureFetch(async () => {
    calls++;
    return sseResponse([{ choices: [{ delta: { content: "你好" } }] }]);
  }, async () => {
    assert.equal(await requestAiCompletion(COMPAT_CONFIG, MESSAGES), "你好");
    assert.equal(calls, 1);
  });
});

test("最终正文的文本块数组能正常提取", async () => {
  await withFixtureFetch(async () => jsonResponse({ choices: [{ message: {
    content: [{ type: "text", text: "你" }, { type: "text", text: "好" }],
  } }] }), async () => {
    assert.equal(await requestAiCompletion(COMPAT_CONFIG, MESSAGES), "你好");
  });
});

test("流式请求被代理转成 JSON 时仍返回正文和回调", async () => {
  await withFixtureFetch(async () => jsonResponse({ choices: [{ message: { content: "你好" } }] }), async () => {
    const chunks = [];
    assert.equal(await requestAiCompletionStream(COMPAT_CONFIG, MESSAGES, { onDelta: chunk => chunks.push(chunk) }), "你好");
    assert.deepEqual(chunks, ["你好"]);
  });
});

test("HTTP 200 中的错误对象保留原因并隐藏 Key，不触发重试", async () => {
  let calls = 0;
  await withFixtureFetch(async () => {
    calls++;
    return jsonResponse({ error: { message: `余额不足 ${COMPAT_CONFIG.apiKey}` } });
  }, async () => {
    await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES), error => {
      assert.match(error.message, /余额不足/);
      assert.ok(!error.message.includes(COMPAT_CONFIG.apiKey));
      return true;
    });
    assert.equal(calls, 1);
  });
});

test("非 JSON 与缺少 choices 的响应给出格式错误", async () => {
  for (const response of [new Response("<html>error</html>"), jsonResponse({ output: "你好" })]) {
    await withFixtureFetch(async () => response, async () => {
      await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES), /响应格式/);
    });
  }
});

test("被截断的思考响应明确提示 length，不把思考当答案或重试", async () => {
  let calls = 0;
  await withFixtureFetch(async () => {
    calls++;
    return jsonResponse({ choices: [{ message: { content: "", reasoning_content: "思考" }, finish_reason: "length" }] });
  }, async () => {
    await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES), /输出被截断.*仅返回思考/);
    assert.equal(calls, 1);
  });
});

test("两次均只有思考内容时明确失败且不继续重试", async () => {
  let calls = 0;
  await withFixtureFetch(async () => {
    calls++;
    return calls === 1
      ? jsonResponse({ choices: [{ message: { content: "" } }] })
      : sseResponse([{ choices: [{ delta: { reasoning_content: "思考" }, finish_reason: "stop" }] }]);
  }, async () => {
    await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES), /仅返回思考内容/);
    assert.equal(calls, 2);
  });
});

test("SSE 服务错误和损坏分片不会被吞掉", async () => {
  for (const response of [sseResponse([{ error: { message: "模型不可用" } }]),
    new Response("data: {broken}\n", { headers: { "Content-Type": "text/event-stream" } })]) {
    await withFixtureFetch(async () => response, async () => {
      await assert.rejects(requestAiCompletionStream(COMPAT_CONFIG, MESSAGES), /模型不可用|流式响应格式错误/);
    });
  }
});

test("流式兼容重试沿用原超时预算", async () => {
  const signals = [];
  await withFixtureFetch(async (_url, init) => {
    signals.push(init.signal);
    if (signals.length === 1) return jsonResponse({ choices: [{ message: { content: "" } }] });
    return new Promise((_resolve, reject) => {
      const abort = () => reject(new DOMException("aborted", "AbortError"));
      if (init.signal.aborted) abort();
      else init.signal.addEventListener("abort", abort, { once: true });
    });
  }, async () => {
    await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES, { timeoutMs: 20 }), /请求超时/);
    assert.equal(signals.length, 2);
    assert.equal(signals[0], signals[1]);
  });
});

test("ClinePass 包装的非流式 JSON 概览直接读取 data.choices，不额外请求", async () => {
  let calls = 0;
  await withFixtureFetch(async () => {
    calls++;
    return jsonResponse({ success: true, data: { choices: [{ message: {
      content: '{"summary":"视频概览","chapters":[]}', reasoning_content: "思考",
    }, finish_reason: "stop" }] } });
  }, async () => {
    const result = await requestAiCompletion(COMPAT_CONFIG, MESSAGES, { json: true });
    assert.deepEqual(parseLooseJson(result), { summary: "视频概览", chapters: [] });
    assert.equal(calls, 1);
  });
});

test("ClinePass 包装失败及内部错误保留原因，不把其 data 当答案", async () => {
  for (const payload of [
    { success: false, message: "订阅已过期", data: { choices: [{ message: { content: "不能返回" } }] } },
    { success: true, data: { error: { message: "模型路由失败" } } },
  ]) {
    await withFixtureFetch(async () => jsonResponse(payload), async () => {
      await assert.rejects(requestAiCompletion(COMPAT_CONFIG, MESSAGES), /订阅已过期|模型路由失败/);
    });
  }
});

test("标准顶层 choices 优先于附加 data 元数据", async () => {
  await withFixtureFetch(async () => jsonResponse({ choices: [{ message: { content: "标准答案" } }],
    data: { choices: [{ message: { content: "附加数据" } }] },
  }), async () => {
    assert.equal(await requestAiCompletion(COMPAT_CONFIG, MESSAGES), "标准答案");
  });
});

test("流式请求收到包装 JSON 及包装 SSE 均支持 data.choices", async () => {
  for (const response of [
    jsonResponse({ success: true, data: { choices: [{ message: { content: "你好" } }] } }),
    sseResponse([{ success: true, data: { choices: [{ delta: { content: "你好" } }] } }]),
  ]) {
    await withFixtureFetch(async () => response, async () => {
      const chunks = [];
      assert.equal(await requestAiCompletionStream(COMPAT_CONFIG, MESSAGES, { onDelta: delta => chunks.push(delta) }), "你好");
      assert.deepEqual(chunks, ["你好"]);
    });
  }
});

test("resolveTaskConfig 与 buildCompletionBody 完整保留用户思考等级（含 xhigh 与 max）", () => {
  for (const level of ["off", "low", "medium", "high", "xhigh", "max", "default"]) {
    const cfg = normalizeProviderConfig({
      aiApiKey: "sk-x",
      aiBaseUrl: "https://api.openai.com/v1",
      aiModel: "m",
      thinkingLevel: level,
    });
    assert.equal(cfg.thinkingLevel, level);
    assert.equal(resolveTaskConfig(cfg, "overview").thinkingLevel, level);
    assert.equal(resolveTaskConfig(cfg, "translate").thinkingLevel, level);
    assert.equal(resolveTaskConfig(cfg, "chat").thinkingLevel, level);
  }

  const openaiXhigh = buildCompletionBody(
    { kind: "openai", model: "gpt-6", thinkingLevel: "xhigh" },
    MESSAGES,
  );
  assert.equal(openaiXhigh.reasoning_effort, "xhigh");

  const openaiMax = buildCompletionBody(
    { kind: "openai", model: "gpt-6", thinkingLevel: "max" },
    MESSAGES,
  );
  assert.equal(openaiMax.reasoning_effort, "max");

  const deepseekMax = buildCompletionBody(
    { kind: "deepseek", model: "deepseek-v4", thinkingLevel: "max" },
    MESSAGES,
  );
  assert.deepEqual(deepseekMax.thinking, { type: "enabled" });
  assert.equal(deepseekMax.reasoning_effort, "max");
});

test("流式 JSON 请求在服务端不支持 response_format (400) 时仅回退一次", async () => {
  const bodies = [];
  await withFixtureFetch(async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return new Response('{"error":"response_format not supported with stream"}', { status: 400 });
    }
    return sseResponse([
      { choices: [{ delta: { reasoning_content: "先分析" } }] },
      { choices: [{ delta: { content: '{"summary":"完成"}' }, finish_reason: "stop" }] },
    ]);
  }, async () => {
    const reasoning = [];
    const deltas = [];
    const out = await requestAiCompletionStream(COMPAT_CONFIG, MESSAGES, {
      json: true,
      onReasoningDelta: (d) => reasoning.push(d),
      onDelta: (d) => deltas.push(d),
    });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].stream, true);
    assert.deepEqual(bodies[0].response_format, { type: "json_object" });
    assert.equal(bodies[1].stream, true);
    assert.equal(bodies[1].response_format, undefined);
    assert.deepEqual(reasoning, ["先分析"]);
    assert.deepEqual(deltas, ['{"summary":"完成"}']);
    assert.deepEqual(parseLooseJson(out), { summary: "完成" });
  });
});

test("流式请求支持外部 AbortSignal 主动取消并标记 userAborted", async () => {
  const ac = new AbortController();
  await withFixtureFetch(async (_url, init) => {
    return new Promise((_resolve, reject) => {
      const onAbort = () => reject(new DOMException("aborted", "AbortError"));
      if (init.signal.aborted) onAbort();
      else init.signal.addEventListener("abort", onAbort, { once: true });
      setTimeout(() => ac.abort(), 10);
    });
  }, async () => {
    await assert.rejects(
      requestAiCompletionStream(COMPAT_CONFIG, MESSAGES, { signal: ac.signal, timeoutMs: 5000 }),
      (err) => err?.name === "AbortError" && err?.userAborted === true,
    );
  });
});

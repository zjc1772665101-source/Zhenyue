import { parseOrigin } from "./host-permissions.js";

/**
 * AI 接口统一封装（纯浏览器 / MV3 Service Worker 可用）。
 *
 * 不做各家供应商预设，只提供一个「OpenAI 兼容」入口：
 * 用户自己填 Base URL、模型、Key，覆盖 OpenAI、Anthropic
 * （官方兼容端点）、DeepSeek、本地 Ollama 等一切兼容 Chat
 * Completions 的服务。
 *
 * 按 Base URL 自动识别少数需要特殊参数的服务：
 * - DeepSeek：非思考模式需要 thinking: { type: "disabled" }；
 * - Anthropic：官方 OpenAI 兼容端点加 anthropic-version 头，
 *   且其兼容层对 response_format 支持不稳定，JSON 输出靠
 *   prompt 约束 + parseLooseJson 容错。
 */

export const AI_PROVIDER_TIMEOUT_MS = 120_000;

const PROVIDER_LABELS = {
  deepseek: "DeepSeek",
  anthropic: "Anthropic",
  openai: "AI 服务",
};

/**
 * 旧版多供应商预设的默认值，只用于迁移，不再出现在设置页。
 */
const LEGACY_PROVIDER_DEFAULTS = {
  deepseek: { baseUrl: "https://api.deepseek.com", model: "deepseek-v4-flash" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-5.6-terra" },
  moonshot: { baseUrl: "https://api.moonshot.cn/v1", model: "kimi-k3" },
  zhipu: { baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-5.2" },
  qwen: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
  },
};

/**
 * 根据 Base URL 推断服务类型，用于决定特殊请求参数。
 */
export function detectProviderKind(baseUrl) {
  const url = String(baseUrl || "").toLowerCase();
  if (url.includes("deepseek.com")) return "deepseek";
  if (url.includes("anthropic.com")) return "anthropic";
  return "openai";
}

/**
 * 把旧版 `{aiProvider, providers}` 设置迁移成新的
 * `{aiApiKey, aiBaseUrl, aiModel}` 单入口结构（只读迁移）。
 */
export function migrateLegacySettings(settings = {}) {
  if (settings.aiApiKey || !settings.providers) return settings;

  const ids = Object.keys(settings.providers || {});
  const id = [settings.aiProvider, "deepseek", ...ids].find(
    (candidate) => candidate && settings.providers?.[candidate],
  );
  const saved = settings.providers?.[id] || {};
  const fallback = LEGACY_PROVIDER_DEFAULTS[id] || {};
  const legacyKey =
    id === "deepseek" && settings.deepseekApiKey ? settings.deepseekApiKey : "";

  return {
    ...settings,
    aiApiKey: String(saved.apiKey || legacyKey || "").trim(),
    aiBaseUrl: String(saved.baseUrl || fallback.baseUrl || "").trim(),
    aiModel: String(saved.model || fallback.model || "").trim(),
  };
}

/**
 * 从设置解析当前 AI 接口配置。
 */
export function normalizeProviderConfig(settings = {}) {
  const apiKey = String(settings.aiApiKey ?? "").trim();
  const baseUrl = String(settings.aiBaseUrl ?? "").trim();
  const model = String(settings.aiModel ?? "").trim();
  const thinkingLevel = ["off", "low", "medium", "high", "default"].includes(
    String(settings.thinkingLevel),
  )
    ? String(settings.thinkingLevel)
    : "off";
  return {
    apiKey,
    baseUrl,
    model,
    kind: detectProviderKind(baseUrl),
    thinkingLevel,
  };
}

export function providerLabel(config) {
  return PROVIDER_LABELS[config.kind] || PROVIDER_LABELS.openai;
}

const FAST_TASKS = new Set(["overview", "translate", "polish", "explain"]);

/**
 * 按任务类型决定思考等级：
 * - 对话 (chat) 与连通性测试 (test) 遵循用户的 thinkingLevel 设置；
 * - 概览/翻译/润色/解释属于结构化提取或批处理任务，默认关闭思考以提速 3~5 倍并省 token。
 */
export function resolveTaskConfig(config, task = "chat") {
  if (!config || typeof config !== "object") return config;
  if (!FAST_TASKS.has(task)) return config;
  if (config.thinkingLevel === "off") return config;
  return { ...config, thinkingLevel: "off" };
}

function assertAllowedBaseUrl(baseUrl) {
  if (!parseOrigin(baseUrl)) {
    throw new Error("接口地址必须使用 HTTPS（本机回环地址可使用 HTTP）");
  }
}

function normalizedApiRoot(baseUrl) {
  return String(baseUrl || "").trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

/**
 * 把 Base URL 规范化为 Chat Completions 地址；若用户已经填写完整端点则原样保留。
 */
export function completionUrl(baseUrl) {
  const value = String(baseUrl || "").trim().replace(/\/+$/, "");
  return /\/chat\/completions$/.test(value) ? value : `${value}/chat/completions`;
}

/**
 * 把 Base URL 规范化为模型列表地址；完整 completion 端点回退到同一 API 根。
 */
export function modelsUrl(baseUrl) {
  return `${normalizedApiRoot(baseUrl)}/models`;
}

/**
 * 构造 Chat Completions 请求体。拆成纯函数便于单测。
 */
export function buildCompletionBody(
  config,
  messages,
  { json = false, stream = false } = {},
) {
  const body = {
    model: config.model,
    messages,
    stream,
  };
  const thinkingLevel = ["low", "medium", "high", "default", "off"].includes(
    config.thinkingLevel,
  )
    ? config.thinkingLevel
    : "off";
  if (thinkingLevel !== "default") {
    if (config.kind === "deepseek") {
      if (thinkingLevel === "off") {
        body.thinking = { type: "disabled" };
      } else {
        body.thinking = { type: "enabled" };
        body.reasoning_effort = thinkingLevel;
      }
    } else if (config.kind !== "anthropic" && thinkingLevel !== "off") {
      // Anthropic 兼容端点参数支持不稳定，暂不附加思考强度参数
      body.reasoning_effort = thinkingLevel;
    }
  }
  // Anthropic 兼容层不支持 response_format 时仍能靠 prompt + 容错解析工作
  if (json && config.kind !== "anthropic") {
    body.response_format = { type: "json_object" };
  }
  return body;
}

/**
 * 构造请求头。拆出来给流式和非流式共用。
 */
export function buildAiHeaders(config) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.kind === "anthropic") {
    headers["anthropic-version"] = "2023-06-01";
  }
  return headers;
}

/**
 * 把 HTTP 状态码映射成给用户看的中文提示。
 */
export function describeHttpError(status) {
  if (status === 401) return "API Key 无效或没有权限";
  if (status === 403) return "无权访问（可能是地区或组织限制）";
  if (status === 429) return "触发限流或余额不足";
  if (status >= 500) return `服务端错误（HTTP ${status}）`;
  return `HTTP ${status}`;
}

function responseText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map((part) => typeof part === "string" ? part :
      typeof part?.text === "string" ? part.text : "").join("");
  }
  return "";
}

function assertResponseError(data, config) {
  if (!data?.error && data?.success !== false) return;
  const raw = String(data.error?.message || data.error?.type || data.error || data.message || "服务返回 success=false");
  const detail = raw.split(config.apiKey).join("[已隐藏]")
    .replace(/sk-[\w-]+/g, "[已隐藏]").slice(0, 200);
  throw new Error(`${providerLabel(config)} 返回错误：${detail}`);
}

function unwrapCompletionData(data, config) {
  assertResponseError(data, config);
  // ClinePass 非流式响应为 { success: true, data: { choices: [...] } }。
  // 优先使用标准顶层 choices，并检查包装层和内部的服务错误。
  const payload = Array.isArray(data?.choices) ? data : data?.data ?? data;
  assertResponseError(payload, config);
  return payload;
}

function completionResult(data, config) {
  const payload = unwrapCompletionData(data, config);
  const choice = payload?.choices?.[0];
  if (!choice) throw new Error(`${providerLabel(config)} 响应格式不兼容：缺少 choices[0]`);
  return {
    content: responseText(choice.message?.content ?? choice.text),
    reasoning: Boolean(choice.message?.reasoning_content || choice.message?.reasoning),
    finishReason: choice.finish_reason,
    toolCalls: Boolean(choice.message?.tool_calls?.length),
  };
}

function emptyCompletionError(result, config) {
  const label = providerLabel(config);
  if (result.finishReason === "length") {
    return new Error(`${label} 输出被截断（finish_reason=length）${result.reasoning ? "，仅返回思考内容" : "，没有最终正文"}`);
  }
  if (result.finishReason === "content_filter") return new Error(`${label} 输出被服务端过滤`);
  if (result.toolCalls) return new Error(`${label} 返回了工具调用，没有最终正文`);
  return new Error(`${label} ${result.reasoning ? "仅返回思考内容，没有最终正文" : "返回了空内容"}${result.finishReason ? `（finish_reason=${result.finishReason}）` : ""}`);
}

/** 同时兼容标准 SSE、被代理转成 JSON 的流式请求，以及无末尾换行的分片。 */
async function readCompletionStream(response, config, callbacks = {}) {
  const opts = typeof callbacks === "function" ? { onDelta: callbacks } : callbacks || {};
  const { onDelta, onReasoningDelta } = opts;
  if (response.headers?.get("content-type")?.includes("application/json")) {
    const result = await readCompletionResponse(response, config);
    if (result.content) onDelta?.(result.content);
    return result;
  }
  if (!response.body) throw new Error(`${providerLabel(config)} 未返回流式响应`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const result = { content: "", reasoning: false, finishReason: null, toolCalls: false };
  let buffer = "";
  let sawChoice = false;
  let doneEvent = false;
  const flushLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:") || doneEvent) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    if (payload === "[DONE]") { doneEvent = true; return; }
    let data;
    try { data = JSON.parse(payload); }
    catch { throw new Error(`${providerLabel(config)} 流式响应格式错误：数据不是有效 JSON`); }
    const payloadData = unwrapCompletionData(data, config);
    const choice = payloadData?.choices?.[0];
    if (!choice) return; // usage 分片可以没有 choices
    sawChoice = true;
    const message = choice.delta ?? choice.message;
    const reasoningDelta = responseText(message?.reasoning_content ?? message?.reasoning);
    const delta = responseText(message?.content ?? choice.text);
    if (reasoningDelta) {
      result.reasoning = true;
      onReasoningDelta?.(reasoningDelta);
    }
    result.toolCalls ||= Boolean(message?.tool_calls?.length);
    result.finishReason = choice.finish_reason ?? result.finishReason;
    result.content += delta;
    if (delta) onDelta?.(delta);
  };
  try {
    while (!doneEvent) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        flushLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
    }
    buffer += decoder.decode();
    flushLine(buffer);
    if (!sawChoice) throw new Error(`${providerLabel(config)} 响应格式不兼容：流中没有 choices`);
    return result;
  } finally {
    if (doneEvent) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function readCompletionResponse(response, config) {
  if (response.headers?.get("content-type")?.includes("text/event-stream")) {
    return readCompletionStream(response, config);
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error(`${providerLabel(config)} 响应格式错误：返回内容不是有效 JSON`); }
  return completionResult(data, config);
}

/**
 * 调用 OpenAI 兼容的 Chat Completions。
 *
 * @param {{apiKey: string, baseUrl: string, model: string, kind: string}} config
 * @param {Array<{role: string, content: string}>} messages
 * @param {{json?: boolean, timeoutMs?: number}} [options]
 * @returns {Promise<string>} 模型回复文本
 */
export async function requestAiCompletion(config, messages, options = {}) {
  const { json = false, timeoutMs = AI_PROVIDER_TIMEOUT_MS } = options;
  const label = providerLabel(config);

  if (!config.apiKey) {
    throw new Error("请先在设置中填写 API Key");
  }
  if (!config.baseUrl || !config.model) {
    throw new Error("请先在设置中填写接口地址和模型名");
  }
  assertAllowedBaseUrl(config.baseUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(completionUrl(config.baseUrl), {
      method: "POST",
      headers: buildAiHeaders(config),
      body: JSON.stringify(buildCompletionBody(config, messages, { json })),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `${label} 请求失败（${describeHttpError(response.status)}）：${detail.slice(0, 200)}`,
      );
    }

    const result = await readCompletionResponse(response, config);
    if (result.content.trim()) return result.content;
    if (["length", "content_filter"].includes(result.finishReason) || result.toolCalls) {
      throw emptyCompletionError(result, config);
    }
    // 部分兼容代理的非流式或 JSON 模式会返回空正文。只回退一次，沿用同一超时预算。
    // JSON 模式回退改用 prompt 约束，调用方仍须 parseLooseJson 验证最终结果。
    const fallbackMessages = json ? [
      ...messages,
      { role: "user", content: "请只输出有效的 JSON 对象，不要添加 Markdown 代码围栏或解释。" },
    ] : messages;
    const fallback = await fetch(completionUrl(config.baseUrl), {
      method: "POST",
      headers: buildAiHeaders(config),
      body: JSON.stringify(buildCompletionBody(config, fallbackMessages, { stream: true })),
      signal: controller.signal,
    });
    if (!fallback.ok) throw new Error(`${label} 流式兼容请求失败（${describeHttpError(fallback.status)}）`);
    const streamed = await readCompletionStream(fallback, config);
    if (!streamed.content.trim()) throw emptyCompletionError(streamed, config);
    return streamed.content;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`${label} 请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 从 /models 响应里提取模型名。
 * 兼容 OpenAI 的 `{data: [{id}]}` 与部分服务的
 * `{models: [{id|name|model}]}` 两种结构，去重并按名称排序。
 *
 * @param {object} payload
 * @returns {string[]}
 */
export function parseModelList(payload) {
  if (!payload || typeof payload !== "object") return [];
  const raw = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.models)
      ? payload.models
      : [];
  const names = raw
    .map((item) => String(item?.id ?? item?.name ?? item?.model ?? "").trim())
    .filter(Boolean);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * 拉取 OpenAI 兼容服务的模型列表（GET {baseUrl}/models）。
 * 只需要 Key 和接口地址，不需要先填模型名。
 */
export async function requestModelList(config, { timeoutMs = 30_000 } = {}) {
  const label = providerLabel(config);
  if (!config.apiKey) {
    throw new Error("请先填写 API Key");
  }
  if (!config.baseUrl) {
    throw new Error("请先填写接口地址");
  }
  assertAllowedBaseUrl(config.baseUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(modelsUrl(config.baseUrl), {
      method: "GET",
      headers: buildAiHeaders(config),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 404 || response.status === 405) {
        throw new Error("该接口不支持拉取模型列表，请手动填写模型名");
      }
      const detail = await response.text().catch(() => "");
      throw new Error(
        `${label} 拉取模型失败（${describeHttpError(response.status)}）：${detail.slice(0, 200)}`,
      );
    }
    const data = await response.json().catch(() => null);
    const models = parseModelList(data);
    if (!models.length) {
      throw new Error("接口没有返回模型列表，请手动填写模型名");
    }
    return models;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        `${label} 拉取模型超时（${Math.round(timeoutMs / 1000)} 秒）`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 流式调用 Chat Completions（SSE）。
 * 支持普通问答与 JSON 流式输出；支持外部 AbortSignal 中止及思考阶段回调。
 * 若启用 json 模式且服务端不支持 stream + response_format（400/422 或空正文），
 * 仅回退一次去掉 response_format 并改用 prompt 约束的流式请求（共享同一超时预算）。
 */
export async function requestAiCompletionStream(
  config,
  messages,
  { onDelta, onReasoningDelta, json = false, signal, timeoutMs = AI_PROVIDER_TIMEOUT_MS } = {},
) {
  const label = providerLabel(config);
  if (!config.apiKey) {
    throw new Error("请先在设置中填写 API Key");
  }
  if (!config.baseUrl || !config.model) {
    throw new Error("请先在设置中填写接口地址和模型名");
  }
  assertAllowedBaseUrl(config.baseUrl);

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort(signal.reason);
  };
  if (signal) {
    if (signal.aborted) {
      const abortErr = new DOMException("已取消请求", "AbortError");
      abortErr.userAborted = true;
      throw abortErr;
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const runStreamOnce = async (reqMessages, useJson) => {
    const response = await fetch(completionUrl(config.baseUrl), {
      method: "POST",
      headers: buildAiHeaders(config),
      body: JSON.stringify(
        buildCompletionBody(config, reqMessages, { json: useJson, stream: true }),
      ),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const err = new Error(
        `${label} 请求失败（${describeHttpError(response.status)}）：${detail.slice(0, 200)}`,
      );
      err.httpStatus = response.status;
      throw err;
    }
    return readCompletionStream(response, config, { onDelta, onReasoningDelta });
  };

  try {
    let result;
    try {
      result = await runStreamOnce(messages, json);
    } catch (firstError) {
      const canFallbackJson =
        json &&
        config.kind !== "anthropic" &&
        (firstError?.httpStatus === 400 || firstError?.httpStatus === 422) &&
        !controller.signal.aborted;
      if (!canFallbackJson) throw firstError;
      const fallbackMessages = [
        ...messages,
        { role: "user", content: "请只输出有效的 JSON 对象，不要添加 Markdown 代码围栏或解释。" },
      ];
      result = await runStreamOnce(fallbackMessages, false);
    }

    if (!result.content.trim()) {
      const canFallbackEmptyJson =
        json &&
        config.kind !== "anthropic" &&
        !["length", "content_filter"].includes(result.finishReason) &&
        !result.toolCalls &&
        !controller.signal.aborted;
      if (canFallbackEmptyJson) {
        const fallbackMessages = [
          ...messages,
          { role: "user", content: "请只输出有效的 JSON 对象，不要添加 Markdown 代码围栏或解释。" },
        ];
        result = await runStreamOnce(fallbackMessages, false);
      }
    }

    if (!result.content.trim()) throw emptyCompletionError(result, config);
    return result.content;
  } catch (error) {
    if (externallyAborted) {
      const abortErr = new DOMException("已取消请求", "AbortError");
      abortErr.userAborted = true;
      throw abortErr;
    }
    if (timedOut || error?.name === "AbortError") {
      throw new Error(`${label} 请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * 解析模型返回的 JSON，容忍前后多余文本。
 */
export function parseLooseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // 继续往下走，最终抛统一的解析错误
      }
    }
    throw new Error("无法解析 AI 返回的 JSON");
  }
}

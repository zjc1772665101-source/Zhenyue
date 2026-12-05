/**
 * 联网搜索客户端（纯浏览器 / MV3 Service Worker 兼容）。
 *
 * 支持：
 * - Exa Search API: POST https://api.exa.ai/search (header: x-api-key)
 * - Tavily Search API: POST https://api.tavily.com/search (header: Authorization: Bearer ...)
 * 均支持可选自定义 Base URL（适配代理/中转网关，要求 HTTPS 或本机回环）。
 */

import { parseOrigin } from "./host-permissions.js";

export const WEB_SEARCH_PROVIDERS = Object.freeze({
  exa: {
    id: "exa",
    label: "Exa",
    defaultEndpoint: "https://api.exa.ai/search",
  },
  tavily: {
    id: "tavily",
    label: "Tavily",
    defaultEndpoint: "https://api.tavily.com/search",
  },
});

export const WEB_SEARCH_TIMEOUT_MS = 20_000;

export function normalizeWebSearchConfig(settings = {}) {
  const rawProvider = String(settings.webSearchProvider ?? "exa").trim().toLowerCase();
  const provider = rawProvider === "tavily" ? "tavily" : "exa";
  const apiKey = String(settings.webSearchApiKey ?? "").trim();
  const baseUrl = String(settings.webSearchBaseUrl ?? "").trim();
  const num = Number(settings.webSearchMaxResults);
  const maxResults = Number.isFinite(num) ? Math.min(10, Math.max(1, Math.round(num))) : 5;
  return { provider, apiKey, baseUrl, maxResults };
}

export function resolveWebSearchEndpoint(config) {
  const providerInfo = WEB_SEARCH_PROVIDERS[config.provider] || WEB_SEARCH_PROVIDERS.exa;
  const custom = String(config.baseUrl || "").trim().replace(/\/+$/, "");
  if (!custom) return providerInfo.defaultEndpoint;
  return /\/search$/i.test(custom) ? custom : `${custom}/search`;
}

export function isSafeHttpUrl(urlStr) {
  try {
    const parsed = new URL(String(urlStr || ""));
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function buildWebSearchRequest(config, query) {
  const endpoint = resolveWebSearchEndpoint(config);
  if (!parseOrigin(endpoint)) {
    throw new Error("联网搜索接口地址必须使用 HTTPS（本机回环地址可使用 HTTP）");
  }
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) throw new Error("搜索关键词不能为空");

  if (config.provider === "tavily") {
    return {
      url: endpoint,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: {
        query: cleanQuery,
        search_depth: "basic",
        max_results: config.maxResults,
        include_answer: false,
        include_raw_content: false,
      },
    };
  }

  // Exa Search API (POST /search)
  return {
    url: endpoint,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
    },
    body: {
      query: cleanQuery,
      type: "auto",
      numResults: config.maxResults,
      contents: {
        highlights: { maxCharacters: 600 },
        text: false,
      },
    },
  };
}

export function parseWebSearchResults(provider, payload) {
  const rawList = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.data?.results)
      ? payload.data.results
      : [];

  const results = [];
  const seenUrls = new Set();
  for (const item of rawList) {
    const url = String(item?.url || item?.id || "").trim();
    if (!isSafeHttpUrl(url) || seenUrls.has(url)) continue;
    seenUrls.add(url);

    let snippet = "";
    if (provider === "exa") {
      if (Array.isArray(item?.highlights) && item.highlights.length > 0) {
        snippet = item.highlights.map((h) => String(h || "").trim()).filter(Boolean).join(" … ");
      } else if (typeof item?.text === "string") {
        snippet = item.text;
      } else if (typeof item?.summary === "string") {
        snippet = item.summary;
      }
    } else {
      snippet = String(item?.content ?? item?.snippet ?? item?.raw_content ?? "");
    }

    const cleanSnippet = snippet.replace(/\s+/g, " ").trim().slice(0, 650);
    const title = String(item?.title || url).replace(/\s+/g, " ").trim().slice(0, 180);
    const publishedDate = String(item?.publishedDate ?? item?.published_date ?? "").trim().slice(0, 32);

    results.push({
      title,
      url,
      snippet: cleanSnippet,
      publishedDate,
    });
  }
  return results;
}

/**
 * 结合用户问题与当前视频标题构造高相关搜索词。
 */
export function buildWebSearchQuery(question, videoTitle = "") {
  const q = String(question || "").replace(/\s+/g, " ").trim();
  const title = String(videoTitle || "")
    .replace(/[【】\[\]|｜]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  if (!q) return title;
  if (!title || q.length >= 60) return q.slice(0, 200);
  // 若问题较短且带有视频指代词，附带视频标题帮助检索引擎消歧
  const hasPronoun = /(这个|该视频|视频里|视频中|它|他们|这里|上面|刚刚|UP|博主|作者|背景|真假|真的吗|最新|价格|参数)/i.test(q);
  if (hasPronoun || q.length < 18) {
    return `${title} ${q}`.slice(0, 200);
  }
  return q.slice(0, 200);
}

/**
 * 把检索结果格式化为供大模型参考的编号资料块。
 */
export function formatWebSearchContext(results) {
  if (!Array.isArray(results) || results.length === 0) return "";
  const lines = results.map((item, idx) => {
    const datePart = item.publishedDate ? `（${item.publishedDate}）` : "";
    const snippetPart = item.snippet ? `\n摘要：${item.snippet}` : "";
    return `[${idx + 1}] ${item.title}${datePart}\n链接：${item.url}${snippetPart}`;
  });
  return lines.join("\n\n");
}

function sanitizeErrorText(text, apiKey) {
  let out = String(text || "");
  if (apiKey) out = out.split(apiKey).join("[已隐藏]");
  return out.replace(/(?:sk|tvly|exa)[-_][\w-]+/gi, "[已隐藏]").slice(0, 200);
}

/**
 * 执行联网搜索。支持外部 AbortSignal 与超时控制。
 */
export async function searchWebWithProvider(
  config,
  query,
  { signal, timeoutMs = WEB_SEARCH_TIMEOUT_MS } = {},
) {
  const normalized = normalizeWebSearchConfig(
    config?.provider ? {
      webSearchProvider: config.provider,
      webSearchApiKey: config.apiKey,
      webSearchBaseUrl: config.baseUrl,
      webSearchMaxResults: config.maxResults,
    } : config,
  );
  const label = WEB_SEARCH_PROVIDERS[normalized.provider]?.label || "联网搜索";
  if (!normalized.apiKey) {
    throw new Error(`请先在设置中填写 ${label} API Key`);
  }

  const req = buildWebSearchRequest(normalized, query);
  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort(signal.reason);
  };
  if (signal) {
    if (signal.aborted) {
      const err = new DOMException("已取消搜索", "AbortError");
      err.userAborted = true;
      throw err;
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = sanitizeErrorText(await response.text().catch(() => ""), normalized.apiKey);
      const statusText =
        response.status === 401 || response.status === 403
          ? "API Key 无效或无权限"
          : response.status === 429
            ? "触发限流或额度不足"
            : `HTTP ${response.status}`;
      throw new Error(`${label} 搜索失败（${statusText}）${detail ? `：${detail}` : ""}`);
    }
    const payload = await response.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      throw new Error(`${label} 返回了非 JSON 响应`);
    }
    const results = parseWebSearchResults(normalized.provider, payload);
    return {
      provider: normalized.provider,
      label,
      query: req.body.query,
      results,
    };
  } catch (error) {
    if (externallyAborted) {
      const err = new DOMException("已取消搜索", "AbortError");
      err.userAborted = true;
      throw err;
    }
    if (timedOut || error?.name === "AbortError") {
      throw new Error(`${label} 联网搜索超时（${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}

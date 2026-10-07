export const RESOURCE_PREFIX = "bili-digest-resource:/";

export function isBiliRequest(url) {
  const host = new URL(url).hostname;
  return ["bilibili.com", "hdslb.com", "bilivideo.com", "bilivideo.cn"].some(domain => host === domain || host.endsWith(`.${domain}`));
}

function parseHeaders(raw = "") {
  const headers = new Headers();
  for (const line of raw.split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index > 0) {
      try { headers.append(line.slice(0, index).trim(), line.slice(index + 1).trim()); } catch { /* 忽略无效代理头 */ }
    }
  }
  return headers;
}

/** 保持标准 fetch/Response 接口，把请求交给 Tampermonkey 后台避免 CORS。 */
export function createUserscriptFetch(gmRequest, resources = {}, { timeoutMs = 600_000 } = {}) {
  return async function userscriptFetch(input, init = {}) {
    const url = typeof input === "string" ? input : input.url || String(input);
    if (url.startsWith(RESOURCE_PREFIX)) {
      const path = url.slice(RESOURCE_PREFIX.length);
      if (!Object.hasOwn(resources, path)) return new Response("Resource not found", { status: 404 });
      return new Response(resources[path], { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname))) {
      throw new Error("只允许 HTTPS 接口和本机回环 HTTP 地址");
    }
    const signal = init.signal;
    const maxResponseBytes = Number(init.maxResponseBytes) > 0 ? Number(init.maxResponseBytes) : Infinity;
    if (signal?.aborted) throw new DOMException("请求已取消", "AbortError");
    const bili = isBiliRequest(url);
    const requestHeaders = new Headers(init.headers);
    if (bili) {
      // Headers.set 按大小写无关的名称覆盖，避免 GM 收到两个 referer / 缓存头。
      requestHeaders.set("Referer", "https://www.bilibili.com/");
      requestHeaders.set("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
      requestHeaders.set("Cache-Control", "no-cache");
      requestHeaders.set("Pragma", "no-cache");
    }
    const headers = Object.fromEntries(requestHeaders.entries());
    let streamRequest = false;
    if (typeof init.body === "string") {
      try { streamRequest = JSON.parse(init.body).stream === true; } catch { /* 非 JSON 请求体 */ }
    }
    return new Promise((resolve, reject) => {
      let handle;
      let resolved = false;
      let finished = false;
      let failed = false;
      let pendingStream;
      let streamReader;
      let streamController;
      let timer;
      const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); };
      const fail = error => {
        if (finished) return;
        failed = true;
        finished = true;
        cleanup();
        if (resolved) streamController?.error(error);
        else reject(error);
        handle?.abort();
        if (streamReader) streamReader.cancel().catch(() => {});
        else pendingStream?.cancel?.().catch(() => {});
      };
      const abort = () => {
        fail(signal?.reason || new DOMException("请求已取消", "AbortError"));
      };
      const responseOptions = response => ({ status: response.status, statusText: response.statusText || "", headers: parseHeaders(response.responseHeaders) });
      const checkSize = response => {
        if (finished) return false;
        if (!Number.isFinite(maxResponseBytes)) return true;
        const contentLength = Number(parseHeaders(response.responseHeaders).get("content-length"));
        const received = response.response?.byteLength ?? response.response?.size ?? 0;
        if (Math.max(contentLength, Number(response.loaded) || 0, received) > maxResponseBytes) {
          fail(Object.assign(new Error("音频超过当前直传大小上限，已中止下载，请使用较短的视频"), { name: "AudioSizeError" }));
          return false;
        }
        return true;
      };
      const startStream = response => {
        if (resolved || finished) return;
        try {
        if (response.response?.getReader) pendingStream = response.response;
        if (!pendingStream || !(response.status >= 100)) return;
        if ([204, 205, 304].includes(response.status)) {
          const wrappedResponse = new Response(null, responseOptions(response));
          finished = true;
          cleanup();
          pendingStream.cancel().catch(() => {});
          resolve(wrappedResponse);
          return;
        }
        const body = new ReadableStream({
          start(controller) { streamController = controller; streamReader = pendingStream.getReader(); },
          async pull(controller) {
            try {
              const { done, value } = await streamReader.read();
              if (finished) return;
              if (done) { finished = true; cleanup(); controller.close(); }
              else controller.enqueue(typeof value === "string" ? new TextEncoder().encode(value) : value);
            } catch (error) { fail(error); }
          },
          cancel() {
            finished = true;
            cleanup();
            handle?.abort();
            return streamReader?.cancel().catch(() => {});
          },
        });
        const wrappedResponse = new Response(body, responseOptions(response));
        resolved = true;
        resolve(wrappedResponse);
        } catch (error) { fail(error); }
      };
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => fail(new DOMException("请求超时", "TimeoutError")), timeoutMs);
      try {
        handle = gmRequest({
          url, method: init.method || "GET", headers, data: init.body,
          anonymous: !bili, nocache: true,
          // B站普通请求使用 XHR；AI 匿名请求与流式响应使用 GM fetch 通道。
          fetch: streamRequest || !bili,
          responseType: streamRequest ? "stream" : "arraybuffer",
          onloadstart: response => { if (checkSize(response) && streamRequest) startStream(response); },
          onreadystatechange: response => { if (checkSize(response) && streamRequest) startStream(response); },
          onprogress: response => { checkSize(response); },
          onload(response) {
            if (finished || resolved) return;
            if (!checkSize(response)) return;
            if (streamRequest) startStream(response);
            if (resolved) return;
            try {
              if (!(response.status >= 100)) throw new Error("油猴请求没有返回有效 HTTP 状态");
              const payload = response.response ?? response.responseText ?? "";
              finished = true;
              cleanup();
              resolve(new Response([204, 205, 304].includes(response.status) ? null : payload, responseOptions(response)));
            } catch (error) { finished = false; fail(error); }
          },
          onerror: () => fail(new Error("跨域请求失败，请检查接口地址、网络和油猴的 @connect 授权")),
          ontimeout: () => fail(new DOMException("请求超时", "TimeoutError")),
          onabort: () => fail(new DOMException("请求已取消", "AbortError")),
        });
        if (failed) handle?.abort();
        if (signal?.aborted) abort();
      } catch (error) { fail(error); }
    });
  };
}

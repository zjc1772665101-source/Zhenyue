/* 帧页 · 共享多 API Key 池与自动故障切换引擎 v0.9.1
 * 零 DOM 依赖，兼容 Chrome MV3 Service Worker、浏览器、油猴与 Node 单测。
 *
 * 设计要点：
 * - 单 Key 路径原样透传执行，保持既有报错语义与测试 100% 兼容；
 * - 多 Key 路径按健康度排序（未冷却优先，已冷却按最早到期兜底）；
 * - 遇到 429 / 402 / 401 / 403 或明确额度/余额/无效 Key 文案时自动切换并记忆冷却；
 * - 任何错误信息统一脱敏，绝不泄露任何一把明文 Key。
 */

const keyCooldowns = new Map();

/**
 * 解析字符串或数组形式的多把 API Key。
 * 支持换行、中英文逗号、中英文分号分隔；去空、去重、保持原有顺序。
 * @param {string | string[]} raw
 * @returns {string[]}
 */
export function parseApiKeyList(raw) {
  const parts = Array.isArray(raw)
    ? raw.flatMap((item) => String(item ?? "").split(/[\r\n,，;；]+/))
    : String(raw ?? "").split(/[\r\n,，;；]+/);
  const seen = new Set();
  const result = [];
  for (const part of parts) {
    const key = part.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

/**
 * 规范化为换行分隔的存储字符串；单 Key 保持纯单行，空输入返回 ""。
 * @param {string | string[]} input
 * @returns {string}
 */
export function formatApiKeyList(input) {
  return parseApiKeyList(input).join("\n");
}

/**
 * 掩码展示 API Key，避免在 UI 或日志中泄露明文。
 * @param {string} key
 * @returns {string}
 */
export function maskApiKey(key) {
  const k = String(key ?? "").trim();
  if (k.length < 10) return "****";
  return `${k.slice(0, 6)}…${k.slice(-4)}`;
}

/**
 * 对错误文本脱敏，替换已知 Key 列表及常见 sk-/gsk_ 格式令牌。
 * @param {string} text
 * @param {string[]} [keys]
 * @returns {string}
 */
export function redactSecrets(text, keys = []) {
  let out = String(text ?? "");
  for (const rawKey of keys) {
    const k = String(rawKey ?? "").trim();
    if (k && k.length >= 4) out = out.split(k).join("[已隐藏]");
  }
  return out.replace(/\b(?:sk|gsk)_[A-Za-z0-9_-]{6,}\b|\bsk-[A-Za-z0-9_-]{6,}\b/g, "[已隐藏]");
}

/**
 * 判定错误是否适合自动切换下一把 API Key，并给出对应冷却时长。
 */
export function classifyFailoverError({
  status = 0,
  message = "",
  userAborted = false,
  name = "",
} = {}) {
  const code = Number(status) || 0;
  if (userAborted || name === "AbortError" || code === 413) {
    return { eligible: false, cooldownMs: 0, reason: "" };
  }
  if (code === 429) {
    return { eligible: true, cooldownMs: 10 * 60_000, reason: "限流或额度耗尽 (HTTP 429)" };
  }
  if (code === 402) {
    return { eligible: true, cooldownMs: 60 * 60_000, reason: "余额不足 (HTTP 402)" };
  }
  if (code === 401 || code === 403) {
    return { eligible: true, cooldownMs: 30 * 60_000, reason: `鉴权受限 (HTTP ${code})` };
  }
  if (code !== 400 && code !== 404) {
    const msg = String(message || "");
    if (
      /insufficient[\s_-]*quota|quota[\s_-]*exceeded|rate[\s_-]*limit|too many requests|insufficient[\s_-]*balance|billing|credit.*exhausted|invalid[\s_-]*api[\s_-]*key|api[\s_-]*key.*invalid|unauthorized|额度|余额不足|配额|欠费|限流/i.test(
        msg,
      )
    ) {
      if (/balance|credit|billing|insufficient|欠费|余额/i.test(msg)) {
        return { eligible: true, cooldownMs: 60 * 60_000, reason: "额度或余额不足" };
      }
      if (/invalid|unauthorized/i.test(msg)) {
        return { eligible: true, cooldownMs: 30 * 60_000, reason: "Key 无效或无权限" };
      }
      return { eligible: true, cooldownMs: 10 * 60_000, reason: "限流或配额耗尽" };
    }
  }
  return { eligible: false, cooldownMs: 0, reason: "" };
}

function getPoolMap(poolId) {
  let pool = keyCooldowns.get(poolId);
  if (!pool) {
    pool = new Map();
    keyCooldowns.set(poolId, pool);
  }
  return pool;
}

/**
 * 清除指定池（或全部池）的 Key 冷却状态。
 * @param {string} [poolId]
 */
export function clearKeyPoolCooldown(poolId) {
  if (poolId === undefined || poolId === null) {
    keyCooldowns.clear();
    return;
  }
  keyCooldowns.delete(poolId);
}

/**
 * 按健康度排序：未冷却 Key 按原始顺序在前；冷却中 Key 按最早到期时间升序在后兜底。
 */
export function orderKeysByHealth(poolId, keys, now = Date.now()) {
  const list = parseApiKeyList(keys);
  const pool = keyCooldowns.get(poolId);
  const entries = list.map((key, originalIndex) => {
    const until = pool?.get(key) || 0;
    const cooled = until > now;
    if (!cooled && until > 0) pool?.delete(key);
    return { key, originalIndex, cooled, until: cooled ? until : 0 };
  });
  const healthy = entries.filter((e) => !e.cooled);
  const cooling = entries.filter((e) => e.cooled).sort((a, b) => a.until - b.until);
  return [...healthy, ...cooling].map(({ key, originalIndex, cooled }) => ({
    key,
    originalIndex,
    cooled,
  }));
}

/**
 * 使用多 Key 池执行异步请求，遇到可切换故障自动轮换下一把 Key。
 */
export async function executeWithKeyPool({
  poolId = "default",
  keys,
  run,
  onSwitch,
  signal,
  canRetryAfterError,
} = {}) {
  const list = parseApiKeyList(keys);
  if (!list.length) {
    throw new Error("未配置可用的 API Key");
  }
  if (list.length === 1) {
    const value = await run(list[0], { index: 0, total: 1 });
    keyCooldowns.get(poolId)?.delete(list[0]);
    return { value, keyIndex: 0, total: 1, switchedCount: 0 };
  }

  const ordered = orderKeysByHealth(poolId, list);
  const pool = getPoolMap(poolId);
  const summaries = [];
  let lastError = null;
  let switchedCount = 0;

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    try {
      const value = await run(item.key, { index: item.originalIndex, total: list.length });
      pool.delete(item.key);
      return { value, keyIndex: item.originalIndex, total: list.length, switchedCount };
    } catch (err) {
      lastError = err;
      if (signal?.aborted || err?.userAborted) throw err;
      if (typeof canRetryAfterError === "function" && !canRetryAfterError(err)) throw err;

      const cls = classifyFailoverError({
        status: err?.httpStatus || 0,
        message: err?.message || "",
        userAborted: err?.userAborted,
        name: err?.name || "",
      });
      if (!cls.eligible) throw err;

      pool.set(item.key, Date.now() + cls.cooldownMs);
      const brief = redactSecrets(cls.reason || err?.message || "请求失败", list).slice(0, 80);
      summaries.push(`#${item.originalIndex + 1} ${maskApiKey(item.key)}：${brief}`);

      if (i + 1 < ordered.length) {
        const nextItem = ordered[i + 1];
        switchedCount++;
        onSwitch?.({
          fromIndex: item.originalIndex,
          toIndex: nextItem.originalIndex,
          total: list.length,
          reason: cls.reason,
        });
      }
    }
  }

  const summaryError = new Error(
    `已尝试 ${list.length} 个 Key 均失败：${redactSecrets(summaries.join("；"), list)}`,
  );
  if (lastError?.httpStatus) summaryError.httpStatus = lastError.httpStatus;
  summaryError.allKeysFailed = true;
  throw summaryError;
}

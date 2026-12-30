/**
 * 帧阅 (Zhenyue) 公开 Release 版本检查工具（零后台静默轮询，仅手动触发）。
 */

export const GITHUB_REPO = "zjc1772665101-source/Zhenyue";
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const LATEST_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const USERSCRIPT_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/zhenye.user.js`;
export const USERSCRIPT_META_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/zhenye.meta.js`;

const SAFE_RELEASE_PREFIX = `https://github.com/${GITHUB_REPO}/`;

/**
 * 去除前导 v/V、空白及预发布/构建后缀，规范化为可比对的数字点分版本串。
 * 无效输入返回空字符串。
 */
export function normalizeVersion(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^[vV]/, "")
    .split(/[-+]/)[0]
    .trim();
  if (!/^\d+(?:\.\d+)*$/.test(cleaned)) return "";
  return cleaned;
}

/**
 * 按语义数字段比较两个版本号：a > b 返回 1，a < b 返回 -1，相等返回 0。
 */
export function compareVersions(a, b) {
  const na = normalizeVersion(a);
  const nb = normalizeVersion(b);
  if (!na && !nb) return 0;
  if (!na) return -1;
  if (!nb) return 1;
  const pa = na.split(".").map((n) => Number.parseInt(n, 10));
  const pb = nb.split(".").map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * 严格限定链接必须是本仓库的 HTTPS GitHub 页面或 Release 资产，防止外部响应注入恶意链接。
 */
export function isSafeGithubReleaseUrl(url) {
  try {
    const parsed = new URL(String(url ?? ""));
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "github.com" &&
      parsed.href.startsWith(SAFE_RELEASE_PREFIX)
    );
  } catch {
    return false;
  }
}

/**
 * 查询 GitHub 公开 Releases API 获取最新版本信息。
 */
export async function checkLatestRelease({
  currentVersion = "0.0.0",
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
} = {}) {
  if (typeof fetchImpl !== "function") {
    throw new Error("当前环境不支持网络请求");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 10_000));

  let response;
  try {
    response = await fetchImpl(LATEST_API_URL, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("检查更新超时，请稍后重试");
    }
    throw new Error("无法连接 GitHub，请检查网络或代理设置");
  } finally {
    clearTimeout(timer);
  }

  if (!response?.ok) {
    const status = Number(response?.status) || 0;
    if (status === 403 || status === 429) {
      throw new Error("GitHub 接口访问受限（限流），请稍后重试");
    }
    throw new Error(`检查更新失败（HTTP ${status || "未知"}）`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("GitHub 返回格式异常");
  }

  const latestVersion = normalizeVersion(data?.tag_name || data?.name);
  if (!latestVersion) {
    throw new Error("未解析到有效的最新版本号");
  }
  const normalizedCurrent = normalizeVersion(currentVersion) || "0.0.0";
  const releaseUrl = isSafeGithubReleaseUrl(data?.html_url)
    ? data.html_url
    : RELEASES_PAGE_URL;

  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const userscriptAsset = assets.find(
    (item) => item?.name === "zhenye.user.js" && isSafeGithubReleaseUrl(item?.browser_download_url),
  );
  const userscriptUrl = userscriptAsset
    ? userscriptAsset.browser_download_url
    : USERSCRIPT_DOWNLOAD_URL;

  return {
    currentVersion: normalizedCurrent,
    latestVersion,
    hasUpdate: compareVersions(latestVersion, normalizedCurrent) > 0,
    releaseUrl,
    userscriptUrl,
    publishedAt: typeof data?.published_at === "string" ? data.published_at : "",
    releaseName: typeof data?.name === "string" ? data.name : `v${latestVersion}`,
  };
}

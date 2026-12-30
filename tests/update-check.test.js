import test from "node:test";
import assert from "node:assert/strict";
import {
  LATEST_API_URL,
  RELEASES_PAGE_URL,
  USERSCRIPT_DOWNLOAD_URL,
  normalizeVersion,
  compareVersions,
  isSafeGithubReleaseUrl,
  checkLatestRelease,
} from "../lib/update-check.js";

test("normalizeVersion 与 compareVersions 正确处理前导 v、后缀与跨位数对比", () => {
  assert.equal(normalizeVersion("v0.9.13"), "0.9.13");
  assert.equal(normalizeVersion(" V1.2.3-beta.1 "), "1.2.3");
  assert.equal(normalizeVersion("0.9.13+build.4"), "0.9.13");
  assert.equal(normalizeVersion("not-a-version"), "");

  assert.equal(compareVersions("0.9.13", "0.9.9"), 1);
  assert.equal(compareVersions("1.0.0", "0.9.99"), 1);
  assert.equal(compareVersions("v0.9.13", "0.9.13"), 0);
  assert.equal(compareVersions("0.9.12", "0.9.13"), -1);
  assert.equal(compareVersions("0.9", "0.9.0"), 0);
  assert.equal(compareVersions("invalid", "0.9.13"), -1);
  assert.equal(compareVersions("invalid", "bad"), 0);
});

test("isSafeGithubReleaseUrl 仅放行本仓库 HTTPS GitHub 链接", () => {
  assert.equal(isSafeGithubReleaseUrl(RELEASES_PAGE_URL), true);
  assert.equal(isSafeGithubReleaseUrl(USERSCRIPT_DOWNLOAD_URL), true);
  assert.equal(
    isSafeGithubReleaseUrl("https://github.com/zjc1772665101-source/Zhenyue/releases/tag/v0.9.14"),
    true,
  );
  assert.equal(isSafeGithubReleaseUrl("javascript:alert(1)"), false);
  assert.equal(isSafeGithubReleaseUrl("http://github.com/zjc1772665101-source/Zhenyue/releases"), false);
  assert.equal(isSafeGithubReleaseUrl("https://evil.example/zjc1772665101-source/Zhenyue/releases"), false);
  assert.equal(isSafeGithubReleaseUrl("https://github.com/other/Zhenyue/releases"), false);
});

test("checkLatestRelease 识别新版、当前最新与恶意 URL 安全回退", async () => {
  let calledUrl = "";
  const hasNew = await checkLatestRelease({
    currentVersion: "0.9.13",
    fetchImpl: async (url) => {
      calledUrl = url;
      return new Response(
        JSON.stringify({
          tag_name: "v0.9.14",
          name: "帧阅 v0.9.14",
          published_at: "2026-12-31T00:00:00Z",
          html_url: "https://github.com/zjc1772665101-source/Zhenyue/releases/tag/v0.9.14",
          assets: [
            {
              name: "zhenye.user.js",
              browser_download_url: "https://github.com/zjc1772665101-source/Zhenyue/releases/download/v0.9.14/zhenye.user.js",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });
  assert.equal(calledUrl, LATEST_API_URL);
  assert.equal(hasNew.hasUpdate, true);
  assert.equal(hasNew.latestVersion, "0.9.14");
  assert.equal(
    hasNew.userscriptUrl,
    "https://github.com/zjc1772665101-source/Zhenyue/releases/download/v0.9.14/zhenye.user.js",
  );

  const upToDate = await checkLatestRelease({
    currentVersion: "v0.9.13",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          tag_name: "v0.9.13",
          html_url: "https://evil.example/phish",
          assets: [{ name: "zhenye.user.js", browser_download_url: "javascript:alert(1)" }],
        }),
        { status: 200 },
      ),
  });
  assert.equal(upToDate.hasUpdate, false);
  assert.equal(upToDate.releaseUrl, RELEASES_PAGE_URL);
  assert.equal(upToDate.userscriptUrl, USERSCRIPT_DOWNLOAD_URL);
});

test("checkLatestRelease 处理 403 限流与超时中止", async () => {
  await assert.rejects(
    () =>
      checkLatestRelease({
        currentVersion: "0.9.13",
        fetchImpl: async () => new Response("rate limit", { status: 403 }),
      }),
    /限流/,
  );

  await assert.rejects(
    () =>
      checkLatestRelease({
        currentVersion: "0.9.13",
        timeoutMs: 1000,
        fetchImpl: async () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          throw err;
        },
      }),
    /超时/,
  );
});

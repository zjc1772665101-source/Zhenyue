import test from "node:test";
import assert from "node:assert/strict";
import {
  parseApiKeyList,
  formatApiKeyList,
  maskApiKey,
  redactSecrets,
  classifyFailoverError,
  clearKeyPoolCooldown,
  orderKeysByHealth,
  executeWithKeyPool,
} from "../lib/key-pool.js";

test("parseApiKeyList / formatApiKeyList 支持多种分隔符并去重保序", () => {
  const raw = "  sk-alpha11111, sk-beta22222\nsk-gamma33333；sk-alpha11111;  ，  \r\n sk-delta44444  ";
  assert.deepEqual(parseApiKeyList(raw), [
    "sk-alpha11111",
    "sk-beta22222",
    "sk-gamma33333",
    "sk-delta44444",
  ]);
  assert.equal(formatApiKeyList("  sk-only12345  "), "sk-only12345");
  assert.equal(formatApiKeyList(["a", "b", "a"]), "a\nb");
  assert.equal(formatApiKeyList(" , ; \n "), "");
});

test("maskApiKey 与 redactSecrets 严格隐藏明文 Key", () => {
  assert.equal(maskApiKey("sk-1234567890abcd"), "sk-123…abcd");
  assert.equal(maskApiKey("short"), "****");
  const redacted = redactSecrets("failed sk-secretA123 and gsk_secretB456 and rawtokenXYZ", [
    "rawtokenXYZ",
  ]);
  assert.equal(redacted.includes("sk-secretA123"), false);
  assert.equal(redacted.includes("gsk_secretB456"), false);
  assert.equal(redacted.includes("rawtokenXYZ"), false);
});

test("classifyFailoverError 精准区分可切换错误与不可切换错误", () => {
  assert.equal(classifyFailoverError({ status: 429 }).eligible, true);
  assert.equal(classifyFailoverError({ status: 402 }).eligible, true);
  assert.equal(classifyFailoverError({ status: 401 }).eligible, true);
  assert.equal(classifyFailoverError({ status: 403 }).eligible, true);
  assert.equal(
    classifyFailoverError({ status: 200, message: "insufficient_quota for project" }).eligible,
    true,
  );
  assert.equal(classifyFailoverError({ status: 200, message: "账户余额不足" }).eligible, true);
  assert.equal(classifyFailoverError({ status: 400, message: "quota invalid param" }).eligible, false);
  assert.equal(classifyFailoverError({ status: 413, message: "too large" }).eligible, false);
  assert.equal(classifyFailoverError({ status: 429, userAborted: true }).eligible, false);
  assert.equal(classifyFailoverError({ name: "AbortError", status: 429 }).eligible, false);
});

test("executeWithKeyPool 在 429 时自动切换并记忆冷却顺序", async () => {
  clearKeyPoolCooldown();
  const switches = [];
  const tried = [];
  const keys = ["sk-keyone111111", "sk-keytwo222222", "sk-keythr333333"];

  const first = await executeWithKeyPool({
    poolId: "test-pool",
    keys,
    onSwitch: (info) => switches.push(info),
    run: async (key) => {
      tried.push(key);
      if (key === keys[0]) {
        const err = new Error("HTTP 429 rate limit");
        err.httpStatus = 429;
        throw err;
      }
      return `ok:${key}`;
    },
  });
  assert.equal(first.value, `ok:${keys[1]}`);
  assert.equal(first.keyIndex, 1);
  assert.equal(first.switchedCount, 1);
  assert.deepEqual(tried, [keys[0], keys[1]]);
  assert.equal(switches.length, 1);
  assert.equal(switches[0].fromIndex, 0);
  assert.equal(switches[0].toIndex, 1);

  // 下一次请求应自动跳过仍在冷却中的 key[0]，优先尝试 key[1]
  const ordered = orderKeysByHealth("test-pool", keys);
  assert.equal(ordered[0].key, keys[1]);
  assert.equal(ordered.at(-1).key, keys[0]);
  assert.equal(ordered.at(-1).cooled, true);

  clearKeyPoolCooldown("test-pool");
  assert.equal(orderKeysByHealth("test-pool", keys)[0].key, keys[0]);
});

test("executeWithKeyPool：全部耗尽脱敏汇总；400 不切换；单 Key 保留原错误", async () => {
  clearKeyPoolCooldown();
  const keys = ["sk-failone111111", "sk-failtwo222222"];
  await assert.rejects(
    executeWithKeyPool({
      poolId: "all-fail",
      keys,
      run: async (key) => {
        const err = new Error(`quota exceeded for ${key}`);
        err.httpStatus = 429;
        throw err;
      },
    }),
    (err) =>
      err.allKeysFailed === true &&
      err.message.includes("已尝试 2 个 Key 均失败") &&
      !err.message.includes(keys[0]) &&
      !err.message.includes(keys[1]),
  );

  let calls400 = 0;
  await assert.rejects(
    executeWithKeyPool({
      poolId: "no-switch-400",
      keys,
      run: async () => {
        calls400++;
        const err = new Error("bad parameter");
        err.httpStatus = 400;
        throw err;
      },
    }),
    /bad parameter/,
  );
  assert.equal(calls400, 1);

  await assert.rejects(
    executeWithKeyPool({
      poolId: "single-key",
      keys: [keys[0]],
      run: async () => {
        const err = new Error("original single error");
        err.httpStatus = 429;
        throw err;
      },
    }),
    (err) => err.message === "original single error" && !err.allKeysFailed,
  );
});

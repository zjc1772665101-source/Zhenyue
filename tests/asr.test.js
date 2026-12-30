import test from "node:test";
import assert from "node:assert/strict";
import { transcribeGroqAudio, testGroqApiKey } from "../lib/asr.js";
import { clearKeyPoolCooldown } from "../lib/key-pool.js";

async function withMockFetch(handler, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test("transcribeGroqAudio 在 429 时自动切换下一个 Groq Key 并重建 FormData", async () => {
  clearKeyPoolCooldown("groq-asr");
  const auths = [];
  const bodies = [];
  const switches = [];
  const blob = new Blob(["fake-audio"], { type: "audio/mp4" });

  await withMockFetch(async (_url, init) => {
    auths.push(init.headers.Authorization);
    bodies.push(init.body);
    if (auths.length === 1) {
      return new Response(JSON.stringify({ error: { message: "Rate limit exceeded" } }), {
        status: 429,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        language: "zh",
        duration: 5,
        segments: [{ start: 0, end: 5, text: "你好世界" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }, async () => {
    const res = await transcribeGroqAudio({
      apiKey: "gsk_first111111\ngsk_second222222",
      blob,
      onKeySwitch: (info) => switches.push(info),
    });
    assert.deepEqual(auths, ["Bearer gsk_first111111", "Bearer gsk_second222222"]);
    assert.notEqual(bodies[0], bodies[1]);
    assert.equal(switches.length, 1);
    assert.equal(res.usedKeyIndex, 1);
    assert.equal(res.totalKeys, 2);
    assert.equal(res.segments[0].content, "你好世界");
  });
});

test("transcribeGroqAudio 遇 413 文件过大不切换 Key", async () => {
  clearKeyPoolCooldown("groq-asr");
  let calls = 0;
  const blob = new Blob(["fake-audio"], { type: "audio/mp4" });

  await withMockFetch(async () => {
    calls++;
    return new Response(JSON.stringify({ error: { message: "file too large" } }), {
      status: 413,
      headers: { "content-type": "application/json" },
    });
  }, async () => {
    await assert.rejects(
      transcribeGroqAudio({
        apiKey: "gsk_first111111,gsk_second222222",
        blob,
      }),
      /25 MB/,
    );
    assert.equal(calls, 1);
  });
});

test("testGroqApiKey 兼容单 Key 与多 Key 逐把检测", async () => {
  await withMockFetch(async (_url, init) => {
    if (init.headers.Authorization === "Bearer gsk_bad11111111") {
      return new Response(JSON.stringify({ error: { message: "Invalid API key" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ data: [{ id: "whisper-large-v3" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }, async () => {
    const single = await testGroqApiKey("gsk_good22222222");
    assert.deepEqual(single, { available: true });

    const multi = await testGroqApiKey("gsk_bad11111111\ngsk_good22222222");
    assert.equal(multi.available, true);
    assert.equal(multi.total, 2);
    assert.equal(multi.validCount, 1);
    assert.equal(multi.results[0].ok, false);
    assert.equal(multi.results[1].ok, true);
    assert.equal(multi.results[0].masked.includes("gsk_bad11111111"), false);
  });
});

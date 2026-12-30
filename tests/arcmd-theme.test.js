import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCMD_SPACES,
  ARCMD_PAPERS,
  ARCMD_PRESET_PAGES,
  DEFAULT_SPACE_ID,
  DEFAULT_PAPER_ID,
  ARC_GRAIN_URI,
  ARC_PAPER_GRAIN_URI,
  getArcSpace,
  getArcPaper,
  clamp01,
  normalizeCustomColors,
  hexToPadPoint,
  padPointToHex,
  shiftHexHue,
  deriveAccentFromHex,
  computeArcSpaceVars,
} from "../lib/arcmd-theme.js";

test("ArcMD 空间、纸张与 4 页预设色板键名有效且无纯白", () => {
  assert.equal(ARCMD_SPACES.length, 6);
  const ids = new Set(ARCMD_SPACES.map((s) => s.id));
  assert.deepEqual([...ids], ["lapis", "cinabre", "malachite", "turquoise", "amethyste", "obsidian"]);
  assert.equal(getArcSpace("unknown").id, DEFAULT_SPACE_ID);

  assert.equal(ARCMD_PAPERS.length, 4);
  assert.deepEqual(ARCMD_PAPERS.map((p) => p.id), ["warm", "sepia", "sage", "stone"]);
  assert.equal(getArcPaper("unknown").id, DEFAULT_PAPER_ID);

  assert.equal(ARCMD_PRESET_PAGES.length, 4);
  assert.equal(ARCMD_PRESET_PAGES[1].id, "drab");
  for (const page of ARCMD_PRESET_PAGES) {
    assert.equal(page.swatches.length, 9);
    for (const group of page.swatches) {
      for (const hex of group) assert.notEqual(hex.toUpperCase(), "#FFFFFF");
    }
  }

  assert.equal(clamp01(-2), 0);
  assert.equal(clamp01(9), 1);
  assert.match(ARC_GRAIN_URI, /^data:image\/svg\+xml;utf8,/);
  assert.match(ARC_PAPER_GRAIN_URI, /^data:image\/svg\+xml;utf8,/);
});

test("2D 色盘坐标映射与 1–3 色自定义渐变计算正确", () => {
  assert.deepEqual(normalizeCustomColors(["#7aa982", "bad", "#b16d40", "#d7b35d", "#226149"]), [
    "#7AA982",
    "#B16D40",
    "#D7B35D",
  ]);
  const pt = hexToPadPoint("#7AA982");
  assert.ok(pt.x >= 0.08 && pt.x <= 0.92);
  assert.ok(pt.y >= 0.1 && pt.y <= 0.9);
  assert.match(padPointToHex(pt.x, pt.y, false), /^#[0-9A-F]{6}$/);
  assert.match(shiftHexHue("#7AA982", 38), /^#[0-9A-F]{6}$/);
  assert.match(deriveAccentFromHex("#7AA982", false), /^#[0-9A-F]{6}$/);

  const custom2 = computeArcSpaceVars({
    customColors: ["#7AA982", "#B16D40"],
    isDark: true,
    intensity: 0.85,
    noise: 0.65,
  });
  assert.match(custom2["--arc-frame-bg"], /^linear-gradient\(180deg,/);
  assert.ok(Number(custom2["--arc-grain-opacity"]) >= 0.14);
  assert.ok(Number(custom2["--arc-paper-grain-opacity"]) >= 0.06);

  const custom3 = computeArcSpaceVars({
    customColors: ["#CDCCA4", "#7AA982", "#226149"],
    isDark: false,
    intensity: 0.8,
    noise: 1,
  });
  assert.ok(custom3["--arc-frame-bg"].includes("50%"));
  assert.equal(custom3["--arc-grain-opacity"], "0.200");
  assert.equal(custom3["--arc-paper-grain-opacity"], "0.140");
});

test("computeArcSpaceVars 避免纯白纸面与电光蓝/紫并输出增强纸纹令牌", () => {
  const banned = new Set(["#FFFFFF", "#336DF4", "#4C88FF", "#6E56CF", "#9D8BFF"]);
  for (const space of ARCMD_SPACES) {
    for (const paper of ARCMD_PAPERS) {
      const light = computeArcSpaceVars({
        spaceId: space.id,
        paperId: paper.id,
        isDark: false,
        intensity: 0.82,
        noise: 0.65,
      });
      const dark = computeArcSpaceVars({
        spaceId: space.id,
        paperId: paper.id,
        isDark: true,
        intensity: 0.82,
        noise: 0.65,
      });
      assert.equal(banned.has(light["--paper-bg"].toUpperCase()), false);
      assert.equal(banned.has(light["--accent"].toUpperCase()), false);
      assert.equal(banned.has(dark["--accent"].toUpperCase()), false);
      assert.ok(Number(light["--arc-grain-opacity"]) >= 0.1);
      assert.ok(Number(dark["--arc-grain-opacity"]) >= 0.14);
      assert.ok(Number(light["--arc-paper-grain-opacity"]) >= 0.05);
      assert.ok(Number(dark["--arc-paper-grain-opacity"]) >= 0.06);
    }
  }
  const zeroNoise = computeArcSpaceVars({ spaceId: "lapis", paperId: "warm", isDark: false, intensity: 0, noise: 0 });
  assert.equal(zeroNoise["--arc-grain-opacity"], "0.000");
  assert.equal(zeroNoise["--arc-paper-grain-opacity"], "0.000");
  assert.notEqual(zeroNoise["--arc-frame-top"].toUpperCase(), "#FFFFFF");

  const frameOnlyLight = computeArcSpaceVars({ spaceId: "lapis", paperId: "warm", isDark: false, intensity: 0.82, noise: 0.65, grainMode: "frame" });
  assert.ok(Number(frameOnlyLight["--arc-grain-opacity"]) > 0.1);
  assert.equal(frameOnlyLight["--arc-paper-grain-opacity"], "0.000");

  const frameOnlyDark = computeArcSpaceVars({ spaceId: "lapis", paperId: "warm", isDark: true, intensity: 0.82, noise: 0.65, grainMode: "frame" });
  assert.ok(Number(frameOnlyDark["--arc-grain-opacity"]) > 0.15);
  assert.equal(frameOnlyDark["--arc-paper-grain-opacity"], "0.000");

  const bothDark = computeArcSpaceVars({ spaceId: "lapis", paperId: "warm", isDark: true, intensity: 0.82, noise: 0.65, grainMode: "all" });
  assert.ok(Number(bothDark["--arc-paper-grain-opacity"]) > 0.08);
});

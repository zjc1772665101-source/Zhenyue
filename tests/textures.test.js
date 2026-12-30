import test from "node:test";
import assert from "node:assert/strict";
import {
  TEXTURES,
  DEFAULT_TEXTURE_ID,
  FEATURED_TEXTURE_IDS,
  getTextureById,
  buildTextureSvgDataUri,
  computeAccentPalette,
} from "../lib/zhenye-textures.js";

test("材质图谱包含 00 液态玻璃与全部 01–20 法式参考材质且编号唯一", () => {
  assert.equal(TEXTURES.length, 21);
  const ids = new Set(TEXTURES.map((t) => t.id));
  const nums = new Set(TEXTURES.map((t) => t.num));
  assert.equal(ids.size, 21);
  assert.equal(nums.size, 21);
  for (let i = 0; i <= 20; i++) {
    assert.ok(nums.has(String(i).padStart(2, "0")), `缺少编号 ${i}`);
  }
  assert.ok(ids.has(DEFAULT_TEXTURE_ID));
  for (const fid of FEATURED_TEXTURE_IDS) {
    assert.ok(ids.has(fid), `精选材质缺失: ${fid}`);
  }
});

test("每种材质在 tile/swatch/emblem 模式下均生成零外链合法内联 SVG Data-URI", () => {
  for (const tex of TEXTURES) {
    for (const mode of ["tile", "swatch", "emblem"]) {
      const uri = buildTextureSvgDataUri(tex.id, tex.lightInk, { mode });
      assert.match(uri, /^data:image\/svg\+xml;utf8,%3Csvg /);
      const withoutXmlns = uri.replaceAll("http://www.w3.org/2000/svg", "");
      assert.ok(!/https?:\/\//i.test(withoutXmlns), `${tex.id} 不得含外链`);
      assert.ok(uri.length > 100 && uri.length < 12000, `${tex.id} SVG 尺寸异常: ${uri.length}`);
    }
    const lightPal = computeAccentPalette(tex.lightInk, false, tex.darkText);
    const darkPal = computeAccentPalette(tex.darkInk, true, tex.darkText);
    assert.equal(lightPal["--accent"], tex.lightInk);
    assert.equal(darkPal["--accent"], tex.darkInk);
    assert.equal(getTextureById(tex.id).id, tex.id);
  }
});

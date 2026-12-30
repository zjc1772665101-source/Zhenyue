import test from "node:test";
import assert from "node:assert/strict";
import { GAP, freeZones, chooseCard, fitCard, overlaps, unionRects, isPlayerFullscreenLike, isInBelowMagnetZone, computeToolbarRecommendSlot, isInToolbarSlotMagnet } from "../lib/companion-layout.js";

const p = { left: 40, top: 160, right: 910, bottom: 650 };

test("automatic desk never covers the media rectangle and preserves safe margin", () => {
  const b = chooseCard(freeZones(1440, 900, p), { w: 520, h: 620, x: 0, y: 160 });
  assert.equal(b.zone, "right");
  assert.ok(!overlaps(b, p));
  assert.equal(b.x, p.right + GAP);
});

test("no parallel space causes inline fallback even with space below", () => {
  assert.equal(chooseCard(freeZones(920, 1000, { left: 4, top: 100, right: 916, bottom: 500 }), { w: 520, h: 620 }), null);
});

test("manual drag when video widens still falls back below instead of floating above/below", () => {
  const wide = { left: 16, top: 100, right: 1264, bottom: 600 };
  const z = freeZones(1280, 960, wide);
  assert.equal(chooseCard(z, { w: 460, h: 600, x: 700, y: 620 }, { manual: true }), null);
});

test("manual drag across video clamps into an available safe rectangle", () => {
  const z = freeZones(1440, 900, p);
  for (let x = -100; x < 1600; x += 37) {
    for (let y = -100; y < 1000; y += 53) {
      const b = chooseCard(z, { w: 1000, h: 900, x, y }, { manual: true });
      assert.ok(b && !overlaps(b, p));
      assert.ok(b.x >= 18 && b.y >= 18 && b.x + b.w <= 1422 && b.y + b.h <= 882);
    }
  }
});

test("folded strip fits a much smaller safe lane without obstructing playback", () => {
  const p2 = { left: 10, top: 40, right: 990, bottom: 890 };
  const z = freeZones(1280, 960, p2);
  assert.equal(chooseCard(z, { w: 520, h: 600 }), null);
  const b = chooseCard(z, { w: 520, h: 600 }, { folded: true });
  assert.ok(b && !overlaps(b, p2));
  assert.equal(b.w, 258);
  assert.equal(b.h, 48);
  const fullWide = chooseCard(freeZones(1440, 900, p), { w: 520, h: 600 }, { folded: true });
  assert.equal(fullWide.w, 296);
  assert.equal(fullWide.h, 48);
  const compact = chooseCard(z, { w: 520, h: 600 }, { folded: true, compactMini: true });
  assert.ok(compact && !overlaps(compact, p2));
  assert.equal(compact.w, 60);
  assert.equal(compact.h, 38);
});

test("snaps to nearby safe edge without crossing it", () => {
  const z = { name: "right", x: 930, y: 12, w: 500, h: 860 };
  const b = fitCard(z, 370, 420, 943, 25, { snap: true });
  assert.deepEqual(b, { x: 930, y: 12, w: 370, h: 420, zone: "right" });
});

test("tiny and full viewport player never creates phantom safe zones", () => {
  const z = freeZones(320, 480, { left: 0, top: 0, right: 320, bottom: 480 });
  assert.deepEqual(z, []);
  assert.equal(chooseCard(z, { w: 320, h: 480 }, { manual: true, folded: true }), null);
});

test("unionRects merges player and sending bar into one exclusion zone", () => {
  const u = unionRects([
    { left: 40, top: 120, width: 880, height: 495 },
    { left: 40, top: 615, width: 880, height: 48 },
  ]);
  assert.deepEqual(u, { left: 40, top: 120, right: 920, bottom: 663, width: 880, height: 543 });
});

test("isPlayerFullscreenLike detects web fullscreen geometry accurately", () => {
  assert.equal(isPlayerFullscreenLike(1440, 900, { width: 1440, height: 860 }), true);
  assert.equal(isPlayerFullscreenLike(1440, 900, { width: 920, height: 520 }), false);
});

test("isInBelowMagnetZone matches toolbar lane and rejects side drag or missing player", () => {
  const player = { left: 40, top: 120, right: 920, bottom: 620, width: 880, height: 500 };
  const toolbar = { left: 40, top: 628, right: 920, bottom: 682, width: 880, height: 54 };
  const hit = isInBelowMagnetZone({ x: 480, y: 650 }, player, toolbar);
  assert.equal(hit.matched, true);
  assert.deepEqual(hit.previewRect, { x: 40, y: 690, w: 880, h: 64 });

  const hitNoToolbar = isInBelowMagnetZone({ x: 300, y: 660 }, player, null);
  assert.equal(hitNoToolbar.matched, true);
  assert.deepEqual(hitNoToolbar.previewRect, { x: 40, y: 628, w: 880, h: 64 });

  assert.deepEqual(isInBelowMagnetZone({ x: 1120, y: 650 }, player, toolbar), { matched: false, previewRect: null });
  assert.deepEqual(isInBelowMagnetZone({ x: 480, y: 300 }, player, toolbar), { matched: false, previewRect: null });
  assert.deepEqual(isInBelowMagnetZone({ x: 480, y: 650 }, null, null), { matched: false, previewRect: null });
  assert.deepEqual(isInBelowMagnetZone(null, player, toolbar), { matched: false, previewRect: null });

  const deepFolded = isInBelowMagnetZone({ x: 480, y: toolbar.bottom + 220 }, player, toolbar, { folded: true, viewportHeight: 1200 });
  assert.equal(deepFolded.matched, true);
  assert.deepEqual(deepFolded.previewRect, { x: 40, y: 690, w: 880, h: 64 });

  const onlyToolbar = isInBelowMagnetZone({ x: 480, y: 650 }, null, toolbar);
  assert.equal(onlyToolbar.matched, true);
  assert.deepEqual(onlyToolbar.previewRect, { x: 40, y: 690, w: 880, h: 64 });

  assert.deepEqual(isInBelowMagnetZone({ x: 1120, y: toolbar.bottom + 220 }, player, toolbar, { folded: true, viewportHeight: 1200 }), { matched: false, previewRect: null });
});

test("computeToolbarRecommendSlot centers capsule between left and right toolbar items with local magnet", () => {
  const tb = { left: 40, top: 628, right: 920, bottom: 682, width: 880, height: 54 };
  const tbLeft = { left: 40, top: 641, right: 410, bottom: 669, width: 370, height: 28 };
  const tbRight = { left: 730, top: 639, right: 920, bottom: 671, width: 190, height: 32 };
  const slot = computeToolbarRecommendSlot(tb, tbLeft, tbRight, 60, 38);
  // gapRight = 730 - 14 = 716 => slot.x = 716 - 60 = 656（紧挨右侧工具群左侧 14px）
  assert.equal(slot.x, 656);
  assert.equal(slot.y, 636);
  assert.equal(slot.gapLeft, 420);
  assert.equal(slot.gapRight, 716);

  assert.equal(isInToolbarSlotMagnet({ x: 686, y: 655 }, slot), true);
  assert.equal(isInToolbarSlotMagnet({ x: 430, y: 655 }, slot), true);
  // 简介深处或右侧栏不误触发三连栏局部磁吸
  assert.equal(isInToolbarSlotMagnet({ x: 686, y: 780 }, slot), false);
  assert.equal(isInToolbarSlotMagnet({ x: 1120, y: 655 }, slot), false);
  assert.equal(isInToolbarSlotMagnet(null, slot), false);
  assert.equal(computeToolbarRecommendSlot(null, tbLeft, tbRight, 60, 38), null);
});

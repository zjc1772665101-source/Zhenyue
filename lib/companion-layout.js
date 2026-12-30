/** Geometry only. Rectangles are CSS viewport pixels. Player area is always excluded. */
export const MARGIN = 18, GAP = 14, MIN_W = 336, MIN_H = 330;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

export function unionRects(rects) {
  const valid = (Array.isArray(rects) ? rects : []).filter(
    (r) => r && Number.isFinite(r.left) && Number.isFinite(r.top) && r.width > 1 && r.height > 1,
  );
  if (!valid.length) return null;
  let left = valid[0].left;
  let top = valid[0].top;
  let right = valid[0].left + valid[0].width;
  let bottom = valid[0].top + valid[0].height;
  for (let i = 1; i < valid.length; i++) {
    const r = valid[i];
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.left + r.width > right) right = r.left + r.width;
    if (r.top + r.height > bottom) bottom = r.top + r.height;
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

export function isPlayerFullscreenLike(vw, vh, p) {
  if (!p || vw <= 0 || vh <= 0) return false;
  return p.width >= vw * 0.92 && p.height >= vh * 0.82;
}

export function freeZones(vw, vh, p) {
  const L = MARGIN, T = MARGIN, R = vw - MARGIN, B = vh - MARGIN;
  if (R <= L || B <= T) return [];
  if (!p) return [{ name: "screen", x: L, y: T, w: R - L, h: B - T }];
  const l = clamp(p.left - GAP, L, R);
  const r = clamp(p.right + GAP, L, R);
  const t = clamp(p.top - GAP, T, B);
  const b = clamp(p.bottom + GAP, T, B);
  return [
    { name: "right", x: r, y: T, w: R - r, h: B - T },
    { name: "left", x: L, y: T, w: l - L, h: B - T },
    { name: "below", x: L, y: b, w: R - L, h: B - b },
    { name: "above", x: L, y: T, w: R - L, h: t - T },
  ].filter((z) => z.w > 0 && z.h > 0);
}

export function fitCard(z, w, h, x, y, { minW = MIN_W, minH = MIN_H, snap = false } = {}) {
  if (z.w < minW || z.h < minH) return null;
  w = clamp(w, minW, z.w);
  h = clamp(h, minH, z.h);
  x = clamp(x, z.x, z.x + z.w - w);
  y = clamp(y, z.y, z.y + z.h - h);
  if (snap) {
    if (x - z.x < 22) x = z.x;
    else if (z.x + z.w - x - w < 22) x = z.x + z.w - w;
    if (y - z.y < 22) y = z.y;
    else if (z.y + z.h - y - h < 22) y = z.y + z.h - h;
  }
  return { x, y, w, h, zone: z.name };
}

export function chooseCard(zones, desired, { manual = false, folded = false, compactMini = false, snap = false } = {}) {
  const { w = 530, h = 640, x = 0, y = 0 } = desired || {};
  const isCompactFolded = folded && compactMini;
  const options = isCompactFolded
    ? { minW: 54, minH: 36, snap }
    : folded
      ? { minW: 220, minH: 42, snap }
      : { snap };
  const fit = zones
    .map((z) =>
      fitCard(
        z,
        isCompactFolded ? 60 : folded ? Math.min(296, w) : w,
        isCompactFolded ? 38 : folded ? 48 : h,
        manual ? x : z.x + (z.name === "left" ? Math.max(0, z.w - w) : 0),
        manual ? y : clamp(y, z.y, z.y + z.h),
        options,
      ),
    )
    .filter(Boolean);
  // 未折叠工作台只允许左右并排或无视频屏区；即使手动拖过，宽屏/缩窗时也不悬浮在视频上下方，一律返回 null 落入下方文档流。
  const candidates = folded ? fit : fit.filter((a) => ["right", "left", "screen"].includes(a.zone));
  if (!candidates.length) return null;
  if (manual) candidates.sort((a, b) => (a.x - x) ** 2 + (a.y - y) ** 2 - ((b.x - x) ** 2 + (b.y - y) ** 2));
  else candidates.sort((a, b) => b.w * b.h - a.w * a.h);
  return candidates[0];
}

export function overlaps(a, p) {
  return !!p && a.x < p.right && a.x + a.w > p.left && a.y < p.bottom && a.y + a.h > p.top;
}

export function computeToolbarRecommendSlot(tb, tbLeft, tbRight, w, h) {
  if (!tb) return null;
  const gapLeft = tbLeft ? tbLeft.right + 10 : tb.left + tb.width * 0.48;
  const gapRight = tbRight && tbRight.left > gapLeft + w ? tbRight.left - 10 : tb.right - 10;
  const x = gapRight - gapLeft >= w
    ? Math.round(gapLeft + (gapRight - gapLeft - w) / 2)
    : Math.round(Math.min(gapLeft, tb.right - w - 6));
  const y = Math.round(tbLeft ? tbLeft.top + (tbLeft.height - h) / 2 : tb.top + (tb.height - h) / 2);
  return { x, y, w, h, gapLeft, gapRight, tbTop: tb.top, tbBottom: tb.bottom };
}

export function isInToolbarSlotMagnet(center, slot) {
  if (!center || !slot) return false;
  const minX = Math.min(slot.x - 42, slot.gapLeft - 14);
  const maxX = Math.max(slot.x + slot.w + 42, slot.gapRight + 14);
  const minY = slot.tbTop - 28;
  const maxY = slot.tbBottom + 28;
  return center.x >= minX && center.x <= maxX && center.y >= minY && center.y <= maxY;
}

export function isInBelowMagnetZone(pointer, playerRect, toolbarRect, { folded = false, viewportHeight = 0 } = {}) {
  if (!pointer || (!playerRect && !toolbarRect)) return { matched: false, previewRect: null };
  const ref = playerRect || toolbarRect;
  const inX = pointer.x >= ref.left - 48 && pointer.x <= ref.right + 48;
  const topBound = (playerRect ? playerRect.bottom : toolbarRect.top) - 44;
  const bottomBound = folded
    ? (viewportHeight > 0 ? viewportHeight : Infinity)
    : Math.max(
        toolbarRect ? toolbarRect.bottom + 260 : 0,
        (playerRect ? playerRect.bottom : toolbarRect.bottom) + 300,
      );
  const inY = pointer.y >= topBound && pointer.y <= bottomBound;
  if (!inX || !inY) return { matched: false, previewRect: null };
  const previewRect = toolbarRect
    ? {
        x: Math.round(toolbarRect.left),
        y: Math.round(toolbarRect.bottom + 8),
        w: Math.round(toolbarRect.width),
        h: 64,
      }
    : {
        x: Math.round(playerRect.left),
        y: Math.round(playerRect.bottom + 8),
        w: Math.round(playerRect.width),
        h: 64,
      };
  return { matched: true, previewRect };
}

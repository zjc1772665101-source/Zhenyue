import {
  freeZones,
  chooseCard,
  fitCard,
  overlaps,
  unionRects,
  isPlayerFullscreenLike,
  isInBelowMagnetZone,
  computeToolbarRecommendSlot,
  isInToolbarSlotMagnet,
  MIN_W,
  MIN_H,
} from "../lib/companion-layout.js";

const BASE_STYLE =
  "all:initial;position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;z-index:2147483647;overflow:visible;";
const DOC_ABS_STYLE =
  "all:initial;position:absolute;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;z-index:2147483647;overflow:visible;";

const ZONE_LABELS = {
  right: "右侧停靠",
  left: "左侧停靠",
  below: "下方停靠",
  above: "上方停靠",
  screen: "自由停靠",
};

const WEB_FULLSCREEN_SELECTOR =
  ".bpx-state-webscreen, .mode-webfullscreen, [data-screen='web'], .bilibili-player-mode-webfullscreen";

// 严格隔离 B站播放器与 <video> 节点，仅负责伴读工作台几何、手势与动画。
export function makeCompanion({ host, root, shell, app, resize, resizeLeft, geomHud, magnetHint, nativeWindow: win, gm, returnToVideo, onRequestExpand, onFolded, onBelowMiniCustomOffset }) {
  const doc = host.ownerDocument;
  const mq = win.matchMedia("(prefers-reduced-motion: reduce)");
  const previous = gm.getValue("zhenye:companion-layout-v2", {}) || {};
  let want = {
    w: Math.max(MIN_W, Math.min(1000, Number(previous.w) || 440)),
    h: Math.max(MIN_H, Math.min(850, Number(previous.h) || 640)),
    iw: Math.max(MIN_W, Math.min(1100, Number(previous.iw) || 820)),
    ih: Math.max(MIN_H, Math.min(850, Number(previous.ih) || 600)),
    x: 0,
    y: 0,
  };
  const parsePos = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : null;
  };
  const parseMiniDock = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    if (raw.mode === "slot") return { mode: "slot" };
    if (raw.mode === "free") {
      const x = Number(raw.x);
      const y = Number(raw.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        return {
          mode: "free",
          x: Math.round(x),
          y: Math.round(y),
          space: raw.space === "page" ? "page" : "viewport",
        };
      }
    }
    return null;
  };
  let miniDock = parseMiniDock(previous?.miniDock);
  let lastFreeMiniDock = parseMiniDock(previous?.lastFreeMiniDock) || (miniDock?.mode === "free" ? { ...miniDock } : null);
  let miniScrollBehavior = "fixed";
  let belowMinimizeTarget = "slot";
  let cardOpenPos = parsePos(previous?.cardOpenPos);
  let preference = previous.preference === "below" ? "below" : "auto";
  let lastFoldedByMode = {
    card: previous?.lastFoldedByMode?.card !== false,
    below: previous?.lastFoldedByMode?.below !== false,
  };
  let foldPolicies = { card: "remember", below: "remember" };
  let dragDockMagnet = true;
  let manual = false;
  let folded = false;
  let miniStyle = "compact";
  let belowMiniAnchor = "toolbar-after";
  let belowMiniOffset = { x: 0, y: 0 };
  let lastInteractionEndAt = 0;
  let visible = false;
  let anchor = null;
  let player = null;
  let toolbarObserved = null;
  let observer = null;
  let modeObserver = null;
  let rect = null;
  let placement = null;
  let viewportStamp = "";
  let frame = 0;
  let interaction = null;
  let animation = null;
  let controls = null;
  let knownFullscreen = false;
  let hudTimer = null;
  let reparenting = false;
  let suppressLostCapture = false;

  const onWindowPointerMove = (e) => move(e);
  const onWindowPointerUp = (e) => finish(e);
  const onWindowPointerCancel = (e) => finish(e, true);

  const showHud = (text, { sticky = false } = {}) => {
    if (!geomHud || folded) {
      hideHud();
      return;
    }
    geomHud.textContent = text;
    geomHud.hidden = false;
    if (hudTimer) clearTimeout(hudTimer);
    if (!sticky) {
      hudTimer = win.setTimeout(() => {
        geomHud.hidden = true;
      }, 650);
    }
  };

  const hideHud = () => {
    if (hudTimer) clearTimeout(hudTimer);
    if (geomHud) geomHud.hidden = true;
  };

  const showMagnetHint = (previewRect, { capsule = false, label = "" } = {}) => {
    if (!magnetHint || !previewRect) return;
    magnetHint.style.left = previewRect.x + "px";
    magnetHint.style.top = previewRect.y + "px";
    magnetHint.style.width = previewRect.w + "px";
    magnetHint.style.height = previewRect.h + "px";
    magnetHint.classList.toggle("is-capsule", Boolean(capsule));
    magnetHint.classList.toggle("bd-host-dark-hint", app?.dataset?.theme === "dark");
    const span = magnetHint.querySelector("span");
    if (span) span.textContent = label || (capsule ? "松手固定到视频下方" : "松手吸附到视频下方阅读区");
    magnetHint.hidden = false;
  };

  const hideMagnetHint = () => {
    if (magnetHint) {
      magnetHint.hidden = true;
      magnetHint.classList.remove("is-capsule");
    }
  };

  const modeKeyForPref = (pref = preference) => (pref === "below" ? "below" : "card");

  const recordFoldedState = () => {
    lastFoldedByMode[modeKeyForPref()] = Boolean(folded);
    save();
  };

  const shouldStartExpanded = () => {
    const key = modeKeyForPref();
    const policy = foldPolicies[key] || "remember";
    if (policy === "expanded") return true;
    if (policy === "minimized") return false;
    return lastFoldedByMode[key] === false;
  };

  const applyPolicyOnModeSwitch = (targetMode) => {
    const policy = foldPolicies[targetMode] || "remember";
    if (policy === "minimized" && !folded) {
      folded = true;
      onFolded?.();
      return true;
    }
    if (policy === "expanded" && folded) {
      if (typeof onRequestExpand === "function") onRequestExpand();
      else folded = false;
      return true;
    }
    return false;
  };

  function findPlayer() {
    const videos = Array.from(doc.querySelectorAll("video")).filter(
      (v) => v.getClientRects().length && v.getBoundingClientRect().width > 80,
    );
    videos.sort(
      (a, b) =>
        b.getBoundingClientRect().width * b.getBoundingClientRect().height -
        a.getBoundingClientRect().width * a.getBoundingClientRect().height,
    );
    const v = videos[0] || doc.querySelector("video");
    if (!v) return doc.querySelector("#playerWrap,#bilibili-player");
    return (
      v.closest("#playerWrap") ||
      v.closest("#bilibili-player") ||
      v.closest(".player-wrap") ||
      v.closest(".bpx-player-container") ||
      v
    );
  }

  const getRawPlayerRect = () => {
    const r = player?.getBoundingClientRect();
    return r && r.width > 80 && r.height > 80 ? r : null;
  };

  const getRect = () => {
    const mainRect = getRawPlayerRect();
    if (!mainRect) return null;
    const sendingBar =
      player?.querySelector?.(".bpx-player-sending-area") || doc.querySelector(".bpx-player-sending-area");
    const barRect = sendingBar?.getBoundingClientRect?.();
    const rects = [mainRect];
    if (barRect && barRect.width > 80 && barRect.height > 12 && Math.abs(barRect.top - mainRect.bottom) < 90) {
      rects.push(barRect);
    }
    return unionRects(rects);
  };

  const full = () => {
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return true;
    if (doc.body?.classList?.contains("webscreen")) return true;
    if (player?.matches?.(WEB_FULLSCREEN_SELECTOR) || doc.querySelector(WEB_FULLSCREEN_SELECTOR)) return true;
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const vh = doc.documentElement.clientHeight || win.innerHeight;
    return isPlayerFullscreenLike(vw, vh, getRawPlayerRect());
  };

  function setHostFloating() {
    if (host.parentNode !== doc.body) {
      reparenting = true;
      if (interaction) suppressLostCapture = true;
      try { doc.body.append(host); } finally { reparenting = false; }
    }
    if (anchor) {
      anchor.remove();
      anchor = null;
    }
    if (host.dataset.placed !== "fixed") {
      host.style.cssText = BASE_STYLE;
      host.dataset.placed = "fixed";
    }
  }

  function setHostDocAbsolute() {
    if (host.parentNode !== doc.body) {
      reparenting = true;
      if (interaction) suppressLostCapture = true;
      try { doc.body.append(host); } finally { reparenting = false; }
    }
    if (anchor) {
      anchor.remove();
      anchor = null;
    }
    if (host.dataset.placed !== "doc-abs") {
      host.style.cssText = DOC_ABS_STYLE;
      host.dataset.placed = "doc-abs";
    }
  }

  function getDocOrigin() {
    if (host.dataset.placed === "doc-abs") {
      const r = host.getBoundingClientRect();
      return { left: r.left, top: r.top };
    }
    return { left: -win.scrollX, top: -win.scrollY };
  }

  function ensureInline() {
    if (anchor?.isConnected && anchor.contains(host)) return;
    if (host.parentNode !== doc.body) doc.body.append(host);
    if (anchor) {
      anchor.remove();
      anchor = null;
    }
    anchor = doc.createElement("div");
    anchor.setAttribute("data-zhenye-reading-space", "");
    anchor.style.cssText =
      "display:block;width:100%;max-width:100%;box-sizing:border-box;min-width:0;flex:0 0 100%;overflow:visible;clear:both;";
    const target = player;
    const candidate = target?.matches("video,.bpx-player-container")
      ? target.closest("main,.left-container,#left-container") || null
      : target;
    const parent = candidate?.parentElement;
    // 优先插在 B 站三连工具栏之后，确保三连栏紧贴播放器不跳动且不破坏水合期间 DOM。
    const toolbar =
      parent && parent !== doc.body
        ? Array.from(parent.children).find((el) => el.matches?.("#arc_toolbar_report, .video-toolbar-container"))
        : null;
    const before = getRawPlayerRect();
    if (toolbar) toolbar.after(anchor);
    else if (parent && candidate !== doc.body) candidate.after(anchor);
    else doc.body.append(anchor);
    anchor.append(host);
    host.style.cssText =
      "all:initial;display:block;position:relative;width:100%;min-width:0;height:auto;overflow:visible;";
    host.dataset.placed = "inline";
    const after = getRawPlayerRect();
    if (
      before &&
      after &&
      (Math.abs(before.left - after.left) > 3 ||
        Math.abs(before.width - after.width) > 3 ||
        Math.abs(before.top - after.top) > 3)
    ) {
      doc.body.append(anchor);
    }
  }

  function getBelowAnchorRefs() {
    const tbEl = doc.querySelector("#arc_toolbar_report, .video-toolbar-container");
    const tbRectRaw = tbEl?.getBoundingClientRect?.();
    const tb = tbRectRaw && tbRectRaw.width > 80 && tbRectRaw.height > 12 ? tbRectRaw : null;
    const tbLeftEl = tbEl?.querySelector?.(".video-toolbar-left-main, .video-toolbar-left");
    const tbLeftRaw = tbLeftEl?.getBoundingClientRect?.();
    const tbLeft = tbLeftRaw && tbLeftRaw.width > 40 ? tbLeftRaw : null;
    const tbRightEl = tbEl?.querySelector?.(".video-toolbar-right");
    const tbRightRaw = tbRightEl?.getBoundingClientRect?.();
    const tbRight = tbRightRaw && tbRightRaw.width > 12 ? tbRightRaw : null;
    const p = getRect();
    return { tb, tbLeft, tbRight, p };
  }

  // 确定性三连栏中间推荐空位（绝不被老版本遗留 belowMiniAnchor="custom" 脏偏移劫持）
  function computeToolbarSlotDocBox() {
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const w = miniStyle === "compact" ? 60 : 296;
    const h = miniStyle === "compact" ? 38 : 48;
    const { tb, tbLeft, tbRight, p } = getBelowAnchorRefs();
    if (!tb && !p) return null;
    let vx;
    let vy;
    if (tb) {
      const slot = computeToolbarRecommendSlot(tb, tbLeft, tbRight, w, h);
      if (slot) {
        vx = slot.x;
        vy = slot.y;
      } else {
        vx = tb.right - w - 8;
        vy = tb.top + (tb.height - h) / 2;
      }
    } else {
      vx = p.left + (p.width - w) / 2;
      vy = p.bottom + 10;
    }
    const origin = getDocOrigin();
    const docW = Math.max(doc.documentElement.scrollWidth || 0, doc.documentElement.clientWidth || vw);
    const x = Math.round(Math.min(Math.max(8, vx - origin.left), Math.max(8, docW - w - 8)));
    const y = Math.round(Math.max(8, vy - origin.top));
    return { x, y, w, h, vx, vy, zone: "below-anchor", miniPos: "page" };
  }

  // 自由最小化胶囊严格避开视频播放器与弹幕栏，支持四围安全区随便摆。
  function avoidPlayerForMini(vx, vy, w, h, { snap = false } = {}) {
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const vh = doc.documentElement.clientHeight || win.innerHeight;
    const p = getRect();
    if (!p) {
      return {
        x: Math.round(Math.min(Math.max(8, vx), Math.max(8, vw - w - 8))),
        y: Math.round(Math.min(Math.max(8, vy), Math.max(8, vh - h - 8))),
        w,
        h,
      };
    }
    const safe = chooseCard(
      freeZones(vw, vh, p),
      { w, h, x: vx, y: vy },
      { manual: true, folded: true, compactMini: miniStyle === "compact", snap },
    );
    if (safe) {
      return { x: Math.round(safe.x), y: Math.round(safe.y), w: Math.round(safe.w), h: Math.round(safe.h) };
    }
    return {
      x: Math.round(Math.min(Math.max(8, vx), Math.max(8, vw - w - 8))),
      y: Math.round(Math.min(Math.max(8, vy), Math.max(8, vh - h - 8))),
      w,
      h,
    };
  }

  function computeBelowFoldedBox() {
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const w = miniStyle === "compact" ? 60 : 296;
    const h = miniStyle === "compact" ? 38 : 48;
    const { tb, tbLeft, tbRight, p } = getBelowAnchorRefs();
    if (!tb && !p) return null;

    let vx = Math.max(18, vw - 18 - w);
    let vy = 120;

    if (belowMiniAnchor === "custom" && (tb || p)) {
      const ref = tb || p;
      vx = ref.left + (Number(belowMiniOffset?.x) || 0);
      vy = ref.top + (Number(belowMiniOffset?.y) || 0);
    } else if (belowMiniAnchor === "player-center" && p) {
      vx = p.left + (p.width - w) / 2;
      vy = p.bottom + 10;
    } else if (belowMiniAnchor === "toolbar-right" && tb) {
      const maxX = tbRight && tbRight.left > tb.left + w + 20 ? tbRight.left - w - 12 : tb.right - w - 8;
      vx = maxX;
      vy = tb.top + (tb.height - h) / 2;
    } else if (tb) {
      const slot = computeToolbarRecommendSlot(tb, tbLeft, tbRight, w, h);
      if (slot) {
        vx = slot.x;
        vy = slot.y;
      } else {
        vx = tb.right - w - 8;
        vy = tb.top + (tb.height - h) / 2;
      }
    } else if (p) {
      vx = p.left + (p.width - w) / 2;
      vy = p.bottom + 10;
    }

    const origin = getDocOrigin();
    const docW = Math.max(doc.documentElement.scrollWidth || 0, doc.documentElement.clientWidth || vw);
    const x = Math.round(Math.min(Math.max(8, vx - origin.left), Math.max(8, docW - w - 8)));
    const y = Math.round(Math.max(8, vy - origin.top));
    return { x, y, w, h, vx, vy, zone: "below-anchor", miniPos: "page" };
  }

  function syncMiniContext() {
    if (!controls?.miniTitle) return;
    const title = root.getElementById("videoTitle")?.textContent?.trim();
    const activeTab = root.querySelector(".tabs .tab.active")?.textContent?.trim();
    const fullText = title && !title.includes("打开视频")
      ? (activeTab ? `${activeTab} · ${title}` : title)
      : "继续阅读";
    controls.miniTitle.textContent = fullText;
    if (controls.miniOpen) {
      const tip = fullText === "继续阅读" ? "展开帧页继续阅读" : `展开帧页 · ${fullText}`;
      controls.miniOpen.title = tip;
      controls.miniOpen.setAttribute("aria-label", tip);
    }
  }

  function present(box, { animate = false, velocity = null } = {}) {
    const old = visible && !shell.hidden ? shell.getBoundingClientRect() : null;
    const oldPlacement = placement;
    const oldRect = rect;
    const oldFolded = shell.dataset.folded === "true";
    const focused = root.activeElement;
    animation?.cancel();
    animation = null;

    if (box?.zone === "below-anchor" || box?.zone === "mini-page") {
      // 推荐空位与「随页面滚动」自由胶囊一律挂 body 用 absolute 文档坐标，绝不插节点进 B 站 Vue DOM。
      setHostDocAbsolute();
      const realOrigin = host.getBoundingClientRect();
      const docW = Math.max(doc.documentElement.scrollWidth || 0, doc.documentElement.clientWidth || win.innerWidth);
      const finalX = Number.isFinite(box.vx)
        ? Math.round(Math.min(Math.max(8, box.vx - realOrigin.left), Math.max(8, docW - box.w - 8)))
        : Math.round(Math.min(Math.max(8, box.x), Math.max(8, docW - box.w - 8)));
      const finalY = Number.isFinite(box.vy)
        ? Math.round(Math.max(8, box.vy - realOrigin.top))
        : Math.round(Math.max(8, box.y));
      box = { ...box, x: finalX, y: finalY };
      placement = box.zone === "below-anchor" ? "below" : "card";
      rect = box;
      shell.dataset.layout = placement;
      shell.dataset.miniPos = "page";
      shell.style.left = finalX + "px";
      shell.style.top = finalY + "px";
      shell.style.width = box.w + "px";
      shell.style.height = box.h + "px";
    } else if (box?.zone === "mini-fixed") {
      setHostFloating();
      placement = "card";
      rect = box;
      shell.dataset.layout = "card";
      shell.dataset.miniPos = "fixed";
      shell.style.left = box.x + "px";
      shell.style.top = box.y + "px";
      shell.style.width = box.w + "px";
      shell.style.height = box.h + "px";
    } else if (box) {
      setHostFloating();
      placement = "card";
      rect = box;
      shell.dataset.layout = "card";
      delete shell.dataset.miniPos;
      shell.style.left = box.x + "px";
      shell.style.top = box.y + "px";
      shell.style.width = box.w + "px";
      shell.style.height = box.h + "px";
    } else {
      ensureInline();
      placement = "below";
      rect = null;
      shell.dataset.layout = "below";
      delete shell.dataset.miniPos;
      shell.style.left = "";
      shell.style.top = "";
      shell.style.width = (folded ? (miniStyle === "compact" ? 60 : 296) : Math.round(want.iw)) + "px";
      shell.style.height = folded ? (miniStyle === "compact" ? "38px" : "50px") : Math.round(want.ih) + "px";
    }

    shell.dataset.folded = String(folded);
    shell.dataset.miniStyle = miniStyle;
    app.dataset.placement = placement;
    if (placement !== oldPlacement) {
      win.dispatchEvent(new CustomEvent("zhenye:placement-change", { detail: { placement } }));
    }
    if (focused?.isConnected && root.activeElement !== focused) focused.focus({ preventScroll: true });

    if (controls) {
      if (controls.position) {
        controls.position.title = preference === "below" ? "自动避开播放器（空间足够时并排）" : "在视频下方阅读";
        controls.position.setAttribute("aria-label", controls.position.title);
        controls.position.setAttribute("aria-pressed", String(preference === "below"));
      }
      if (controls.fold) {
        controls.fold.title = folded ? "继续阅读" : "收为小条";
        controls.fold.setAttribute("aria-label", controls.fold.title);
        controls.fold.setAttribute("aria-expanded", String(!folded));
      }
      if (controls.mini) controls.mini.hidden = !folded;
      app.hidden = folded;
      resize.hidden = folded;
      if (resizeLeft) resizeLeft.hidden = folded || placement !== "card";
      resize.setAttribute("aria-valuenow", String(Math.round(shell.offsetWidth)));
      if (folded) syncMiniContext();
    }

    if (!animate || mq.matches || !old || interaction || shell.hidden) return;
    const now = shell.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    const sx = old.width / Math.max(now.width, 1);
    const sy = old.height / Math.max(now.height, 1);
    const springEase = "cubic-bezier(0.22, 1.06, 0.36, 1)";
    const speed = velocity ? Math.hypot(velocity.vx || 0, velocity.vy || 0) : 0;
    const foldToggled = oldFolded !== folded;
    if (foldToggled && old.width > 10 && now.width > 10) {
      animation = shell.animate(
        [
          { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${sx.toFixed(3)},${sy.toFixed(3)})`, opacity: 0.92 },
          { transform: "none", opacity: 1 },
        ],
        { duration: folded ? 220 : 250, easing: springEase },
      );
      return;
    }
    const same = oldPlacement === placement && (placement === "below" || oldRect?.zone === box?.zone);
    if (same && Math.abs(dx) < 260 && Math.abs(dy) < 260 && Math.abs(sx - 1) < 0.4 && Math.abs(sy - 1) < 0.4) {
      const duration = Math.round(Math.max(190, Math.min(260, 235 - speed * 30)));
      animation = shell.animate(
        [
          { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${sx.toFixed(3)},${sy.toFixed(3)})`, opacity: 0.94 },
          { transform: "none", opacity: 1 },
        ],
        { duration, easing: springEase },
      );
    } else {
      animation = shell.animate(
        [{ transform: "scale(0.985)", opacity: 0.78 }, { transform: "none", opacity: 1 }],
        { duration: 190, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  }

  function refreshPlayer() {
    const nextPlayer = findPlayer();
    const nextToolbar = doc.querySelector("#arc_toolbar_report, .video-toolbar-container");
    if (!player?.isConnected || nextPlayer !== player) {
      player = nextPlayer;
      toolbarObserved = null;
      observer?.disconnect();
      modeObserver?.disconnect();
      if (typeof ResizeObserver === "function") {
        observer = new ResizeObserver(schedule);
        if (player) observer.observe(player);
        if (nextToolbar) {
          observer.observe(nextToolbar);
          toolbarObserved = nextToolbar;
        }
      }
      if (typeof MutationObserver === "function") {
        modeObserver = new MutationObserver(schedule);
        if (doc.body) {
          modeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class", "data-screen"] });
        }
        if (player) {
          modeObserver.observe(player, { attributes: true, attributeFilter: ["class", "data-screen", "style"] });
        }
      }
    } else if (nextToolbar && nextToolbar !== toolbarObserved && observer) {
      observer.observe(nextToolbar);
      toolbarObserved = nextToolbar;
    }
  }

  function selectBox(snap = false) {
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const vh = doc.documentElement.clientHeight || win.innerHeight;
    const p = getRect();

    if (folded) {
      const w = miniStyle === "compact" ? 60 : 296;
      const h = miniStyle === "compact" ? 38 : 48;
      if (miniDock?.mode === "slot") {
        const slotBox = computeToolbarSlotDocBox();
        if (slotBox) return slotBox;
        return {
          x: Math.max(18, vw - 18 - w),
          y: Math.min(120, Math.max(18, vh - 80)),
          w,
          h,
          zone: "mini-fixed",
          miniPos: "fixed",
        };
      }
      if (miniDock?.mode === "free") {
        const origin = getDocOrigin();
        const docW = Math.max(doc.documentElement.scrollWidth || 0, vw);
        if (miniScrollBehavior === "page") {
          let docX = miniDock.x;
          let docY = miniDock.y;
          if (miniDock.space !== "page") {
            docX = Math.round(miniDock.x - origin.left);
            docY = Math.round(miniDock.y - origin.top);
            miniDock = { mode: "free", x: docX, y: docY, space: "page" };
          }
          const clampedDocX = Math.round(Math.min(Math.max(8, docX), Math.max(8, docW - w - 8)));
          const clampedDocY = Math.round(Math.max(8, docY));
          const vx = clampedDocX + origin.left;
          const vy = clampedDocY + origin.top;
          if (p && overlaps({ x: vx, y: vy, w, h }, p)) {
            const safe = avoidPlayerForMini(vx, vy, w, h, { snap });
            return {
              x: Math.round(Math.min(Math.max(8, safe.x - origin.left), Math.max(8, docW - w - 8))),
              y: Math.round(Math.max(8, safe.y - origin.top)),
              w,
              h,
              zone: "mini-page",
              miniPos: "page",
            };
          }
          return {
            x: clampedDocX,
            y: clampedDocY,
            w,
            h,
            zone: "mini-page",
            miniPos: "page",
          };
        }
        let vx = miniDock.x;
        let vy = miniDock.y;
        if (miniDock.space === "page") {
          vx = Math.round(miniDock.x + origin.left);
          vy = Math.round(miniDock.y + origin.top);
          miniDock = { mode: "free", x: vx, y: vy, space: "viewport" };
        }
        const safe = avoidPlayerForMini(vx, vy, w, h, { snap });
        return {
          x: safe.x,
          y: safe.y,
          w,
          h,
          zone: "mini-fixed",
          miniPos: "fixed",
        };
      }
      if (preference === "below") {
        const belowBox = belowMiniAnchor === "custom" ? computeBelowFoldedBox() : computeToolbarSlotDocBox();
        if (belowBox) return belowBox;
      }
      if (!p) {
        return {
          x: Math.max(18, vw - 18 - w),
          y: Math.min(120, Math.max(18, vh - 80)),
          w,
          h,
          zone: "mini-fixed",
          miniPos: "fixed",
        };
      }
      const safeTop = Math.max(18, Math.min(p.top, vh - MIN_H - 18));
      const box = chooseCard(
        freeZones(vw, vh, p),
        { ...want, y: manual ? want.y : safeTop },
        { manual, folded: true, compactMini: miniStyle === "compact", snap },
      );
      return box ? { ...box, zone: "mini-fixed", miniPos: "fixed" } : {
        x: Math.max(18, vw - 18 - w),
        y: Math.min(120, Math.max(18, vh - 80)),
        w,
        h,
        zone: "mini-fixed",
        miniPos: "fixed",
      };
    }

    if (preference === "below" && !manual) {
      return null;
    }
    if (!p) return null;
    const savedPos = !manual ? cardOpenPos : null;
    if (savedPos) {
      return chooseCard(
        freeZones(vw, vh, p),
        { ...want, x: savedPos.x, y: savedPos.y },
        { manual: true, folded: false, compactMini: false, snap },
      );
    }
    const safeTop = Math.max(18, Math.min(p.top, vh - MIN_H - 18));
    return chooseCard(
      freeZones(vw, vh, p),
      { ...want, y: manual ? want.y : safeTop },
      { manual, folded: false, compactMini: false, snap },
    );
  }

  function sync(animate = false) {
    if (!visible) return;
    refreshPlayer();
    if (full()) {
      if (!knownFullscreen) {
        knownFullscreen = true;
        cancelGesture(true);
        shell.hidden = true;
        setHostFloating();
      }
      return;
    }
    knownFullscreen = false;
    if (!host.isConnected) doc.body.append(host);
    const dimensions = getRect();
    const stamp = [
      win.innerWidth,
      win.innerHeight,
      Math.round(dimensions?.width || 0),
      Math.round(dimensions?.height || 0),
    ].join(":");
    let box = selectBox();
    // 宽屏或缩窗导致左右无安全宽度时，清除旧手动偏移并平滑回落至视频下方文档流。
    if (!box && !folded && manual) manual = false;
    if (!animate && placement === "below" && !folded && viewportStamp === stamp && anchor?.isConnected) box = null;
    viewportStamp = stamp;
    const next = box
      ? (box.zone === "below-anchor" ? "below" : "card")
      : "below";
    const sameMiniPos = !box?.miniPos || shell.dataset.miniPos === box.miniPos;
    if (
      !shell.hidden &&
      !animate &&
      next === placement &&
      sameMiniPos &&
      ((box && rect && ["x", "y", "w", "h"].every((k) => Math.abs(box[k] - rect[k]) < 1)) || (!box && anchor?.isConnected))
    ) {
      return;
    }
    shell.hidden = false;
    present(box, { animate });
  }

  function schedule() {
    if (!visible || frame) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      if (!interaction) sync();
    });
  }

  function save() {
    gm.setValue("zhenye:companion-layout-v2", {
      w: want.w,
      h: want.h,
      iw: want.iw,
      ih: want.ih,
      preference,
      lastFoldedByMode: { ...lastFoldedByMode },
      miniDock: miniDock ? { ...miniDock } : null,
      lastFreeMiniDock: lastFreeMiniDock ? { ...lastFreeMiniDock } : null,
      cardOpenPos: cardOpenPos ? { ...cardOpenPos } : null,
    });
  }

  function focusReader() {
    if (folded) controls?.miniOpen?.focus();
    else (root.querySelector("#zyPrimary .active") || root.getElementById("zyMore"))?.focus({ preventScroll: true });
  }

  function showFolded() {
    visible = true;
    folded = true;
    manual = false;
    sync(false);
  }

  function show() {
    visible = true;
    folded = false;
    manual = false;
    sync(true);
    recordFoldedState();
    if (full()) return;
    if (placement === "below" && shell.getBoundingClientRect().bottom > win.innerHeight) {
      const position = shell.getBoundingClientRect().top;
      if (position > win.innerHeight - 150) anchor?.scrollIntoView({ block: "start", behavior: "instant" });
    }
    focusReader();
  }

  function hide() {
    visible = false;
    cancelGesture(true);
    hideHud();
    hideMagnetHint();
    delete shell.dataset.magnetBelow;
    observer?.disconnect();
    observer = null;
    toolbarObserved = null;
    modeObserver?.disconnect();
    modeObserver = null;
    player = null;
    shell.hidden = true;
    setHostFloating();
    placement = null;
    rect = null;
  }

  function cancelGesture(restore = false) {
    if (!interaction) return;
    const state = interaction;
    interaction = null;
    suppressLostCapture = false;
    win.removeEventListener("pointermove", onWindowPointerMove);
    win.removeEventListener("pointerup", onWindowPointerUp);
    win.removeEventListener("pointercancel", onWindowPointerCancel);
    if (state.handle.hasPointerCapture?.(state.id)) state.handle.releasePointerCapture(state.id);
    delete shell.dataset.dragging;
    delete shell.dataset.magnetBelow;
    hideHud();
    hideMagnetHint();
    if (restore) {
      want = state.want;
      manual = state.manual;
      preference = state.pref;
      miniDock = state.miniDockSnap ? { ...state.miniDockSnap } : null;
      lastFreeMiniDock = state.lastFreeMiniDockSnap ? { ...state.lastFreeMiniDockSnap } : null;
      cardOpenPos = state.cardOpenPos ? { ...state.cardOpenPos } : null;
    }
  }

  function begin(event, kind) {
    if (event.button !== 0 || (folded && kind !== "move") || full()) return;
    refreshPlayer();
    const handle = event.currentTarget;
    const b = shell.getBoundingClientRect();
    event.preventDefault();
    event.stopPropagation();
    const nowT = typeof performance !== "undefined" ? performance.now() : Date.now();
    suppressLostCapture = false;
    interaction = {
      id: event.pointerId,
      handle,
      kind,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: nowT,
      velX: 0,
      velY: 0,
      start: { x: b.left, y: b.top, w: b.width, h: b.height },
      want: { ...want },
      manual,
      pref: preference,
      miniDockSnap: miniDock ? { ...miniDock } : null,
      lastFreeMiniDockSnap: lastFreeMiniDock ? { ...lastFreeMiniDock } : null,
      cardOpenPos: cardOpenPos ? { ...cardOpenPos } : null,
      startedInSlot: miniDock?.mode === "slot" || (miniDock === null && preference === "below"),
      inToolbarSlot: false,
      freeMiniViewport: null,
      wasBelow: preference === "below",
      detachedFromBelow: false,
      magnetBelow: false,
      startHandleAlignRight: handle?.id === "zyZenMoveBtn",
      moved: false,
    };
    animation?.cancel();
    win.addEventListener("pointermove", onWindowPointerMove);
    win.addEventListener("pointerup", onWindowPointerUp);
    win.addEventListener("pointercancel", onWindowPointerCancel);
    try { handle.setPointerCapture(event.pointerId); } catch {}
  }

const SNAP_WIDTHS = [380, 440, 520];
function snapWidthDetent(rawW, bypass = false) {
  if (bypass) return { w: rawW, snapped: false };
  for (const target of SNAP_WIDTHS) {
    if (Math.abs(rawW - target) <= 10) return { w: target, snapped: true };
  }
  return { w: rawW, snapped: false };
}

  function move(event) {
    const g = interaction;
    if (!g || event.pointerId !== g.id) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const nowT = typeof performance !== "undefined" ? performance.now() : Date.now();
    const dt = Math.max(4, nowT - (g.lastT || nowT));
    const clampV = (v) => Math.max(-2.4, Math.min(2.4, v));
    g.velX = g.velX * 0.55 + clampV((event.clientX - g.lastX) / dt) * 0.45;
    g.velY = g.velY * 0.55 + clampV((event.clientY - g.lastY) / dt) * 0.45;
    g.lastX = event.clientX;
    g.lastY = event.clientY;
    g.lastT = nowT;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true;
    shell.dataset.dragging = "1";

    if (g.kind === "move") {
      const vw = doc.documentElement.clientWidth || win.innerWidth;
      const vh = doc.documentElement.clientHeight || win.innerHeight;
      const { tb, tbLeft, tbRight, p } = getBelowAnchorRefs();

      // 折叠态胶囊：全局随便摆 + 仅在三连栏正中间推荐空位局部磁吸钉死
      if (folded) {
        const w = miniStyle === "compact" ? 60 : 296;
        const h = miniStyle === "compact" ? 38 : 48;
        if (!dragDockMagnet && preference === "below") {
          const vx = Math.round(Math.min(Math.max(10, g.start.x + dx), Math.max(10, vw - w - 10)));
          const vy = Math.round(Math.max(14, g.start.y + dy));
          const box = { x: vx, y: vy, w, h, vx, vy, zone: "below-anchor", miniPos: "page" };
          g.belowCustomBox = box;
          present(box);
          return;
        }
        const rawX = Math.min(Math.max(8, g.start.x + dx), Math.max(8, vw - w - 8));
        const rawY = Math.min(Math.max(8, g.start.y + dy), Math.max(8, vh - h - 8));
        const slot = computeToolbarRecommendSlot(tb, tbLeft, tbRight, w, h);
        const center = { x: rawX + w / 2, y: rawY + h / 2 };
        const inSlot = Boolean(slot && isInToolbarSlotMagnet(center, slot));
        if (inSlot) {
          g.inToolbarSlot = true;
          g.freeMiniViewport = null;
          shell.dataset.magnetBelow = "1";
          showMagnetHint(
            { x: slot.x - 7, y: slot.y - 5, w: slot.w + 14, h: slot.h + 10 },
            { capsule: true, label: "松手固定在三连栏空位" },
          );
          if (g.startedInSlot && Math.hypot(dx, dy) < 26) {
            const dampX = Math.round(g.start.x + dx * 0.3);
            const dampY = Math.round(g.start.y + dy * 0.3);
            present({ x: dampX, y: dampY, w, h, zone: "mini-fixed", miniPos: "fixed" });
            return;
          }
          const pullX = Math.round(rawX + (slot.x - rawX) * 0.45);
          const pullY = Math.round(rawY + (slot.y - rawY) * 0.45);
          present({ x: pullX, y: pullY, w, h, zone: "mini-fixed", miniPos: "fixed" });
          return;
        }
        g.inToolbarSlot = false;
        hideMagnetHint();
        delete shell.dataset.magnetBelow;
        const safe = avoidPlayerForMini(rawX, rawY, w, h, { snap: false });
        g.freeMiniViewport = { x: safe.x, y: safe.y };
        present({ x: safe.x, y: safe.y, w, h, zone: "mini-fixed", miniPos: "fixed" });
        return;
      }

      if (!dragDockMagnet) {
        const desired = { ...g.start, x: g.start.x + dx, y: g.start.y + dy };
        const box = chooseCard(
          freeZones(vw, vh, p),
          desired,
          { manual: true, folded: false, compactMini: false },
        );
        if (!box) return;
        manual = true;
        preference = "auto";
        want.x = desired.x;
        want.y = desired.y;
        if (placement === "below") g.pending = box;
        else present(box);
        showHud(`${ZONE_LABELS[box.zone] || "停靠"} · ${Math.round(box.w)}×${Math.round(box.h)}`, { sticky: true });
        return;
      }

      const mag = isInBelowMagnetZone({ x: event.clientX, y: event.clientY }, p, tb, { folded: false, viewportHeight: vh });

      // 展开态起拖于视频下方且尚未撕离：达到阈值自动转为自由模式。
      if (g.wasBelow && !g.detachedFromBelow) {
        const shouldDetach = Math.hypot(dx, dy) >= 24 && (!mag.matched || Math.abs(dx) > 48 || dy < -28);
        if (!shouldDetach) return;
        const desiredX = g.startHandleAlignRight ? event.clientX - want.w + 34 : event.clientX - 24;
        const desiredY = event.clientY - 18;
        const box = chooseCard(
          freeZones(vw, vh, p),
          { w: want.w, h: want.h, x: desiredX, y: desiredY },
          { manual: true, folded: false, compactMini: false },
        );
        if (!box) {
          delete shell.dataset.magnetBelow;
          showHud("当前无足够侧边空间，保持视频下方", { sticky: true });
          return;
        }
        g.detachedFromBelow = true;
        g.magnetBelow = false;
        delete shell.dataset.magnetBelow;
        hideMagnetHint();
        manual = true;
        preference = "auto";
        want.x = box.x;
        want.y = box.y;
        present(box);
        showHud(`已切为自由模式 · ${Math.round(box.w)}×${Math.round(box.h)}`, { sticky: true });
        return;
      }

      // 展开态自由拖动：落入视频下方磁吸热区时显示预览槽。
      if (mag.matched && mag.previewRect) {
        g.magnetBelow = true;
        shell.dataset.magnetBelow = "1";
        showMagnetHint(mag.previewRect, { capsule: false, label: "松手吸附到视频下方阅读区" });
        showHud("松手吸附 · 视频下方模式", { sticky: true });
        return;
      }

      g.magnetBelow = false;
      hideMagnetHint();
      delete shell.dataset.magnetBelow;
      const desired = {
        ...g.start,
        x: g.startHandleAlignRight && g.detachedFromBelow ? event.clientX - g.start.w + 34 : g.start.x + dx,
        y: g.start.y + dy,
      };
      const box = chooseCard(
        freeZones(vw, vh, p),
        desired,
        { manual: true, folded: false, compactMini: false },
      );
      if (!box) return;
      manual = true;
      preference = "auto";
      want.x = desired.x;
      want.y = desired.y;
      if (placement === "below") g.pending = box;
      else present(box);
      showHud(`${ZONE_LABELS[box.zone] || "停靠"} · ${Math.round(box.w)}×${Math.round(box.h)}`, { sticky: true });
    } else if (g.kind === "resize-left") {
      if (placement !== "card") return;
      const z = freeZones(
        doc.documentElement.clientWidth || win.innerWidth,
        doc.documentElement.clientHeight || win.innerHeight,
        getRect(),
      ).find((item) => item.name === rect?.zone);
      if (!z) return;
      const clampedW = Math.max(MIN_W, Math.min(1100, g.start.w - dx));
      const detent = snapWidthDetent(clampedW, event.altKey);
      const targetW = detent.w;
      const rightEdge = g.start.x + g.start.w;
      const box = fitCard(z, targetW, g.start.h, rightEdge - targetW, g.start.y);
      if (box) {
        manual = true;
        want.w = box.w;
        want.h = box.h;
        want.x = box.x;
        want.y = box.y;
        present(box);
        showHud(`${detent.snapped ? "已吸附 · " : ""}${Math.round(box.w)} × ${Math.round(box.h)}`, { sticky: true });
      }
    } else {
      if (placement === "card") {
        const clampedW = Math.max(MIN_W, Math.min(1100, g.start.w + dx));
        const detent = snapWidthDetent(clampedW, event.altKey);
        want.w = detent.w;
        want.h = Math.max(MIN_H, Math.min(850, g.start.h + dy));
        const z = freeZones(
          doc.documentElement.clientWidth || win.innerWidth,
          doc.documentElement.clientHeight || win.innerHeight,
          getRect(),
        ).find((item) => item.name === rect?.zone);
        if (z) {
          const box = fitCard(z, want.w, want.h, g.start.x, g.start.y);
          if (box) {
            manual = true;
            want.x = box.x;
            want.y = box.y;
            present(box);
            showHud(`${detent.snapped ? "已吸附 · " : ""}${Math.round(box.w)} × ${Math.round(box.h)}`, { sticky: true });
          }
        }
      } else {
        want.iw = Math.max(MIN_W, Math.min(1100, g.start.w + dx));
        want.ih = Math.max(MIN_H, Math.min(850, g.start.h + dy));
        present(null);
        showHud(`${Math.round(want.iw)} × ${Math.round(want.ih)}`, { sticky: true });
      }
    }
  }

  function finish(event, cancel = false) {
    const g = interaction;
    if (!g || event.pointerId !== g.id) return;
    cancelGesture(cancel);
    lastInteractionEndAt = Date.now();
    if (cancel) {
      sync(true);
      return;
    }
    if (g.moved) {
      if (folded && g.kind === "move") {
        if (g.inToolbarSlot) {
          hideMagnetHint();
          delete shell.dataset.magnetBelow;
          miniDock = { mode: "slot" };
          if (belowMiniAnchor === "custom") {
            belowMiniAnchor = "toolbar-after";
            belowMiniOffset = { x: 0, y: 0 };
            onBelowMiniCustomOffset?.({ anchor: "toolbar-after", offset: { x: 0, y: 0 } });
          }
          if (dragDockMagnet) preference = "below";
          manual = false;
          sync(true);
          recordFoldedState();
          return;
        }
        if (g.freeMiniViewport) {
          const w = miniStyle === "compact" ? 60 : 296;
          const h = miniStyle === "compact" ? 38 : 48;
          const safe = avoidPlayerForMini(g.freeMiniViewport.x, g.freeMiniViewport.y, w, h, { snap: true });
          const fx = safe.x;
          const fy = safe.y;
          if (g.startedInSlot && dragDockMagnet) preference = "auto";
          if (miniScrollBehavior === "page") {
            const origin = getDocOrigin();
            miniDock = {
              mode: "free",
              x: Math.round(fx - origin.left),
              y: Math.round(fy - origin.top),
              space: "page",
            };
          } else {
            miniDock = {
              mode: "free",
              x: Math.round(fx),
              y: Math.round(fy),
              space: "viewport",
            };
          }
          lastFreeMiniDock = { ...miniDock };
          manual = false;
          sync(true);
          recordFoldedState();
          return;
        }
      }
      if (dragDockMagnet && g.magnetBelow) {
        hideMagnetHint();
        delete shell.dataset.magnetBelow;
        preference = "below";
        manual = false;
        if (belowMinimizeTarget === "slot") miniDock = { mode: "slot" };
        if (!folded) applyPolicyOnModeSwitch("below");
        sync(true);
        recordFoldedState();
        if (!folded && anchor && shell.getBoundingClientRect().top > win.innerHeight - 120) {
          anchor.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
        if (!folded) showHud("已吸附 · 视频下方模式");
        return;
      }
      if (dragDockMagnet && g.wasBelow && !g.detachedFromBelow) {
        sync(true);
        return;
      }
      if (dragDockMagnet && g.detachedFromBelow) {
        applyPolicyOnModeSwitch("card");
        const box = selectBox(true);
        if (box && box.zone !== "below-anchor") {
          cardOpenPos = { x: Math.round(box.x), y: Math.round(box.y) };
        }
        present(box, { animate: true });
        if (box && !folded) showHud(`${ZONE_LABELS[box.zone] || "已切为自由模式"} · ${Math.round(box.w)}×${Math.round(box.h)}`);
        recordFoldedState();
        return;
      }
      if (!dragDockMagnet && g.belowCustomBox && folded && preference === "below") {
        const { tb, p } = getBelowAnchorRefs();
        const ref = tb || p;
        if (ref) {
          belowMiniAnchor = "custom";
          belowMiniOffset = {
            x: Math.round(g.belowCustomBox.vx - ref.left),
            y: Math.round(g.belowCustomBox.vy - ref.top),
          };
          onBelowMiniCustomOffset?.({ anchor: belowMiniAnchor, offset: { ...belowMiniOffset } });
        }
        present(g.belowCustomBox, { animate: false });
        return;
      }
      const hasVelocity = g.kind === "move" && Math.hypot(g.velX || 0, g.velY || 0) > 0.15;
      if (hasVelocity) {
        const proj = (v) => Math.max(-48, Math.min(48, v * 55));
        want.x += proj(g.velX);
        want.y += proj(g.velY);
      }
      const box = selectBox(true);
      if (box && box.zone !== "below-anchor" && g.kind === "move") {
        cardOpenPos = { x: Math.round(box.x), y: Math.round(box.y) };
      }
      present(box, { animate: true, velocity: hasVelocity ? { vx: g.velX, vy: g.velY } : null });
      if (box) showHud(`${ZONE_LABELS[box.zone] || "已停靠"} · ${Math.round(box.w)}×${Math.round(box.h)}`);
      save();
    }
  }

  function attachHandle(handle, kind) {
    if (!handle) return;
    handle.addEventListener("pointerdown", (e) => begin(e, kind));
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", (e) => finish(e));
    handle.addEventListener("pointercancel", (e) => finish(e, true));
    handle.addEventListener("lostpointercapture", (e) => {
      // 跨 inline ↔ fixed ↔ doc-abs 重挂载会触发规范要求的 lostpointercapture，此时交由 window 监听继续完成拖拽。
      if (reparenting || suppressLostCapture) {
        suppressLostCapture = false;
        return;
      }
      finish(e, true);
    });
    handle.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.key === "ArrowRight" ? 24 : e.key === "ArrowLeft" ? -24 : 0;
      const dy = e.key === "ArrowDown" ? 24 : e.key === "ArrowUp" ? -24 : 0;
      const b = shell.getBoundingClientRect();
      if (kind === "move") {
        const p = getRect();
        if (!p) return;
        const box = chooseCard(
          freeZones(doc.documentElement.clientWidth || win.innerWidth, doc.documentElement.clientHeight || win.innerHeight, p),
          { w: b.width, h: b.height, x: b.left + dx, y: b.top + dy },
          { manual: true, folded, compactMini: miniStyle === "compact" },
        );
        if (box) {
          manual = true;
          preference = "auto";
          want.x = box.x;
          want.y = box.y;
          if (box.zone !== "below-anchor") {
            if (folded) {
              miniDock = miniScrollBehavior === "page"
                ? {
                    mode: "free",
                    x: Math.round(box.x - getDocOrigin().left),
                    y: Math.round(box.y - getDocOrigin().top),
                    space: "page",
                  }
                : { mode: "free", x: Math.round(box.x), y: Math.round(box.y), space: "viewport" };
              lastFreeMiniDock = { ...miniDock };
            } else {
              cardOpenPos = { x: Math.round(box.x), y: Math.round(box.y) };
            }
          }
          present(box, { animate: true });
        }
      } else {
        if (placement === "below") {
          want.iw = Math.max(MIN_W, Math.min(1100, want.iw + dx));
          want.ih = Math.max(MIN_H, Math.min(850, want.ih + dy));
        } else {
          want.w = Math.max(MIN_W, Math.min(1100, want.w + dx));
          want.h = Math.max(MIN_H, Math.min(850, want.h + dy));
        }
        sync(true);
      }
      save();
    });
  }

  const applyMiniTargetForPreference = () => {
    if (preference === "below") {
      if (belowMinimizeTarget === "slot") miniDock = { mode: "slot" };
      else if (lastFreeMiniDock) miniDock = { ...lastFreeMiniDock };
    } else if (miniDock?.mode === "slot") {
      miniDock = lastFreeMiniDock ? { ...lastFreeMiniDock } : null;
    }
  };

  const toggleLayoutMode = () => {
    preference = preference === "below" ? "auto" : "below";
    manual = false;
    applyPolicyOnModeSwitch(modeKeyForPref(preference));
    applyMiniTargetForPreference();
    sync(true);
    recordFoldedState();
    if (placement === "below" && !folded) anchor?.scrollIntoView({ block: "nearest", behavior: "instant" });
  };

  const setFolded = (next, { animate = true, focus = false } = {}) => {
    const target = Boolean(next);
    if (target === folded) return;
    folded = target;
    if (folded) applyMiniTargetForPreference();
    sync(animate);
    recordFoldedState();
    if (folded) onFolded?.();
    if (focus) (folded ? controls?.miniOpen : controls?.fold)?.focus({ preventScroll: true });
  };

  const toggleFoldMode = () => setFolded(!folded, { animate: true, focus: true });

  const setDragDockMagnet = (next) => {
    dragDockMagnet = next !== false;
    if (!dragDockMagnet) {
      hideMagnetHint();
      delete shell.dataset.magnetBelow;
    }
  };

  const setFoldPolicies = ({ card, below } = {}) => {
    const valid = ["remember", "minimized", "expanded"];
    if (valid.includes(card)) foldPolicies.card = card;
    if (valid.includes(below)) foldPolicies.below = below;
  };

  const setMiniStyle = (style) => {
    const next = style === "full" ? "full" : "compact";
    if (next === miniStyle) return;
    miniStyle = next;
    shell.dataset.miniStyle = miniStyle;
    if (visible && folded) sync(true);
  };

  const setMiniScrollBehavior = (next) => {
    const normalized = next === "page" ? "page" : "fixed";
    if (normalized === miniScrollBehavior) return;
    const oldOrigin = getDocOrigin();
    miniScrollBehavior = normalized;
    if (miniDock?.mode === "free") {
      if (normalized === "page" && miniDock.space !== "page") {
        miniDock = {
          mode: "free",
          x: Math.round(miniDock.x - oldOrigin.left),
          y: Math.round(miniDock.y - oldOrigin.top),
          space: "page",
        };
        save();
      } else if (normalized === "fixed" && miniDock.space === "page") {
        const vw = doc.documentElement.clientWidth || win.innerWidth;
        const vh = doc.documentElement.clientHeight || win.innerHeight;
        const w = miniStyle === "compact" ? 60 : 296;
        const h = miniStyle === "compact" ? 38 : 48;
        miniDock = {
          mode: "free",
          x: Math.round(Math.min(Math.max(8, miniDock.x + oldOrigin.left), Math.max(8, vw - w - 8))),
          y: Math.round(Math.min(Math.max(8, miniDock.y + oldOrigin.top), Math.max(8, vh - h - 8))),
          space: "viewport",
        };
        save();
      }
      lastFreeMiniDock = { ...miniDock };
    }
    if (visible && folded) sync(false);
  };

  const setBelowMinimizeTarget = (next) => {
    belowMinimizeTarget = next === "remember" ? "remember" : "slot";
  };

  const boundHandles = new WeakSet();
  function attachOnce(handle, kind) {
    if (!handle || boundHandles.has(handle)) return;
    boundHandles.add(handle);
    attachHandle(handle, kind);
  }

  function bind(c = {}) {
    controls = { ...(controls || {}), ...c };
    attachOnce(c.move, "move");
    attachOnce(c.miniMove, "move");
    attachOnce(c.zenMove, "move");
    attachOnce(resize, "resize");
    attachOnce(resizeLeft, "resize-left");

    const brandRow = root.querySelector(".brand-row");
    if (brandRow && !boundHandles.has(brandRow)) {
      boundHandles.add(brandRow);
      brandRow.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button, a, input, select, summary, details, .zy-grip, .zy-pop, .infer-popover, [role='dialog']")) return;
        begin(e, "move");
      });
      brandRow.addEventListener("pointermove", move);
      brandRow.addEventListener("pointerup", (e) => finish(e));
      brandRow.addEventListener("pointercancel", (e) => finish(e, true));
      brandRow.addEventListener("lostpointercapture", (e) => {
        if (reparenting || suppressLostCapture) {
          suppressLostCapture = false;
          return;
        }
        finish(e, true);
      });
    }

    if (c.position && !boundHandles.has(c.position)) {
      boundHandles.add(c.position);
      c.position.addEventListener("click", toggleLayoutMode);
    }
    if (c.fold && !boundHandles.has(c.fold)) {
      boundHandles.add(c.fold);
      c.fold.addEventListener("click", () => {
        if (folded) {
          if (typeof onRequestExpand === "function") onRequestExpand();
          else toggleFoldMode();
        } else {
          setFolded(true, { animate: true, focus: true });
        }
      });
    }
    if (c.zenFold && !boundHandles.has(c.zenFold)) {
      boundHandles.add(c.zenFold);
      c.zenFold.addEventListener("click", () => {
        setFolded(true, { animate: true, focus: true });
      });
    }
    if (c.miniOpen && !boundHandles.has(c.miniOpen)) {
      boundHandles.add(c.miniOpen);
      c.miniOpen.addEventListener("click", () => {
        if (folded && typeof onRequestExpand === "function") onRequestExpand();
        else toggleFoldMode();
      });
    }
  }

  function returnVideo() {
    if (placement === "below" && player) {
      const p = getRawPlayerRect();
      if (p && p.bottom < 80) player.scrollIntoView({ block: "start", behavior: "instant" });
    }
    if (typeof returnToVideo === "function") returnToVideo();
    else setFolded(true, { animate: true, focus: true });
  }

  win.addEventListener("zhenye:companion-command", (e) => {
    const cmd = e.detail?.command;
    if (!visible) return;
    if (cmd === "toggle-layout") toggleLayoutMode();
    else if (cmd === "toggle-fold") toggleFoldMode();
    else if (cmd === "close") returnVideo();
  });

  win.addEventListener(
    "resize",
    () => {
      cancelGesture(true);
      schedule();
    },
    { passive: true },
  );
  doc.addEventListener("scroll", schedule, { passive: true, capture: true });
  doc.addEventListener("fullscreenchange", () => {
    if (visible) sync(true);
  });
  doc.addEventListener("webkitfullscreenchange", () => {
    if (visible) sync(true);
  });

  const timer = win.setInterval(() => {
    if (visible && !doc.hidden) schedule();
  }, 600);
  win.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      win.clearInterval(timer);
      observer?.disconnect();
      modeObserver?.disconnect();
    }
  });

  const setBelowMiniConfig = ({ anchor: nextAnchor, offset } = {}) => {
    const valid = ["toolbar-after", "toolbar-right", "player-center", "custom"];
    let changed = false;
    if (nextAnchor && valid.includes(nextAnchor) && nextAnchor !== belowMiniAnchor) {
      belowMiniAnchor = nextAnchor;
      changed = true;
    }
    if (offset && typeof offset === "object") {
      const nx = Number(offset.x);
      const ny = Number(offset.y);
      if (Number.isFinite(nx) && Number.isFinite(ny)) {
        const rx = Math.min(2000, Math.max(-2000, Math.round(nx)));
        const ry = Math.min(2000, Math.max(-2000, Math.round(ny)));
        if (rx !== belowMiniOffset.x || ry !== belowMiniOffset.y) {
          belowMiniOffset = { x: rx, y: ry };
          changed = true;
        }
      }
    }
    if (changed && visible && folded && preference === "below") sync(false);
  };

  return {
    bind,
    show,
    showFolded,
    hide,
    returnVideo,
    setFolded,
    isFolded: () => folded,
    isDragging: () => Boolean(interaction) || Date.now() - lastInteractionEndAt < 220,
    setMiniStyle,
    setMiniScrollBehavior,
    setBelowMinimizeTarget,
    setBelowMiniConfig,
    setDragDockMagnet,
    setFoldPolicies,
    shouldStartExpanded,
    getPlacement: () => placement,
  };
}

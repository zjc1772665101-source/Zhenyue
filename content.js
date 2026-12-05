/**
 * Bili Digest 内容脚本。
 *
 * 运行在 B站视频页（bilibili.com/video/*）上，负责：
 * 1. 从页面读取视频上下文（BV 号、cid、标题、UP 主）；
 * 2. 在视频标题右侧注入「精读」按钮，点击打开侧边栏；
 * 3. 响应侧边栏的时间戳跳转和当前播放时间查询；
 * 4. 显示笔记保存成功等轻量提示。
 */

const DEBUG = false;

const debugLog = (...args) => {
  if (DEBUG) console.log("[BiliDigest Content]", ...args);
};

let buttonHost = null;
let noteButtonHost = null;
let showMarkButton = true;
let videoActionButtonSize = 44;
let noteSaving = false;
let noteKeyboardListenerAdded = false;
let lastUrl = location.href;
let updateTimer = null;
const DOCK_TOP_STORAGE_KEY = "bili_digest_dock_top";
const DOCK_DEFAULT_TOP = 84;
const DOCK_BUTTON_GAP = 10;
let dockTop = DOCK_DEFAULT_TOP;

// ============================================================
// 视频上下文
// ============================================================

function getBvid() {
  const match = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/);
  if (match) return match[1];
  return new URLSearchParams(location.search).get("bvid") || "";
}

function getCid() {
  const state = window.__INITIAL_STATE__ || {};
  const videoData = state.videoData || {};
  const pageParam = Number(new URLSearchParams(location.search).get("p")) || 0;

  // 优先按 URL 的 p 参数取对应分 P 的 cid。
  // 切 P 是 SPA 更新，SSR 里的 videoData.cid 和 state.cid 仍是 P1 的值，
  // 直接读它们会导致切 P 后字幕永远停在第一集。
  if (pageParam > 0 && Array.isArray(videoData.pages)) {
    const page = videoData.pages[pageParam - 1];
    if (page?.cid) return Number(page.cid) || 0;
  }

  let cid =
    window.__playinfo__?.data?.cid ?? videoData?.cid ?? state.cid ?? 0;
  if (!cid && Array.isArray(videoData.pages)) {
    cid = videoData.pages[0]?.cid ?? 0;
  }
  return Number(cid) || 0;
}

function getAid() {
  const state = window.__INITIAL_STATE__ || {};
  const videoData = state.videoData || {};
  return Number(videoData?.aid ?? state.aid) || 0;
}

function getVideoContext() {
  const videoData = window.__INITIAL_STATE__?.videoData;
  const video = document.querySelector("video");

  const title =
    document.querySelector("h1.video-title")?.textContent?.trim() ||
    document.querySelector(".video-info h1")?.textContent?.trim() ||
    document.querySelector("#viewbox_report h1")?.textContent?.trim() ||
    videoData?.title ||
    document.title.replace(/[_\-—].*哔哩哔哩.*$/, "").trim() ||
    "";

  const authorElement =
    document.querySelector(".up-name") ||
    document.querySelector(".up-info .name");
  const author =
    (authorElement?.textContent || "").trim() ||
    videoData?.owner?.name ||
    "";
  const authorMid =
    Number(videoData?.owner?.mid) ||
    Number(window.__INITIAL_STATE__?.upInfo?.mid) ||
    Number(window.__INITIAL_STATE__?.upData?.mid) ||
    Number(
      authorElement?.closest("a")?.href?.match(/space\.bilibili\.com\/(\d+)/)?.[1],
    ) ||
    0;

  const context = {
    bvid: getBvid(),
    cid: getCid(),
    aid: getAid(),
    title,
    author,
    authorMid,
    page: Number(new URLSearchParams(location.search).get("p")) || 1,
    currentTime: video ? Math.floor(video.currentTime) : 0,
    paused: video ? video.paused : true,
  };
  debugLog("getVideoContext", context);
  return context;
}

// ============================================================
// 消息处理
// ============================================================

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.action) {
    case "getVideoContext":
      sendResponse(getVideoContext());
      return false;
    case "getCurrentTime": {
      const video = document.querySelector("video");
      sendResponse({
        currentTime: video ? Math.floor(video.currentTime) : 0,
        paused: video ? video.paused : true,
      });
      return false;
    }
    case "seekTo": {
      seekToTimestamp(message.seconds);
      sendResponse({ success: true });
      return false;
    }
    case "showToast": {
      showToast(message.text, message.kind);
      sendResponse({ success: true });
      return false;
    }
    case "switchPart": {
      const url = new URL(location.href);
      const page = Math.max(1, Number(message.page) || 1);
      if (page > 1) {
        url.searchParams.set("p", String(page));
      } else {
        url.searchParams.delete("p");
      }
      location.href = url.toString();
      sendResponse({ success: true });
      return false;
    }
    default:
      sendResponse({ success: false, error: "未知操作" });
      return false;
  }
});

function seekToTimestamp(seconds) {
  const video = document.querySelector("video");
  if (!video) return;
  video.currentTime = Math.max(0, Number(seconds) || 0);
  if (video.paused) {
    video.play().catch(() => {
      // 浏览器自动播放策略可能拒绝，忽略即可
    });
  }
}

// ============================================================
// 「精读」与「标记」右侧安全停靠按钮
//
// 注意：B站整个页面（含顶部导航）由 Vue 服务端渲染并 hydration。
// 按钮绝不插进 B站自己管理的节点里，统一挂在 body 下的独立宿主上做 fixed 定位。
// 改为右侧视口边缘垂直成组停靠（精读在上、标记在下），彻底杜绝遮挡视频标题，
// 且支持按住拖拽调整高度并持久化记住偏好位置。
// ============================================================

function loadSavedDockTop() {
  try {
    const raw = window.localStorage?.getItem(DOCK_TOP_STORAGE_KEY);
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  } catch {}
  return DOCK_DEFAULT_TOP;
}

function saveDockTop(value) {
  try {
    window.localStorage?.setItem(DOCK_TOP_STORAGE_KEY, String(Math.round(value)));
  } catch {}
}

function clampDockTop(rawTop) {
  const size = normalizeVideoActionButtonSize(videoActionButtonSize);
  const stackHeight = showMarkButton ? size * 2 + DOCK_BUTTON_GAP : size;
  const minTop = 72;
  const maxTop = Math.max(minTop, window.innerHeight - stackHeight - 56);
  return Math.min(maxTop, Math.max(minTop, Math.round(rawTop)));
}

function syncDockedPositions() {
  dockTop = clampDockTop(dockTop);
  const size = normalizeVideoActionButtonSize(videoActionButtonSize);
  if (buttonHost?.isConnected) {
    buttonHost.style.top = `${dockTop}px`;
    buttonHost.style.right = "14px";
    buttonHost.style.left = "auto";
  }
  if (noteButtonHost?.isConnected && !getFullscreenTarget()) {
    const noteTop = buttonHost?.isConnected && buttonHost.style.display !== "none"
      ? dockTop + size + DOCK_BUTTON_GAP
      : dockTop;
    noteButtonHost.style.top = `${noteTop}px`;
    noteButtonHost.style.right = "14px";
    noteButtonHost.style.left = "auto";
  }
}

function attachVerticalDrag(button, onClick) {
  let pointerId = null;
  let startY = 0;
  let startTop = 0;
  let dragged = false;

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pointerId = event.pointerId;
    startY = event.clientY;
    startTop = dockTop;
    dragged = false;
    button.setPointerCapture?.(pointerId);
  });

  button.addEventListener("pointermove", (event) => {
    if (pointerId !== event.pointerId) return;
    const dy = event.clientY - startY;
    if (!dragged && Math.abs(dy) >= 6) {
      dragged = true;
      button.style.cursor = "grabbing";
    }
    if (dragged) {
      dockTop = clampDockTop(startTop + dy);
      syncDockedPositions();
    }
  });

  const finishDrag = (event) => {
    if (pointerId !== event.pointerId) return;
    button.releasePointerCapture?.(pointerId);
    pointerId = null;
    button.style.cursor = "pointer";
    if (dragged) {
      saveDockTop(dockTop);
    }
  };

  button.addEventListener("pointerup", finishDrag);
  button.addEventListener("pointercancel", finishDrag);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragged) {
      dragged = false;
      return;
    }
    onClick(event);
  });
}

function createDigestButton() {
  const button = document.createElement("button");
  button.id = "bili-digest-button";
  button.type = "button";
  button.title = "打开 Bili Digest（可按住上下拖动位置）";
  button.textContent = "精读";

  applyVideoActionButtonStyle(button);

  button.addEventListener("mouseenter", () => {
    button.style.background = "#00aeec";
    button.style.borderColor = "#00aeec";
  });
  button.addEventListener("mouseleave", () => {
    button.style.background = "#18191c";
    button.style.borderColor = "rgba(255, 255, 255, 0.22)";
  });
  attachVerticalDrag(button, async () => {
    try {
      const result = await chrome.runtime.sendMessage({ action: "openSidePanel" });
      if (result && (result.opened === false || result.success === false)) {
        showToast(result.hint || "请点击浏览器工具栏上的 Bili Digest 图标打开侧栏");
      }
    } catch (error) {
      console.error("[BiliDigest] 打开侧边栏失败", error);
      showToast("打开侧边栏失败，请点击浏览器工具栏上的 Bili Digest 图标");
    }
  });

  return button;
}

function normalizeVideoActionButtonSize(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 44;
  return Math.min(80, Math.max(36, Math.round(numeric / 2) * 2));
}

function applyVideoActionButtonStyle(button) {
  if (!button) return;
  const size = normalizeVideoActionButtonSize(videoActionButtonSize);
  const fontSize = Math.max(12, Math.round(size * 0.31));
  const borderRadius = Math.min(12, Math.max(6, Math.round(size * 0.2)));
  button.style.cssText = `
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: ${size}px;
    height: ${size}px;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: ${borderRadius}px;
    background: #18191c;
    color: #ffffff;
    font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: ${fontSize}px;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    white-space: nowrap;
    flex: 0 0 auto;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.24);
    transition: background 0.15s ease, border-color 0.15s ease;
    user-select: none;
    touch-action: none;
  `;
}

function ensureButtonHost() {
  if (buttonHost?.isConnected) return buttonHost;
  buttonHost = document.createElement("div");
  buttonHost.id = "bili-digest-button-host";
  buttonHost.style.cssText = "position: fixed; right: 14px; z-index: 9998; display: none;";
  buttonHost.appendChild(createDigestButton());
  (document.body || document.documentElement).appendChild(buttonHost);
  syncDockedPositions();
  return buttonHost;
}

function updateButton() {
  if (!getBvid() || getFullscreenTarget()) {
    if (buttonHost) buttonHost.style.display = "none";
    syncDockedPositions();
    return;
  }

  const host = ensureButtonHost();
  host.style.display = "block";
  syncDockedPositions();
}

function scheduleUpdate(delay = 100) {
  if (updateTimer) clearTimeout(updateTimer);
  updateTimer = setTimeout(() => {
    updateTimer = null;
    updateButton();
    updateNoteButton();
  }, delay);
}

// ============================================================
// 「标记」悬浮按钮 + N 快捷键
// ============================================================

function ensureNoteButtonHost() {
  if (noteButtonHost?.isConnected) return noteButtonHost;
  noteButtonHost = document.createElement("div");
  noteButtonHost.id = "bili-digest-note-button-host";
  noteButtonHost.style.cssText =
    "position: fixed; right: 14px; z-index: 9998; display: none;";

  const button = document.createElement("button");
  button.id = "bili-digest-note-button";
  button.type = "button";
  button.title = "标记当前播放位置（快捷键 N，可拖动位置）";
  button.textContent = "标记";
  applyVideoActionButtonStyle(button);
  button.addEventListener("mouseenter", () => {
    button.style.background = "#fb7299";
    button.style.borderColor = "#fb7299";
  });
  button.addEventListener("mouseleave", () => {
    button.style.background = "#18191c";
    button.style.borderColor = "rgba(255, 255, 255, 0.22)";
  });
  attachVerticalDrag(button, () => {
    captureCurrentNote();
  });

  noteButtonHost.appendChild(button);
  (document.body || document.documentElement).appendChild(noteButtonHost);
  syncDockedPositions();
  return noteButtonHost;
}

function removeNoteButtonHost() {
  if (noteButtonHost) {
    noteButtonHost.remove();
    noteButtonHost = null;
  }
}

function updateNoteButton() {
  if (!showMarkButton) {
    removeNoteButtonHost();
    return;
  }
  const video = document.querySelector("video");
  const visible = Boolean(getBvid() && video);
  if (!visible) {
    if (noteButtonHost) noteButtonHost.style.display = "none";
    return;
  }
  ensureNoteButtonHost().style.display = "block";
  syncDockedPositions();
}

function getFullscreenTarget() {
  const fullscreen =
    document.fullscreenElement || document.webkitFullscreenElement;
  if (!fullscreen) return null;
  return fullscreen.nodeName === "VIDEO"
    ? fullscreen.parentElement
    : fullscreen;
}

function positionNoteButton() {
  updateButton();
  if (!showMarkButton) {
    removeNoteButtonHost();
    return;
  }
  const fullscreenTarget = getFullscreenTarget();
  if (fullscreenTarget) {
    ensureNoteButtonHost();
    if (noteButtonHost.parentElement !== fullscreenTarget) {
      fullscreenTarget.appendChild(noteButtonHost);
    }
    noteButtonHost.style.cssText =
      "position: absolute; top: 20px; right: 20px; z-index: 2147483647; display: block;";
    return;
  }
  if (noteButtonHost) {
    if (noteButtonHost.parentElement !== document.body) {
      (document.body || document.documentElement).appendChild(noteButtonHost);
    }
    noteButtonHost.style.cssText =
      "position: fixed; right: 14px; z-index: 9998; display: none;";
    updateNoteButton();
  }
}

async function captureCurrentNote() {
  if (!showMarkButton) return;
  if (noteSaving) return;
  const context = getVideoContext();
  if (!context.bvid) return;

  const video = document.querySelector("video");
  // 用户反应过来再点按钮时，真正想记的是几秒前那句，往前回退 3 秒
  const seconds = Math.max(0, Math.floor((video?.currentTime ?? 0)) - 3);

  noteSaving = true;
  const button = noteButtonHost?.firstElementChild;
  const originalText = button?.textContent;
  if (button) button.textContent = "保存中…";

  try {
    const result = await chrome.runtime.sendMessage({
      action: "captureNote",
      bvid: context.bvid,
      cid: context.cid,
      aid: context.aid,
      page: context.page || 1,
      seconds,
      videoTitle: context.title,
      author: context.author,
    });
    if (!result || result.success === false) {
      throw new Error(result?.error || "保存失败");
    }
    showToast(`已标记：${String(result.note?.text || "").slice(0, 42)}`);
  } catch (error) {
    showToast(`标记失败：${error.message}`, "error");
  } finally {
    noteSaving = false;
    if (button) button.textContent = originalText;
  }
}

function handleNoteKeyboardShortcut(event) {
  if (!showMarkButton) return;
  if (event.key && event.key.toLowerCase() !== "n") return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const active = document.activeElement;
  if (
    active &&
    (active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.isContentEditable)
  ) {
    return;
  }
  event.preventDefault();
  captureCurrentNote();
}

// ============================================================
// SPA 导航监听（B站切视频不刷新页面）
// ============================================================

function watchNavigation() {
  const check = () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      debugLog("URL 变化，重新定位按钮");
      scheduleUpdate(500);
    }
  };

  window.addEventListener("popstate", check);

  // 兜底轮询：B站部分导航不走 history API
  setInterval(() => {
    check();
    updateButton();
    updateNoteButton();
  }, 1000);
}

function applyShowMarkButton(value) {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : value;
  showMarkButton = normalized !== false && !["false", "0", "off", "no"].includes(normalized);
  if (!showMarkButton) removeNoteButtonHost();
  updateNoteButton();
  if (showMarkButton) positionNoteButton();
}

function applyVideoActionButtonSize(value) {
  videoActionButtonSize = normalizeVideoActionButtonSize(value);
  applyVideoActionButtonStyle(buttonHost?.firstElementChild);
  applyVideoActionButtonStyle(noteButtonHost?.firstElementChild);
  scheduleUpdate(0);
  positionNoteButton();
}

async function loadContentSettings() {
  try {
    const localData = await chrome.storage?.local?.get?.("contentDisplayConfig").catch(() => null);
    if (localData?.contentDisplayConfig) {
      applyShowMarkButton(localData.contentDisplayConfig.showMarkButton);
      applyVideoActionButtonSize(localData.contentDisplayConfig.videoActionButtonSize);
      return;
    }
    const result = await chrome.runtime.sendMessage({ action: "getContentSettings" });
    applyShowMarkButton(result?.showMarkButton);
    applyVideoActionButtonSize(result?.videoActionButtonSize);
  } catch {
    applyShowMarkButton(true);
    applyVideoActionButtonSize(44);
  }
}

// ============================================================
// 轻提示
// ============================================================

function showToast(text, kind = "info") {
  document.getElementById("bili-digest-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "bili-digest-toast";
  toast.textContent = text;
  const background = kind === "error" ? "#f85a54" : "#00aeec";
  toast.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483647;
    max-width: 360px;
    padding: 12px 18px;
    border-radius: 10px;
    background: ${background};
    color: #fff;
    font-size: 13px;
    line-height: 1.5;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  `;
  const fullscreenTarget = getFullscreenTarget();
  (fullscreenTarget || document.body).appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ============================================================
// 初始化
// ============================================================

function init() {
  dockTop = loadSavedDockTop();
  if (!noteKeyboardListenerAdded) {
    document.addEventListener("keydown", handleNoteKeyboardShortcut);
    noteKeyboardListenerAdded = true;
  }
  window.addEventListener("resize", () => scheduleUpdate(100), { passive: true });
  document.addEventListener("fullscreenchange", positionNoteButton);
  document.addEventListener("webkitfullscreenchange", positionNoteButton);
  chrome.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes.contentDisplayConfig) return;
    const val = changes.contentDisplayConfig.newValue;
    if (val) {
      applyShowMarkButton(val.showMarkButton);
      applyVideoActionButtonSize(val.videoActionButtonSize);
    }
  });
  watchNavigation();
  updateButton();
  updateNoteButton();
  loadContentSettings();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

import { createUserscriptStorage, createDataBackup, parseDataBackup, mergeRestoredData, applyDataSafely } from "./storage.js";
import { createUserscriptFetch } from "./network.js";
import { createChromeBridge } from "./bridge.js";
import { makeCompanion } from "./companion.js";
import { applyArcSpaceTheme } from "../lib/arcmd-theme.js";

// ASSETS 与 FEATURES 由构建脚本静态内联；安装后不下载或执行远程 JS。
const gm = {
  getValue: GM_getValue,
  setValue: GM_setValue,
  deleteValue: GM_deleteValue,
  listValues: GM_listValues,
  addValueChangeListener: GM_addValueChangeListener,
  removeValueChangeListener: GM_removeValueChangeListener,
};

function createScopedDocument(root, app) {
  const documentProxy = new Proxy(document, {
    get(target, property) {
      if (property === "documentElement" || property === "body") return app;
      if (property === "activeElement") return root.activeElement || target.activeElement;
      if (["getElementById", "querySelector", "querySelectorAll", "addEventListener", "removeEventListener", "dispatchEvent"].includes(property)) {
        return root[property].bind(root);
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return documentProxy;
}

function start() {
  if (document.getElementById("zhenye-userscript-host")) return;
  const storage = createUserscriptStorage(gm);
  const fetchAdapter = createUserscriptFetch(GM_xmlhttpRequest, ASSETS.resources);
  const nativeWindow = window;
  const pageWindow = typeof unsafeWindow === "object" ? unsafeWindow : nativeWindow;
  const clipboardNavigator = new Proxy(navigator, {
    get(target, property) {
      if (property === "clipboard") return { async writeText(text) { GM_setClipboard(String(text), "text"); } };
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const host = document.createElement("div");
  host.id = "zhenye-userscript-host";
  host.style.cssText = "all:initial;position:fixed;top:0;right:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;z-index:2147483647;overflow:visible;";
  const root = host.attachShadow({ mode: "closed" });
  const contentPortal = document.createElement("div");
  contentPortal.className = "bd-content-portal";
  const contentDocument = new Proxy(document, {
    get(target, property) {
      if (property === "body") return contentPortal;
      if (property === "activeElement") return root.activeElement || target.activeElement;
      if (property === "getElementById") return (id) => root.getElementById(id) || target.getElementById(id);
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const style = document.createElement("style");
  style.textContent = ASSETS.css + "\n" + ASSETS.shellCss;
  root.append(style);

  const shell = document.createElement("aside");
  shell.className = "bd-shell";
  shell.setAttribute("aria-label", "帧页阅读工作台");
  shell.hidden = true;

  const resize = document.createElement("div");
  resize.className = "bd-resize";
  resize.setAttribute("role", "separator");
  resize.setAttribute("aria-label", "缩放阅读台（方向键也可调整）");
  resize.setAttribute("aria-orientation", "horizontal");
  resize.setAttribute("aria-valuemin", "336");
  resize.setAttribute("aria-valuemax", "1100");
  resize.setAttribute("tabindex", "0");

  const resizeLeft = document.createElement("div");
  resizeLeft.className = "bd-resize-left";
  resizeLeft.setAttribute("aria-hidden", "true");

  const geomHud = document.createElement("div");
  geomHud.className = "zy-geom-hud";
  geomHud.hidden = true;
  geomHud.setAttribute("aria-hidden", "true");

  const app = document.createElement("div");
  app.className = "bd-app";
  app.dataset.runtime = "userscript";
  app.dataset.theme = GM_getValue("bili-digest:userscript:v1:theme", "light");
  app.dataset.ink = GM_getValue("bili-digest:userscript:v1:inkTheme", "lapis");
  app.dataset.paper = GM_getValue("bili-digest:userscript:v1:paperPreset", "warm");

  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.className = "bd-launcher";
  launcher.hidden = true;
  launcher.setAttribute("aria-label", "打开帧页");
  launcher.setAttribute("aria-expanded", "false");

  const mini = document.createElement("div");
  mini.className = "zy-mini";
  mini.hidden = true;

  const magnetHint = document.createElement("div");
  magnetHint.className = "zy-dock-magnet-hint";
  magnetHint.hidden = true;
  magnetHint.setAttribute("aria-hidden", "true");
  magnetHint.innerHTML = "<span>松手吸附到视频下方</span>";

  shell.append(resizeLeft, resize, geomHud, app, mini);
  root.append(contentPortal, magnetHint, shell, launcher);
  document.body.append(host);

  let mounted = false;
  let panelApi;
  let fontsRegistered = false;
  let opened = false;

  const companion = makeCompanion({
    host,
    root,
    shell,
    app,
    resize,
    resizeLeft,
    geomHud,
    magnetHint,
    nativeWindow,
    gm,
    onRequestExpand: () => expandPanel(),
    onFolded: () => {
      host.dataset.open = "false";
    },
    onBelowMiniCustomOffset: ({ anchor, offset }) => {
      bridge.sidepanel.runtime.sendMessage({
        action: "setSettings",
        settings: { belowMiniAnchor: anchor, belowMiniOffset: offset },
      }).catch(() => {});
    },
    returnToVideo: () => collapsePanel({ focus: true }),
  });

  const icon = (name, paths) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "zy-window-icon";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.innerHTML =
      '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round">' +
      paths +
      "</svg>";
    return b;
  };

  // 常驻最小化入口胶囊（无 × 按钮，仅保留拖拽手柄与展开按钮；点击后懒挂载阅读台）
  const miniMove = icon(
    "移动阅读小条",
    '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  );
  miniMove.classList.add("zy-grip");
  const miniOpen = document.createElement("button");
  miniOpen.type = "button";
  miniOpen.id = "zyMiniOpen";
  miniOpen.className = "zy-mini-open";
  miniOpen.title = "展开帧页";
  miniOpen.setAttribute("aria-label", "展开帧页");
  miniOpen.innerHTML =
    '<span class="mini-mark" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.5A1.5 1.5 0 0 1 6 4h5a2 2 0 0 1 2 2v13a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 1 4.5 16V5.5Z"/><path d="M19.5 5.5A1.5 1.5 0 0 0 18 4h-5a2 2 0 0 0-2 2v13a1.5 1.5 0 0 1 1.5-1.5H18a1.5 1.5 0 0 0 1.5-1.5V5.5Z"/></svg></span><span class="zy-mini-copy"><strong id="zyMiniTitle">继续阅读</strong></span><svg class="zy-mini-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 17 17 7"/><polyline points="8 7 17 7 17 16"/></svg>';
  const miniTitle = miniOpen.querySelector("#zyMiniTitle");
  mini.replaceChildren(miniMove, miniOpen);
  companion.bind({ miniMove, miniOpen, mini, miniTitle });

  const registerFonts = () => {
    if (fontsRegistered || typeof FontFace !== "function" || !document.fonts) return;
    fontsRegistered = true;
    for (const face of ASSETS.fonts) {
      document.fonts.add(
        new FontFace(face.family, `url(${ASSETS.fontFiles[face.file]})`, {
          weight: face.weight,
          style: face.style,
          unicodeRange: face.unicodeRange,
          display: "swap",
        }),
      );
    }
  };

  const bridge = createChromeBridge({
    storage,
    openPanel: () => expandPanel(),
    openTab: (url) => GM_openInTab(url, { active: true, insert: true }),
    getCurrentUrl: () => location.href,
    version: ASSETS.version,
    queryLocalFonts: typeof nativeWindow.queryLocalFonts === "function" ? nativeWindow.queryLocalFonts.bind(nativeWindow) : undefined,
  });

  const baseEnvironment = {
    fetch: fetchAdapter,
    navigator: clipboardNavigator,
    document,
    window: nativeWindow,
    pageWindow,
    isPanelOpen: () => mounted && opened && !companion.isFolded() && !document.hidden,
  };
  FEATURES.background({ ...baseEnvironment, chrome: bridge.background });
  FEATURES.content({ ...baseEnvironment, document: contentDocument, chrome: bridge.content });

  document.addEventListener("visibilitychange", () => {
    if (mounted && opened && !companion.isFolded() && !document.hidden) panelApi?.refreshUserscriptPanel();
  });

  const download = (text, filename) => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    root.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  const addDataBackupControls = () => {
    const body = root.querySelector("#accordionBackup .accordion-body");
    const hint = document.createElement("p");
    hint.className = "hint dim";
    hint.textContent =
      "从 Bili Digest 迁入：先在旧版导出完整数据，再在这里点「恢复全部数据」。完整备份包含设置、笔记、历史、字幕、概览、翻译和对话；恢复会合并笔记与历史。密钥默认不导出。";
    const row = document.createElement("div");
    row.className = "button-row";
    const exportButton = document.createElement("button");
    exportButton.id = "exportAllDataBtn";
    exportButton.className = "ghost-btn";
    exportButton.textContent = "备份全部数据";
    exportButton.type = "button";
    const importButton = document.createElement("button");
    importButton.id = "importAllDataBtn";
    importButton.className = "ghost-btn";
    importButton.textContent = "恢复全部数据";
    importButton.type = "button";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.id = "allDataImportFile";
    fileInput.accept = ".json,application/json";
    fileInput.hidden = true;
    const status = document.createElement("p");
    status.id = "allDataTransferStatus";
    status.className = "hint";
    status.setAttribute("role", "status");
    row.append(exportButton, importButton, fileInput);
    body.append(hint, row, status);
    let dataOperationPending = false;
    const setDataOperation = (active) => {
      dataOperationPending = active;
      for (const button of row.querySelectorAll("button")) button.disabled = active;
    };
    const updateSettings = async (settings) => {
      const result = await bridge.sidepanel.runtime.sendMessage({ action: "setSettings", settings });
      if (result?.success === false) throw new Error(result.error);
    };
    exportButton.addEventListener("click", async () => {
      try {
        const values = await storage.local.get(null);
        const includeApiKeys = root.getElementById("includeApiKeyExportCheckbox").checked;
        download(
          JSON.stringify(createDataBackup(values, { includeApiKeys }), null, 2),
          `bili-digest-data-${new Date().toISOString().slice(0, 10)}.json`,
        );
        status.textContent = "已导出完整数据备份";
      } catch (error) {
        status.textContent = error.message;
      }
    });
    importButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file || dataOperationPending) return;
      setDataOperation(true);
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error("完整备份文件超过 50 MB");
        const restored = parseDataBackup(await file.text());
        if (
          !nativeWindow.confirm(
            `恢复完整备份会合并笔记与历史，并更新同名设置和缓存。${
              restored.includesApiKeys ? "备份包含 API Key，会覆盖当前密钥。" : "当前密钥会保留。"
            }是否继续？`,
          )
        ) {
          return;
        }
        const current = await storage.local.get(null);
        const safetyBackup = createDataBackup(current, { includeApiKeys: true });
        await storage.local.set({ __restoreBackup: safetyBackup });
        const values = mergeRestoredData(current, restored.data);
        await applyDataSafely(storage.local, { ...current, ...values }, updateSettings);
        await panelApi?.refreshUserscriptSettings();
        status.textContent = "恢复完成，已保留恢复前快照；刷新页面查看恢复结果。";
      } catch (error) {
        status.textContent = `恢复失败：${error.message}`;
      } finally {
        fileInput.value = "";
        setDataOperation(false);
      }
    });
    const rollback = document.createElement("button");
    rollback.type = "button";
    rollback.className = "ghost-btn";
    rollback.id = "rollbackDataRestoreBtn";
    rollback.textContent = "撤销上次恢复";
    row.append(rollback);
    rollback.addEventListener("click", async () => {
      if (dataOperationPending) return;
      setDataOperation(true);
      try {
        const { __restoreBackup } = await storage.local.get("__restoreBackup");
        if (!__restoreBackup?.data) throw new Error("没有可撤销的恢复记录");
        if (!nativeWindow.confirm("撤销会恢复上次导入前的数据，导入后新增的笔记等改动会被回退。是否继续？")) return;
        await applyDataSafely(storage.local, __restoreBackup.data, updateSettings);
        await panelApi?.refreshUserscriptSettings();
        await storage.local.remove("__restoreBackup");
        status.textContent = "已撤销上次恢复，请刷新页面。";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        setDataOperation(false);
      }
    });
  };

  const mount = () => {
    if (mounted) return;
    registerFonts();
    app.innerHTML = ASSETS.html;
    if (ASSETS.fontPack === "lite") {
      const hint = document.createElement("p");
      hint.className = "hint dim";
      hint.textContent = "轻量油猴版：内置 Stack Sans；中文优先调用本机 MiSans 或系统无衬线字体，全部排版设置兼容。";
      root.querySelector("#accordionTypography .accordion-body")?.prepend(hint);
    }

    const move = icon(
      "移动阅读台（拖拽或方向键）",
      '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    );
    move.classList.add("zy-grip");
    root.querySelector(".brand-row").prepend(move);

    const position = icon("在视频下方阅读", '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h18m-12 3.5h6"/>');
    position.id = "zyModeButton";
    const fold = icon("收为小条", '<path d="M6 12h12"/>');
    fold.id = "zyFoldButton";
    const winSep = document.createElement("span");
    winSep.className = "zy-win-sep";
    winSep.setAttribute("aria-hidden", "true");
    const actions = root.querySelector(".brand-actions");
    actions.append(winSep, position, fold);

    const zenCorner = document.createElement("div");
    zenCorner.className = "zy-zen-corner";
    zenCorner.setAttribute("role", "group");
    zenCorner.setAttribute("aria-label", "最简模式快捷操作");
    const zenMove = document.createElement("button");
    zenMove.type = "button";
    zenMove.id = "zyZenMoveBtn";
    zenMove.className = "zy-window-icon zy-grip zy-zen-btn";
    zenMove.title = "移动阅读台（可拖拽切换视频下方 / 自由模式）";
    zenMove.setAttribute("aria-label", zenMove.title);
    zenMove.innerHTML =
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>';
    const zenFold = document.createElement("button");
    zenFold.type = "button";
    zenFold.id = "zyZenFoldBtn";
    zenFold.className = "zy-window-icon zy-zen-btn";
    zenFold.title = "最小化收起";
    zenFold.setAttribute("aria-label", zenFold.title);
    zenFold.innerHTML =
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12h12"/></svg>';
    zenCorner.append(zenMove, zenFold);
    shell.querySelector(".zy-zen-corner")?.remove();
    shell.append(zenCorner);

    companion.bind({ move, position, fold, zenMove, zenFold });
    mounted = true;
    try {
      panelApi = FEATURES.sidepanel({ ...baseEnvironment, document: createScopedDocument(root, app), chrome: bridge.sidepanel });
      FEATURES.comments({ ...baseEnvironment, document: createScopedDocument(root, app), chrome: bridge.sidepanel });
      addDataBackupControls();
    } catch (error) {
      mounted = false;
      app.replaceChildren();
      const failure = document.createElement("p");
      failure.textContent = `帧页初始化失败：${error.message}`;
      app.append(failure);
      console.error("[帧页 油猴版] 初始化失败", error);
    }
  };

  let autoMinimizeOnOutsideClick = true;
  let openedAt = 0;
  let fullscreenChangedAt = 0;
  let outsideDown = false;
  let downX = 0;
  let downY = 0;

  const applyShellBehaviorSettings = (settings) => {
    autoMinimizeOnOutsideClick = settings?.autoMinimizeOnOutsideClick !== false;
    companion.setMiniStyle(settings?.miniCapsuleStyle === "full" ? "full" : "compact");
    companion.setMiniScrollBehavior(settings?.miniScrollBehavior === "page" ? "page" : "fixed");
    companion.setBelowMinimizeTarget(settings?.belowMinimizeTarget === "remember" ? "remember" : "slot");
    companion.setDragDockMagnet(settings?.dragDockMagnet !== false);
    companion.setFoldPolicies({
      card: settings?.cardFoldPolicy,
      below: settings?.belowFoldPolicy,
    });
    companion.setBelowMiniConfig({
      anchor: settings?.belowMiniAnchor,
      offset: settings?.belowMiniOffset,
    });
  };

  // 首屏同步应用已存外壳行为设置，确保展开策略与磁吸开关零闪烁生效。
  const initialSettings = GM_getValue("bili-digest:userscript:v1:settings", {}) || {};
  applyShellBehaviorSettings(initialSettings);
  storage.local.get("settings").then((res) => applyShellBehaviorSettings(res?.settings)).catch(() => {});
  storage.onChanged.addListener((changes) => {
    if (changes?.settings?.newValue) applyShellBehaviorSettings(changes.settings.newValue);
  });

  const onFullscreenChange = () => {
    fullscreenChangedAt = Date.now();
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  const isInsideOwnUi = (event) => {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    return path.some((el) => el === host || el === shell || el === mini || el === launcher || el === contentPortal);
  };

  const isFullscreenControl = (event) => {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    return path.some(
      (el) =>
        el instanceof Element &&
        el.matches?.('#fsBtn, .bpx-player-ctrl-full, .bpx-player-ctrl-web, .bpx-player-ctrl-wide, [title*="全屏"], [aria-label*="全屏"]'),
    );
  };

  document.addEventListener(
    "pointerdown",
    (event) => {
      outsideDown = !isInsideOwnUi(event);
      downX = event.clientX;
      downY = event.clientY;
    },
    true,
  );

  document.addEventListener("click", (event) => {
    if (!autoMinimizeOnOutsideClick || !opened || companion.isFolded() || companion.isDragging()) return;
    if (!outsideDown || isInsideOwnUi(event) || isFullscreenControl(event)) return;
    if (Date.now() - openedAt < 180) return;
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 8) return;
    setTimeout(() => {
      if (
        autoMinimizeOnOutsideClick &&
        opened &&
        !companion.isFolded() &&
        !companion.isDragging() &&
        !document.fullscreenElement &&
        !document.webkitFullscreenElement &&
        Date.now() - fullscreenChangedAt > 300
      ) {
        companion.setFolded(true, { animate: true, focus: false });
      }
    }, 90);
  });

  function expandPanel() {
    if (!mounted) mount();
    opened = true;
    openedAt = Date.now();
    launcher.hidden = true;
    launcher.setAttribute("aria-expanded", "true");
    host.dataset.open = "true";
    companion.show();
    panelApi?.onPanelOpened?.();
  }

  function collapsePanel({ focus = false } = {}) {
    host.dataset.open = "false";
    launcher.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    companion.setFolded(true, { animate: true, focus });
  }

  // 将 .bd-app 上的当前 ArcMD 空间外框色与真像素颗粒同步给折叠态 .zy-mini（首屏未展开即生效）
  const syncMiniChrome = () => {
    for (const k of ["--arc-frame-top", "--arc-frame-bot", "--arc-frame-bg", "--arc-chrome-ink", "--arc-glass", "--arc-hover", "--arc-grain-image", "--arc-grain-opacity", "--arc-paper-grain-opacity"]) {
      const v = app.style.getPropertyValue(k);
      if (v) mini.style.setProperty(k, v);
    }
  };
  new MutationObserver(syncMiniChrome).observe(app, { attributes: true, attributeFilter: ["style"] });
  try {
    const initialTheme = GM_getValue("bili-digest:userscript:v1:theme", "light");
    const initialSpace = GM_getValue("bili-digest:userscript:v1:inkTheme", "lapis");
    const initialPaper = GM_getValue("bili-digest:userscript:v1:paperPreset", "warm");
    const initialIntensity = GM_getValue("bili-digest:userscript:v1:arcIntensity", undefined);
    const initialNoise = GM_getValue("bili-digest:userscript:v1:arcNoise", undefined);
    const initialGrainMode = GM_getValue("bili-digest:userscript:v1:arcGrainMode", "all");
    const initialCustom = GM_getValue("bili-digest:userscript:v1:arcCustomColors", []);
    applyArcSpaceTheme(
      { documentElement: app, createElement: document.createElement.bind(document) },
      {
        spaceId: initialSpace,
        paperId: initialPaper,
        isDark: initialTheme === "dark",
        intensity: initialIntensity,
        noise: initialNoise,
        grainMode: initialGrainMode,
        customColors: initialCustom,
      },
    );
  } catch {}
  syncMiniChrome();

  // 首次进入页面按当前停靠模式的展开/最小化策略决定是否直接展开。
  if (companion.shouldStartExpanded()) {
    expandPanel();
  } else {
    host.dataset.open = "false";
    companion.showFolded();
  }

  GM_registerMenuCommand("打开 / 收起帧页", () => {
    if (!opened || companion.isFolded()) expandPanel();
    else collapsePanel({ focus: true });
  });
  GM_registerMenuCommand("帧页设置", () => {
    expandPanel();
    root.getElementById("tab-btn-settings")?.click();
  });

  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !opened || companion.isFolded()) return;
    if (root.querySelector('[role="dialog"]:not(.hidden)')) return;
    if (event.target.matches("input, textarea, select, [contenteditable=true]")) return;
    event.stopPropagation();
    companion.returnVideo();
  });
  // 阻止页面播放器快捷键处理侧栏中的输入；不干预侧栏自己的快捷键。
  root.addEventListener("keydown", (event) => {
    if (app.contains(event.target) || resize.contains(event.target)) event.stopPropagation();
  });

  nativeWindow.addEventListener("pagehide", (event) => {
    if (!event.persisted) storage.dispose();
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();

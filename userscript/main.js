import { createUserscriptStorage, createDataBackup, parseDataBackup, mergeRestoredData, applyDataSafely } from "./storage.js";
import { createUserscriptFetch } from "./network.js";
import { createChromeBridge } from "./bridge.js";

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
      if (["getElementById", "querySelector", "querySelectorAll", "addEventListener", "removeEventListener"].includes(property)) return root[property].bind(root);
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return documentProxy;
}

function start() {
  if (document.getElementById("bili-digest-userscript-host")) return;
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
  host.id = "bili-digest-userscript-host";
  host.style.cssText = "all:initial;position:fixed;top:0;right:0;width:0;height:0;margin:0;padding:0;border:0;background:transparent;z-index:2147483647;overflow:visible;";
  const root = host.attachShadow({ mode: "closed" });
  const contentPortal = document.createElement("div");
  contentPortal.className = "bd-content-portal";
  const contentDocument = new Proxy(document, {
    get(target, property) {
      if (property === "body") return contentPortal;
      if (property === "activeElement") return root.activeElement || target.activeElement;
      if (property === "getElementById") return id => root.getElementById(id) || target.getElementById(id);
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const style = document.createElement("style");
  style.textContent = ASSETS.css + "\n" + ASSETS.shellCss;
  root.append(style);
  const shell = document.createElement("aside");
  shell.className = "bd-shell";
  shell.setAttribute("aria-label", "哔哩精读侧栏");
  shell.hidden = true;
  const resize = document.createElement("div");
  resize.className = "bd-resize";
  resize.setAttribute("role", "separator");
  resize.setAttribute("aria-label", "调整侧栏宽度");
  resize.setAttribute("aria-orientation", "vertical");
  resize.setAttribute("tabindex", "0");
  const app = document.createElement("div");
  app.className = "bd-app";
  app.dataset.theme = GM_getValue("bili-digest:userscript:v1:theme", "light");
  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.className = "bd-launcher";
  launcher.textContent = "哔哩精读";
  launcher.setAttribute("aria-label", "打开哔哩精读");
  launcher.setAttribute("aria-expanded", "false");
  shell.append(resize, app);
  root.append(contentPortal, shell, launcher);
  document.body.append(host);
  let mounted = false;
  let panelApi;
  let fontsRegistered = false;
  let opened = false;
  const ui = GM_getValue("bili-digest:userscript:ui", { width: 440 });
  const clampWidth = value => Math.min(Math.max(320, Number(value) || 440), Math.min(840, nativeWindow.innerWidth));
  const setWidth = value => {
    const width = clampWidth(value);
    shell.style.width = `${width}px`;
    resize.setAttribute("aria-valuenow", String(Math.round(width)));
    resize.setAttribute("aria-valuemin", "320");
    resize.setAttribute("aria-valuemax", String(Math.min(840, nativeWindow.innerWidth)));
    return width;
  };
  setWidth(ui.width);

  // 顶层显示不会插进 B站 Vue/播放器管理的节点；全屏切换后重新置顶。
  const showInTopLayer = () => {
    if (typeof host.showPopover !== "function") return;
    try {
      host.setAttribute("popover", "manual");
      if (host.matches(":popover-open")) host.hidePopover();
      host.showPopover();
    } catch { /* 老浏览器仍使用独立 body 宿主的 fixed 布局 */ }
  };
  showInTopLayer();
  document.addEventListener("fullscreenchange", showInTopLayer);

  const registerFonts = () => {
    if (fontsRegistered || typeof FontFace !== "function" || !document.fonts) return;
    fontsRegistered = true;
    for (const face of ASSETS.fonts) {
      document.fonts.add(new FontFace(face.family, `url(${ASSETS.fontFiles[face.file]})`, {
        weight: face.weight, style: face.style, unicodeRange: face.unicodeRange, display: "swap",
      }));
    }
  };
  const bridge = createChromeBridge({
    storage,
    openPanel: () => setOpen(true),
    openTab: url => GM_openInTab(url, { active: true, insert: true }),
    getCurrentUrl: () => location.href,
    queryLocalFonts: typeof nativeWindow.queryLocalFonts === "function" ? nativeWindow.queryLocalFonts.bind(nativeWindow) : undefined,
  });
  const baseEnvironment = {
    fetch: fetchAdapter, navigator: clipboardNavigator,
    document, window: nativeWindow, pageWindow, isPanelOpen: () => opened && !document.hidden,
  };
  FEATURES.background({ ...baseEnvironment, chrome: bridge.background });
  FEATURES.content({ ...baseEnvironment, document: contentDocument, chrome: bridge.content });
  document.addEventListener("visibilitychange", () => {
    if (opened && !document.hidden) panelApi?.refreshUserscriptPanel();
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
    hint.textContent = "完整备份包含设置、笔记、历史、字幕、概览、翻译和对话；恢复会合并笔记与历史。密钥默认不导出。";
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
    const setDataOperation = active => {
      dataOperationPending = active;
      for (const button of row.querySelectorAll("button")) button.disabled = active;
    };
    const updateSettings = async settings => {
      const result = await bridge.sidepanel.runtime.sendMessage({ action: "setSettings", settings });
      if (result?.success === false) throw new Error(result.error);
    };
    exportButton.addEventListener("click", async () => {
      try {
        const values = await storage.local.get(null);
        const includeApiKeys = root.getElementById("includeApiKeyExportCheckbox").checked;
        download(JSON.stringify(createDataBackup(values, { includeApiKeys }), null, 2), `bili-digest-data-${new Date().toISOString().slice(0, 10)}.json`);
        status.textContent = "已导出完整数据备份";
      } catch (error) { status.textContent = error.message; }
    });
    importButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file || dataOperationPending) return;
      setDataOperation(true);
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error("完整备份文件超过 50 MB");
        const restored = parseDataBackup(await file.text());
        if (!nativeWindow.confirm(`恢复完整备份会合并笔记与历史，并更新同名设置和缓存。${restored.includesApiKeys ? "备份包含 API Key，会覆盖当前密钥。" : "当前密钥会保留。"}是否继续？`)) return;
        const current = await storage.local.get(null);
        const safetyBackup = createDataBackup(current, { includeApiKeys: true });
        await storage.local.set({ "__restoreBackup": safetyBackup });
        const values = mergeRestoredData(current, restored.data);
        await applyDataSafely(storage.local, { ...current, ...values }, updateSettings);
        await panelApi?.refreshUserscriptSettings();
        status.textContent = "恢复完成，已保留恢复前快照；刷新页面查看恢复结果。";
      } catch (error) { status.textContent = `恢复失败：${error.message}`; }
      finally { fileInput.value = ""; setDataOperation(false); }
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
      } catch (error) { status.textContent = error.message; }
      finally { setDataOperation(false); }
    });
  };
  const mount = () => {
    if (mounted) return;
    registerFonts();
    app.innerHTML = ASSETS.html;
    root.querySelector(".version-tag").textContent = `TM ${ASSETS.version}`;
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.id = "closeUserscriptPanelBtn";
    closeButton.className = "theme-toggle";
    closeButton.title = "收起侧栏";
    closeButton.setAttribute("aria-label", "收起侧栏");
    closeButton.textContent = "×";
    root.querySelector(".brand-actions").append(closeButton);
    closeButton.addEventListener("click", () => setOpen(false));
    mounted = true;
    try {
      panelApi = FEATURES.sidepanel({ ...baseEnvironment, document: createScopedDocument(root, app), chrome: bridge.sidepanel });
      addDataBackupControls();
    } catch (error) {
      mounted = false;
      app.replaceChildren();
      const failure = document.createElement("p");
      failure.textContent = `哔哩精读初始化失败：${error.message}`;
      app.append(failure);
      console.error("[Bili Digest 油猴版] 初始化失败", error);
    }
  };
  function setOpen(value) {
    opened = Boolean(value);
    const alreadyMounted = mounted;
    if (opened) mount();
    shell.hidden = !opened;
    launcher.hidden = opened;
    launcher.setAttribute("aria-expanded", String(opened));
    host.dataset.open = String(opened);
    if (opened && alreadyMounted) panelApi?.refreshUserscriptPanel();
    if (!opened) launcher.focus();
  }
  launcher.addEventListener("click", () => setOpen(true));
  GM_registerMenuCommand("打开 / 收起哔哩精读", () => setOpen(!opened));
  GM_registerMenuCommand("哔哩精读设置", () => {
    setOpen(true);
    root.getElementById("tab-btn-settings")?.click();
  });
  resize.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    resize.setPointerCapture(event.pointerId);
    const move = pointer => setWidth(nativeWindow.innerWidth - pointer.clientX);
    const end = () => {
      resize.removeEventListener("pointermove", move);
      resize.removeEventListener("pointerup", end);
      resize.removeEventListener("pointercancel", end);
      GM_setValue("bili-digest:userscript:ui", { width: parseFloat(shell.style.width) });
    };
    resize.addEventListener("pointermove", move);
    resize.addEventListener("pointerup", end);
    resize.addEventListener("pointercancel", end);
  });
  resize.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const width = setWidth(parseFloat(shell.style.width) + (event.key === "ArrowLeft" ? 20 : -20));
    GM_setValue("bili-digest:userscript:ui", { width });
  });
  nativeWindow.addEventListener("resize", () => setWidth(parseFloat(shell.style.width)));
  root.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || !opened) return;
    if (root.querySelector('[role="dialog"]:not(.hidden)')) return;
    if (event.target.matches("input, textarea, select, [contenteditable=true]")) return;
    event.stopPropagation();
    setOpen(false);
  });
  // 阻止页面播放器快捷键处理侧栏中的输入；不干预侧栏自己的快捷键。
  root.addEventListener("keydown", event => {
    if (app.contains(event.target) || resize.contains(event.target)) event.stopPropagation();
  });
  nativeWindow.addEventListener("pagehide", event => { if (!event.persisted) storage.dispose(); });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export const USERSCRIPT_VERSION = "0.9.13";
const REPO_URL = "https://github.com/zjc1772665101-source/Zhenyue";
const UPDATE_META_URL = `${REPO_URL}/releases/latest/download/zhenye.meta.js`;
const UPDATE_DOWNLOAD_URL = `${REPO_URL}/releases/latest/download/zhenye.user.js`;
const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw new Error(`油猴适配锚点已改变：${from.slice(0, 80)}`);
  return source.replace(from, to);
}

async function bundle(root, entry, transform = source => source) {
  const contents = transform((await readFile(path.join(root, entry), "utf8")).replaceAll("\r\n", "\n"));
  const result = await build({
    absWorkingDir: root,
    stdin: { contents, sourcefile: entry, resolveDir: path.dirname(path.join(root, entry)), loader: "js" },
    bundle: true, write: false, platform: "browser", format: "iife", globalName: "__bundle",
    target: ["chrome120", "firefox128"], charset: "utf8", legalComments: "inline",
    logLevel: "warning",
  });
  return result.outputFiles[0].text;
}

async function embedFonts(root) {
  const full = process.env.ZHENYE_FULL_FONTS === "1";
  const fontCssFiles = full
    ? ["fonts/stack-sans/stack-sans.css", "fonts/misans/MiSans-Regular.min.css",
      "fonts/misans/MiSans-Medium.min.css", "fonts/misans/MiSans-Bold.min.css"]
    : ["fonts/stack-sans/stack-sans.css"];
  const fonts = [];
  const fontFiles = {};
  for (const cssPath of fontCssFiles) {
    const css = await readFile(path.join(root, cssPath), "utf8");
    for (const match of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
      const rule = match[1];
      const value = name => rule.match(new RegExp(`${name}\\s*:\\s*([^;]+)`))?.[1].trim();
      const relative = rule.match(/url\(['"]?([^'"\)]+)['"]?\)/)?.[1];
      if (!relative) throw new Error(`字体缺少来源：${cssPath}`);
      const file = path.posix.join(path.posix.dirname(cssPath), relative);
      if (!Object.hasOwn(fontFiles, file)) fontFiles[file] = "data:font/woff2;base64," + (await readFile(path.join(root, file))).toString("base64");
      fonts.push({ family: value("font-family").replace(/^['"]|['"]$/g, ""),
        weight: value("font-weight") || "normal", style: value("font-style") || "normal",
        unicodeRange: value("unicode-range") || "U+0-10FFFF", file });
    }
  }
  return { fontPack: full ? "full" : "lite", fonts, fontFiles };
}

export async function buildUserscript({ root = defaultRoot, outfile = path.join(root, "dist", "zhenye.user.js") } = {}) {
  const resources = {};
  for (const name of ["analysis", "chat", "explain", "polish", "translation"]) {
    resources[`prompts/${name}.md`] = await readFile(path.join(root, "prompts", `${name}.md`), "utf8");
  }
  const htmlSource = await readFile(path.join(root, "sidepanel.html"), "utf8");
  const html = htmlSource.match(/<body>([\s\S]*?)<\/body>/i)?.[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").trim();
  if (!html) throw new Error("侧栏 HTML 未包含 body");
  const rawCss =
    (await readFile(path.join(root, "sidepanel.css"), "utf8")) +
    "\n" +
    (await readFile(path.join(root, "comments.css"), "utf8").catch(() => ""));
  const css = rawCss
    .replace(/:root\b/g, ".bd-app")
    .replace(/(?<![-\w])(?:html|body)(?=[\s,{\[:])/g, ".bd-app")
    .replace(/@media\s*\(((?:max|min)-width:\s*\d+px)\)/g, "@container bd-sidebar ($1)");
  const assets = { version: USERSCRIPT_VERSION, resources, html, css,
    shellCss: await readFile(path.join(root, "userscript/shell.css"), "utf8"), ...await embedFonts(root) };
  const license = await readFile(path.join(root, "LICENSE"), "utf8");
  const fontLicense = await readFile(path.join(root, "fonts/misans/LICENSE.txt"), "utf8");
  const background = await bundle(root, "background.js", source => replaceOnce(source,
    "async function withLock(key, fn) {",
    "async function withLock(key, fn) {\n  if (navigator.locks?.request) return navigator.locks.request(`bili-digest-userscript:${key}`, fn);"));
  // content 的替换只作用于油猴产物，不改扩展源文件。
  const contentAdapted = await bundle(root, "content.js", source => {
    source = replaceOnce(source, `function getFullscreenTarget() {
  const fullscreen =
    document.fullscreenElement || document.webkitFullscreenElement;
  if (!fullscreen) return null;
  return fullscreen.nodeName === "VIDEO"
    ? fullscreen.parentElement
    : fullscreen;
}`, "function getFullscreenTarget() { return null; } // 油猴按钮由独立的顶层宿主显示，不插入播放器 DOM");
    source = replaceOnce(source, `function updateButton() {
  if (!getBvid() || getFullscreenTarget()) {
    if (buttonHost) buttonHost.style.display = "none";
    syncDockedPositions();
    return;
  }

  const host = ensureButtonHost();
  host.style.display = "block";
  syncDockedPositions();
}`, "function updateButton() { if (buttonHost) buttonHost.style.display = 'none'; syncDockedPositions(); } // 油猴版已由常驻最小化胶囊替代旧方块入口按钮");
    source = replaceOnce(source, `function updateNoteButton() {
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
}`, "function updateNoteButton() { removeNoteButtonHost(); } // 油猴版已移除页面悬浮标记按钮，集成至面板内");
    source = replaceOnce(source, `function positionNoteButton() {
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
}`, "function positionNoteButton() { updateButton(); removeNoteButtonHost(); } // 油猴版已移除页面悬浮标记按钮");
    return source.replaceAll("window.__INITIAL_STATE__", "pageWindow.__INITIAL_STATE__")
      .replaceAll("window.__playinfo__", "pageWindow.__playinfo__")
      .replaceAll("bili-digest-", "bili-digest-tm-")
      .replace("const active = document.activeElement;", "const active = document.activeElement?.shadowRoot?.activeElement || document.activeElement;");
  });
  const sidepanel = await bundle(root, "sidepanel.js", source => {
    source = replaceOnce(source, "const res = await requestLocalFontList();", "const res = await requestLocalFontList(chrome);\n    if (!res.granted) throw new Error(res.supported ? res.error : '当前浏览器不支持本机字体枚举，请使用内置字体预设。');");
    source = replaceOnce(source, "setInterval(detectVideo, 2000);", "setInterval(() => { if (isPanelOpen()) detectVideo(); }, 2000);");
    source = replaceOnce(source, "if (state.video?.bvid) {\n    syncPlaybackTime();", "if (isPanelOpen() && state.video?.bvid) {\n    syncPlaybackTime();");
    return source + `\nexport function refreshUserscriptPanel() { detectVideo(); }\nexport function onPanelOpened() { handlePanelOpened(); }\nexport async function refreshUserscriptSettings() { await loadSettings(); await loadTheme(); }\nchrome.storage.onChanged.addListener((changes, area, remote) => {\n  if (changes.theme) applyTheme(changes.theme.newValue);\n  if (changes.inkTheme || changes.paperPreset || changes.arcIntensity || changes.arcNoise || changes.arcGrainMode || changes.arcCustomColors) reloadArcSpaceAppearance();\n  if (remote && changes.settings) loadSettings();\n  if (remote && state.currentTab === 'notes' && Object.keys(changes).some(key => key.startsWith('notes:'))) refreshNotes();\n});\n`;
  });
  const comments = await bundle(root, "comments.js");
  const main = await bundle(root, "userscript/main.js");
  const wrap = code => `function(env) { const {chrome, fetch, document, window, navigator, pageWindow, isPanelOpen} = env;\n${code}\nreturn __bundle;\n}`;
  const icon48Base64 = (await readFile(path.join(root, "icons", "icon48.png"))).toString("base64");
  const iconDataUrl = `data:image/png;base64,${icon48Base64}`;
  const baseHeaderLines = [
    "// ==UserScript==",
    "// @name         帧页 · 视频阅读台",
    "// @namespace    local.zhenye.video-reader",
    `// @version      ${USERSCRIPT_VERSION}`,
    "// @description  字幕/双语翻译、AI概览、流式问答、时间戳笔记、历史、Groq字幕、排版与备份",
    "// @author       Bili Digest contributors",
    "// @license      MIT",
    `// @homepageURL  ${REPO_URL}`,
    `// @supportURL   ${REPO_URL}/issues`,
    `// @updateURL    ${UPDATE_META_URL}`,
    `// @downloadURL  ${UPDATE_DOWNLOAD_URL}`,
    "// @match        https://www.bilibili.com/*",
    "// @match        https://bilibili.com/*",
    "// @run-at       document-idle",
    "// @noframes",
    "// @grant        unsafeWindow",
    "// @grant        GM_getValue",
    "// @grant        GM_setValue",
    "// @grant        GM_deleteValue",
    "// @grant        GM_listValues",
    "// @grant        GM_addValueChangeListener",
    "// @grant        GM_removeValueChangeListener",
    "// @grant        GM_xmlhttpRequest",
    "// @grant        GM_setClipboard",
    "// @grant        GM_openInTab",
    "// @grant        GM_registerMenuCommand",
    "// @connect      bilibili.com",
    "// @connect      hdslb.com",
    "// @connect      bilivideo.com",
    "// @connect      bilivideo.cn",
    "// @connect      api.github.com",
    "// @connect      github.com",
    "// @connect      api.cline.bot",
    "// @connect      api.deepseek.com",
    "// @connect      api.openai.com",
    "// @connect      api.groq.com",
    "// @connect      api.anthropic.com",
    "// @connect      api.siliconflow.cn",
    "// @connect      localhost",
    "// @connect      127.0.0.1",
    "// @connect      *",
  ];
  const metaHeader = `${baseHeaderLines.join("\n")}\n// ==/UserScript==\n`;
  const header = `${baseHeaderLines.join("\n")}\n// @icon         ${iconDataUrl}\n// ==/UserScript==\n`;
  const result = `${header}\n/* Bili Digest (MIT). Self-contained port: no remote executable dependencies.\n${license.replaceAll('*/', '* /')}\nOriginal MiSans font license:\n${fontLicense.replaceAll('*/', '* /')}\n*/\n(function() {\n'use strict';\nconst ASSETS = ${JSON.stringify(assets)};\nconst FEATURES = { background: ${wrap(background)}, content: ${wrap(contentAdapted)}, sidepanel: ${wrap(sidepanel)}, comments: ${wrap(comments)} };\n${main}\n})();\n`;
  const metaOutfile = /\.user\.js$/i.test(outfile) ? outfile.replace(/\.user\.js$/i, ".meta.js") : `${outfile}.meta.js`;
  await mkdir(path.dirname(outfile), { recursive: true });
  await writeFile(outfile, result, "utf8");
  await writeFile(metaOutfile, metaHeader, "utf8");
  return {
    outfile,
    metaOutfile,
    bytes: Buffer.byteLength(result),
    metaBytes: Buffer.byteLength(metaHeader),
    embeddedFonts: Object.keys(assets.fontFiles).length,
    version: USERSCRIPT_VERSION,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  console.log(JSON.stringify(await buildUserscript({ outfile: output }), null, 2));
}

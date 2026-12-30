import { RESOURCE_PREFIX } from "./network.js";

function createEvent() {
  const listeners = new Set();
  return {
    listeners,
    addListener(listener) { listeners.add(listener); },
    removeListener(listener) { listeners.delete(listener); },
  };
}

/** 三个扩展上下文在脚本闭包内通信；不向网页暴露可调用的 AI/存储桥。 */
export function createChromeBridge({ storage, openPanel, openTab, getCurrentUrl, queryLocalFonts, version = "" }) {
  const endpoints = Object.fromEntries(["background", "content", "sidepanel"].map(role => [role, createEvent()]));
  const currentTab = () => ({ id: 1, windowId: 1, active: true, url: getCurrentUrl() });
  const deliver = (target, message, senderRole) => new Promise((resolve, reject) => {
    let responded = false;
    let asynchronous = false;
    const sendResponse = response => { if (!responded) { responded = true; resolve(response); } };
    try {
      for (const listener of endpoints[target].listeners) {
        const result = listener(message, { tab: currentTab(), role: senderRole }, sendResponse);
        if (result === true) asynchronous = true;
        else if (result?.then) {
          asynchronous = true;
          result.then(sendResponse, reject);
        }
      }
      if (!responded && !asynchronous) resolve(undefined);
    } catch (error) { reject(error); }
  });
  return Object.fromEntries(Object.keys(endpoints).map(role => [role, {
    storage,
    runtime: {
      onMessage: endpoints[role],
      getURL(path) { return RESOURCE_PREFIX + path; },
      getManifest() { return { version }; },
      sendMessage(message) {
        return deliver(role === "background" ? "sidepanel" : "background", message, role);
      },
    },
    tabs: {
      async get(id) { if (id !== 1) throw new Error("油猴版仅绑定当前标签页"); return currentTab(); },
      async query() { return /^https:\/\/(?:www\.)?bilibili\.com\/video\//i.test(getCurrentUrl()) ? [currentTab()] : []; },
      async sendMessage(id, message) { if (id !== 1) throw new Error("不是当前视频标签页"); return deliver("content", message, role); },
      async create({ url }) {
        const parsed = new URL(url);
        if (parsed.protocol !== "https:" || !(parsed.hostname === "bilibili.com" || parsed.hostname.endsWith(".bilibili.com"))) {
          throw new Error("只允许打开 B站页面");
        }
        openTab(url);
        return { url }; // 新页由其自己的脚本绑定，当前页不能冒充已连接另一标签页。
      },
    },
    sidePanel: {
      async open() { openPanel(); },
      async setPanelBehavior() {},
    },
    ...(queryLocalFonts ? { queryLocalFonts } : {}),
  }]));
}

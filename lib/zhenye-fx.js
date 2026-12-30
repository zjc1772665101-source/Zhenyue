/* 帧页微交互与光学质感引擎 v0.6.0：随动聚光、磁吸微移、水波纹、顶栏滚动联动、滚动位置恢复与早奖励晚惩罚校验。 */
const SPOT_SELECTOR =
  ".zy-prefs button, .zy-appearance-card, .prompt-chip, .chapter-card, .note-card, .segment, .cmd-item, .history-item, .comment-card";
const RIPPLE_SELECTOR = ".primary-btn, .zy-prefs button, .prompt-chip, .zy-ink-swatch";

export function setupInteractiveFx(doc, win) {
  const reducedMq = win?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const coarseMq = win?.matchMedia?.("(pointer: coarse)");
  const isReduced = () => Boolean(reducedMq?.matches);
  const isCoarse = () => Boolean(coarseMq?.matches);

  /* -------- 1. 随鼠标聚光灯 (Cursor-following Spotlight) & 磁吸按钮 (Magnetic Button) -------- */
  let pendingPoint = null;
  let rafId = 0;
  let activeSpotEl = null;
  let activeMagEl = null;

  const clearSpot = () => {
    if (activeSpotEl) {
      delete activeSpotEl.dataset.spot;
      activeSpotEl = null;
    }
  };

  const clearMag = () => {
    if (activeMagEl) {
      activeMagEl.style.removeProperty("--mag-x");
      activeMagEl.style.removeProperty("--mag-y");
      activeMagEl = null;
    }
  };

  const flushPointer = () => {
    rafId = 0;
    const pt = pendingPoint;
    pendingPoint = null;
    if (!pt || isReduced() || isCoarse()) {
      clearSpot();
      clearMag();
      return;
    }
    const { target, clientX, clientY } = pt;

    const spotEl = target?.closest?.(SPOT_SELECTOR) || null;
    if (spotEl !== activeSpotEl) clearSpot();
    if (spotEl) {
      const r = spotEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        spotEl.style.setProperty("--mx", `${(clientX - r.left).toFixed(1)}px`);
        spotEl.style.setProperty("--my", `${(clientY - r.top).toFixed(1)}px`);
        spotEl.dataset.spot = "1";
        activeSpotEl = spotEl;
      }
    }

    const magEl = target?.closest?.("[data-magnetic]") || null;
    if (magEl !== activeMagEl) clearMag();
    if (magEl && !magEl.disabled) {
      const r = magEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const nx = ((clientX - (r.left + r.width / 2)) / (r.width / 2));
        const ny = ((clientY - (r.top + r.height / 2)) / (r.height / 2));
        const clampedX = Math.max(-1, Math.min(1, nx)) * 2.5;
        const clampedY = Math.max(-1, Math.min(1, ny)) * 2.5;
        magEl.style.setProperty("--mag-x", `${clampedX.toFixed(2)}px`);
        magEl.style.setProperty("--mag-y", `${clampedY.toFixed(2)}px`);
        activeMagEl = magEl;
      }
    }
  };

  doc.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      if (isReduced() || isCoarse()) return;
      pendingPoint = { target: e.target, clientX: e.clientX, clientY: e.clientY };
      if (!rafId && typeof win.requestAnimationFrame === "function") {
        rafId = win.requestAnimationFrame(flushPointer);
      }
    },
    { passive: true },
  );

  doc.addEventListener("pointerleave", () => {
    clearSpot();
    clearMag();
  });
  doc.addEventListener("pointercancel", () => {
    clearSpot();
    clearMag();
  });
  win?.addEventListener?.("blur", () => {
    clearSpot();
    clearMag();
  });

  /* -------- 2. 轻柔点击波纹 (Ripple Effect) -------- */
  doc.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isReduced()) return;
    const target = e.target?.closest?.(RIPPLE_SELECTOR);
    if (!target || target.disabled) return;
    const r = target.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const size = Math.max(r.width, r.height) * 1.45;
    const ripple = doc.createElement("span");
    ripple.className = "zy-ripple";
    ripple.setAttribute("aria-hidden", "true");
    ripple.style.width = `${size.toFixed(0)}px`;
    ripple.style.height = `${size.toFixed(0)}px`;
    ripple.style.left = `${(e.clientX - r.left - size / 2).toFixed(1)}px`;
    ripple.style.top = `${(e.clientY - r.top - size / 2).toFixed(1)}px`;
    target.append(ripple);
    const cleanup = () => ripple.remove();
    ripple.addEventListener("animationend", cleanup, { once: true });
    win.setTimeout(cleanup, 520);
  });

  /* -------- 3. 滚动位置记忆 (Scroll Position Restoration) -------- */
  const scrollPositions = new Map();
  const getScrollerForTab = (tab) => {
    if (tab === "transcript") return doc.getElementById("segments");
    if (tab === "chat") return doc.getElementById("chatMessages");
    if (tab === "comments") return doc.getElementById("commentsList");
    return doc.getElementById(`tab-${tab}`);
  };
  const scrollMemory = {
    save(tab) {
      if (!tab) return;
      const el = getScrollerForTab(tab);
      if (el) scrollPositions.set(tab, el.scrollTop);
    },
    restore(tab) {
      if (!tab || !scrollPositions.has(tab)) return false;
      const el = getScrollerForTab(tab);
      if (!el) return false;
      el.scrollTop = scrollPositions.get(tab) || 0;
      return true;
    },
    clear(tab) {
      if (tab) scrollPositions.delete(tab);
      else scrollPositions.clear();
    },
  };

  /* -------- 4. Scroll-driven 顶栏磨砂联动 -------- */
  const bindScrollHeader = (onProgress) => {
    const header = doc.querySelector(".header");
    const syncHeaderState = (target) => {
      if (header) {
        const activePanel = doc.querySelector(".panel.active");
        const scroller = target?.classList?.contains("segments") ||
          target?.id === "chatMessages" ||
          target?.id === "commentsList" ||
          target?.classList?.contains("panel")
          ? target
          : activePanel && getScrollerForTab(activePanel.id.replace("tab-", ""));
        header.classList.toggle("is-scrolled", Boolean(scroller && scroller.scrollTop > 8));
      }
      onProgress?.();
    };

    const attach = (el) => {
      if (!el || el.dataset.zyScrollBound) return;
      el.dataset.zyScrollBound = "1";
      el.addEventListener("scroll", () => syncHeaderState(el), { passive: true });
    };

    ["segments", "chatMessages", "commentsList"].forEach((id) => attach(doc.getElementById(id)));
    doc.querySelectorAll(".panel").forEach(attach);
    return { sync: () => syncHeaderState(null) };
  };

  /* -------- 5. 平滑数字滚动 (Count-up Helper) -------- */
  const animateCount = (el, from, to, suffix = "") => {
    if (!el) return;
    const startVal = Number(from);
    const endVal = Number(to);
    if (!Number.isFinite(endVal)) return;
    if (isReduced() || !Number.isFinite(startVal) || startVal === endVal || typeof win.requestAnimationFrame !== "function") {
      el.textContent = `${Math.round(endVal)}${suffix}`;
      return;
    }
    const startTime = win.performance?.now?.() ?? Date.now();
    const duration = 240;
    const step = (now) => {
      const t = Math.min(1, ((now ?? Date.now()) - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = `${Math.round(startVal + (endVal - startVal) * eased)}${suffix}`;
      if (t < 1) win.requestAnimationFrame(step);
    };
    win.requestAnimationFrame(step);
  };

  /* -------- 6. 早奖励晚惩罚校验 (Reward Early, Punish Late) -------- */
  const attachForgivingValidation = () => {
    const rules = [
      {
        id: "baseUrlInput",
        test: (v) => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(v),
        msg: "接口地址应以 http:// 或 https:// 开头，且不含空格",
      },
      {
        id: "webSearchBaseUrlInput",
        test: (v) => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(v),
        msg: "自定义地址应以 http:// 或 https:// 开头，留空将使用官方地址",
      },
      {
        id: "apiKeyInput",
        test: (v) => {
          const items = v.split(/[,，;；]+/).map((s) => s.trim()).filter(Boolean);
          return items.length > 0 && items.every((k) => !/\s/.test(k) && k.length >= 4);
        },
        msg: "API Key 不应包含空格或过短（多把 Key 请用逗号分隔或填到下方）",
      },
      {
        id: "asrGroqApiKeyInput",
        test: (v) => {
          const items = v.split(/[,，;；]+/).map((s) => s.trim()).filter(Boolean);
          return items.length > 0 && items.every((k) => !/\s/.test(k) && k.length >= 4);
        },
        msg: "Groq API Key 不应包含空格或过短（多把 Key 请用逗号分隔或填到下方）",
      },
      {
        id: "webSearchApiKeyInput",
        test: (v) => !/\s/.test(v) && v.length >= 4,
        msg: "搜索 API Key 不应包含空格或过短",
      },
    ];

    const getHintEl = (input) => {
      const id = `${input.id}ValidationHint`;
      let hint = doc.getElementById(id);
      if (!hint) {
        hint = doc.createElement("span");
        hint.id = id;
        hint.className = "zy-field-hint";
        hint.setAttribute("role", "status");
        hint.hidden = true;
        const anchor = input.closest(".key-row") || input;
        anchor.after(hint);
      }
      return hint;
    };

    const setState = (input, state, message = "") => {
      const hint = getHintEl(input);
      if (!state) {
        delete input.dataset.valid;
        hint.hidden = true;
        hint.textContent = "";
      } else if (state === "ok") {
        input.dataset.valid = "ok";
        hint.hidden = true;
        hint.textContent = "";
      } else {
        input.dataset.valid = "invalid";
        hint.hidden = false;
        hint.textContent = message;
      }
    };

    for (const rule of rules) {
      const input = doc.getElementById(rule.id);
      if (!input || input.dataset.zyValidBound) continue;
      input.dataset.zyValidBound = "1";
      input.addEventListener("input", () => {
        const val = input.value.trim();
        if (!val) {
          setState(input, "");
          return;
        }
        // 早奖励：曾经报错或已匹配规范时，立即变绿清除警告；输入中不主动报红。
        if (rule.test(val)) {
          if (input.dataset.valid === "invalid") setState(input, "ok");
        }
      });
      input.addEventListener("blur", () => {
        const val = input.value.trim();
        if (!val) {
          setState(input, "");
          return;
        }
        if (rule.test(val)) setState(input, "ok");
        else setState(input, "invalid", rule.msg);
      });
    }
  };

  return {
    scrollMemory,
    bindScrollHeader,
    animateCount,
    attachForgivingValidation,
  };
}

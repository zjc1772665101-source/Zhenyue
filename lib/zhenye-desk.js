/* 帧页工作台内核 v0.4.0：自适应导航、弹簧指示条、设置目录摘要、命令面板与脏状态管理。 */
export function setupDesk(doc) {
  const $ = (id) => doc.getElementById(id);
  const nav = doc.querySelector(".tabs");
  const primary = $("zyPrimary");
  const extra = $("zyExtra");
  const more = $("zyMore");
  const indicator = $("zyTabIndicator");
  const prefs = $("zyPrefs");
  const versionRow = $("zyVersionRow");
  const appearanceCard = $("zyAppearanceCard");
  const quickBehaviorRow = $("zyQuickBehaviorRow");
  const prefsBack = $("zyPrefsBack");
  const heading = $("zyPrefsTitle");
  const prompt = $("zyPrefsHint");

  const groups = {
    services: [
      "模型与服务",
      "只有手动生成内容时才会调用对应服务。",
      ["accordionAi", "accordionGroq", "accordionWebSearch"],
    ],
    reading: [
      "阅读偏好",
      "调整字体、字幕语言和工作台入口。",
      ["accordionTypography", "accordionTranslation", "accordionNavigation"],
    ],
    library: [
      "数据与迁移",
      "导入旧版备份，或保存当前设置和笔记。",
      ["accordionBackup"],
    ],
  };

  let activeGroup = null;
  function group(key, focus = true) {
    activeGroup = groups[key] ? key : null;
    prefs.hidden = Boolean(activeGroup);
    if (versionRow) versionRow.hidden = Boolean(activeGroup);
    if (appearanceCard) appearanceCard.hidden = Boolean(activeGroup);
    if (quickBehaviorRow) quickBehaviorRow.hidden = Boolean(activeGroup);
    prefsBack.hidden = !activeGroup;
    heading.textContent = groups[key]?.[0] || "偏好设置";
    prompt.textContent = groups[key]?.[1] || "读字幕、记笔记，无需先配模型。";
    for (const [name, [, , ids]] of Object.entries(groups)) {
      for (const id of ids) {
        const el = $(id);
        if (el) el.hidden = name !== activeGroup;
      }
    }
    if (focus) (activeGroup ? prefsBack : prefs.querySelector("button"))?.focus();
  }

  prefs.addEventListener("click", (e) => {
    const key = e.target.closest("[data-pref]")?.dataset.pref;
    if (key) group(key);
  });
  prefsBack.addEventListener("click", () => {
    const prev = activeGroup;
    group(null, false);
    prefs.querySelector('[data-pref="' + prev + '"]')?.focus();
  });
  group(null, false);

  const setPrefStatus = (groupKey, text) => {
    const el = prefs?.querySelector(`[data-pref-status="${groupKey}"]`);
    if (el) el.textContent = text;
  };

  /* -------- 导航布局与弹簧指示条 -------- */
  let current = "transcript";
  let lastOrdered = ["transcript", "overview", "chat", "notes", "comments", "settings"];
  let lastHidden = [];
  let maxPinned = 5;

  const computeMaxPinned = () => {
    const mode = doc.documentElement?.dataset?.headerLayout || "compact";
    const w = nav?.getBoundingClientRect?.().width || 0;
    if (mode === "compact" || mode === "ultra" || mode === "zen") {
      if (w > 0 && w < 440) return 3;
      return 5;
    }
    if (w > 0 && w < 410) return 3;
    return 5;
  };

  const isUltraNarrow = () => {
    const mode = doc.documentElement?.dataset?.headerLayout || "compact";
    if (mode !== "ultra" && mode !== "zen") return false;
    const width = doc.documentElement?.clientWidth || nav?.getBoundingClientRect?.().width || 0;
    return width > 0 && width < 560;
  };

  let indicatorReady = false;
  const syncIndicator = (instant = false) => {
    if (!indicator || !primary) return;
    const isVertical =
      typeof getComputedStyle === "function" &&
      getComputedStyle(primary).flexDirection === "column";
    if (isVertical) {
      indicator.style.opacity = "0";
      indicatorReady = false;
      return;
    }
    const activeBtn = primary.querySelector(".tab.active:not(.hidden)");
    if (!activeBtn || activeBtn.offsetWidth <= 0) {
      indicator.style.opacity = "0";
      indicatorReady = false;
      return;
    }
    const snap = instant || !indicatorReady;
    if (snap) indicator.style.transition = "none";
    indicator.style.opacity = "1";
    indicator.style.width = `${activeBtn.offsetWidth.toFixed(1)}px`;
    indicator.style.transform = `translateX(${activeBtn.offsetLeft.toFixed(1)}px)`;
    if (snap) {
      indicator.getBoundingClientRect?.();
      indicator.style.transition = "";
    }
    indicatorReady = true;
  };

  const setExpanded = (open, focus = false) => {
    extra.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
    if (open && focus) extra.querySelector(".tab:not(.hidden)")?.focus();
  };

  more.addEventListener("click", () => setExpanded(extra.hidden, true));
  more.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setExpanded(true, true);
    }
  });
  doc.addEventListener("click", (e) => {
    if (!nav.contains(e.target)) setExpanded(false);
  });
  nav.addEventListener("focusout", (e) => {
    if (!nav.contains(e.relatedTarget)) setExpanded(false);
  });
  nav.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !extra.hidden) {
      e.preventDefault();
      setExpanded(false);
      more.focus();
    }
  });

  const update = (instant = false) => {
    const inExtra = Array.from(extra.querySelectorAll(".tab:not(.hidden)")).find(
      (b) => b.dataset.tab === current,
    );
    const ultraNarrow = isUltraNarrow();
    if (inExtra) {
      more.textContent = inExtra.textContent;
      more.classList.remove("is-dots");
      more.setAttribute("aria-label", `更多视图（当前：${inExtra.textContent}）`);
    } else if (ultraNarrow) {
      more.textContent = "⋯";
      more.classList.add("is-dots");
      more.setAttribute("aria-label", "更多视图与工具");
    } else {
      more.textContent = "更多";
      more.classList.remove("is-dots");
      more.setAttribute("aria-label", "更多视图");
    }
    more.classList.toggle("zy-selected", Boolean(inExtra));
    for (const b of extra.querySelectorAll(".tab:not(.hidden)")) b.tabIndex = 0;
    if (inExtra) primary.querySelector(".tab:not(.hidden)")?.setAttribute("tabindex", "0");
    if (instant) syncIndicator(true);
    else if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => syncIndicator(false));
    else syncIndicator(false);
  };

  const layout = (ordered, hidden, instant = false) => {
    lastOrdered = Array.isArray(ordered) ? [...ordered] : lastOrdered;
    lastHidden = Array.isArray(hidden) ? [...hidden] : lastHidden;
    maxPinned = computeMaxPinned();
    const visibleIds = lastOrdered.filter((id) => !lastHidden.includes(id) && $("tab-btn-" + id));
    const effectiveMax = visibleIds.length <= maxPinned + 1 ? visibleIds.length : maxPinned;
    let n = 0;
    for (const id of lastOrdered) {
      const b = $("tab-btn-" + id);
      if (!b) continue;
      const available = !lastHidden.includes(id);
      const pinned = available && n++ < effectiveMax;
      (pinned ? primary : extra).append(b);
    }
    const hasVisibleExtra = Array.from(extra.querySelectorAll(".tab")).some(
      (b) => !lastHidden.includes(b.dataset.tab),
    );
    more.hidden = !hasVisibleExtra && !isUltraNarrow();
    update(instant);
  };

  const relayout = (instant = true) => layout(lastOrdered, lastHidden, instant);

  if (typeof ResizeObserver === "function" && nav) {
    new ResizeObserver(() => {
      const nextMax = computeMaxPinned();
      if (nextMax !== maxPinned) layout(lastOrdered, lastHidden, true);
      else syncIndicator(true);
    }).observe(nav);
  }

  const select = (id) => {
    current = id;
    const focusWasInExtra = extra.contains(doc.activeElement);
    setExpanded(false);
    update();
    if (focusWasInExtra) more.focus();
  };

  /* -------- 字幕「操作」菜单 -------- */
  const actions = $("zyTools");
  if (actions) {
    doc.addEventListener("click", (e) => {
      if (actions.open && !actions.contains(e.target)) actions.open = false;
      if (actions.contains(e.target) && e.target.closest("button")) {
        actions.open = false;
        actions.querySelector("summary")?.focus();
      }
    });
    actions.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && actions.open) {
        e.preventDefault();
        actions.open = false;
        actions.querySelector("summary")?.focus();
      }
    });
  }

  /* -------- 设置保存脏状态 -------- */
  const panel = $("tab-settings");
  const save = $("saveSettingsBtn");
  const stateLabel = $("zySaveHint");
  let revision = 0;
  const touched = () => {
    revision++;
    panel.dataset.dirty = "1";
    stateLabel.textContent = "有未保存的更改";
  };
  panel.addEventListener("input", (e) => {
    if (
      !e.target.closest("#accordionNavigation") &&
      e.target.type !== "file" &&
      e.target.type !== "search" &&
      e.target.id !== "includeApiKeyExportCheckbox"
    ) {
      touched();
    }
  });
  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-provider]")) touched();
  });
  function saving() {
    save.disabled = true;
    stateLabel.textContent = "正在保存…";
    return revision;
  }
  function saved(at) {
    save.disabled = false;
    if (revision === at) {
      delete panel.dataset.dirty;
      stateLabel.textContent = "已保存";
    } else {
      stateLabel.textContent = "有未保存的更改";
    }
  }
  function failed() {
    save.disabled = false;
    stateLabel.textContent = "保存失败，请重试";
  }

  /* -------- 全局命令面板控制器 (Ctrl+K / ⌘K) -------- */
  const paletteEl = $("commandPalette");
  const paletteInput = $("commandPaletteInput");
  const paletteList = $("commandPaletteList");
  let getCommands = () => [];
  let filteredCommands = [];
  let selectedIdx = 0;
  let lastFocusBeforePalette = null;

  const isPaletteOpen = () => Boolean(paletteEl && !paletteEl.classList.contains("hidden"));

  const renderPalette = () => {
    if (!paletteList) return;
    const q = (paletteInput?.value || "").trim().toLowerCase();
    const all = getCommands();
    filteredCommands = q
      ? all.filter((cmd) =>
          [cmd.label, cmd.group, cmd.hint, cmd.keywords].some((field) =>
            String(field || "").toLowerCase().includes(q),
          ),
        )
      : all;
    if (selectedIdx >= filteredCommands.length) selectedIdx = 0;
    if (selectedIdx < 0) selectedIdx = Math.max(0, filteredCommands.length - 1);

    paletteList.replaceChildren();
    if (!filteredCommands.length) {
      const empty = doc.createElement("div");
      empty.className = "cmd-item-empty";
      empty.textContent = "没有找到匹配命令，试试“双语”“笔记”或“主题”";
      paletteList.append(empty);
      return;
    }

    let lastGroup = "";
    filteredCommands.forEach((cmd, idx) => {
      if (cmd.group && cmd.group !== lastGroup) {
        lastGroup = cmd.group;
        const gLabel = doc.createElement("div");
        gLabel.className = "cmd-group-label";
        gLabel.textContent = lastGroup;
        paletteList.append(gLabel);
      }
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === selectedIdx));
      btn.dataset.cmdIndex = String(idx);

      const main = doc.createElement("span");
      main.className = "cmd-item-main";
      main.textContent = cmd.label;
      btn.append(main);

      if (cmd.hint) {
        const sub = doc.createElement("span");
        sub.className = "cmd-item-sub";
        sub.textContent = cmd.hint;
        btn.append(sub);
      }
      paletteList.append(btn);
    });

    const active = paletteList.querySelector('[aria-selected="true"]');
    active?.scrollIntoView?.({ block: "nearest" });
  };

  const closePalette = ({ restoreFocus = true } = {}) => {
    if (!paletteEl || paletteEl.classList.contains("hidden")) return;
    paletteEl.classList.add("hidden");
    if (restoreFocus && lastFocusBeforePalette?.focus) {
      try {
        lastFocusBeforePalette.focus({ preventScroll: true });
      } catch {}
    }
    lastFocusBeforePalette = null;
  };

  const runCommand = (idx) => {
    const cmd = filteredCommands[idx];
    if (!cmd) return;
    closePalette({ restoreFocus: false });
    cmd.run?.();
  };

  const openPalette = () => {
    if (!paletteEl || !paletteInput) return;
    if (isPaletteOpen()) {
      closePalette();
      return;
    }
    lastFocusBeforePalette = doc.activeElement;
    paletteEl.classList.remove("hidden");
    paletteInput.value = "";
    selectedIdx = 0;
    renderPalette();
    paletteInput.focus();
  };

  if (paletteEl && paletteInput && paletteList) {
    paletteInput.addEventListener("input", () => {
      selectedIdx = 0;
      renderPalette();
    });
    paletteInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredCommands.length) {
          selectedIdx = (selectedIdx + 1) % filteredCommands.length;
          renderPalette();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredCommands.length) {
          selectedIdx = (selectedIdx - 1 + filteredCommands.length) % filteredCommands.length;
          renderPalette();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        runCommand(selectedIdx);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePalette();
      }
    });
    paletteEl.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        paletteInput.focus();
      }
    });
    paletteList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmd-index]");
      if (btn) runCommand(Number(btn.dataset.cmdIndex));
    });
    paletteList.addEventListener("mousemove", (e) => {
      const btn = e.target.closest("[data-cmd-index]");
      if (!btn) return;
      const idx = Number(btn.dataset.cmdIndex);
      if (idx !== selectedIdx) {
        selectedIdx = idx;
        paletteList.querySelectorAll(".cmd-item").forEach((el) => {
          el.setAttribute("aria-selected", String(Number(el.dataset.cmdIndex) === selectedIdx));
        });
      }
    });
    paletteEl.querySelector("[data-close-overlay='palette']")?.addEventListener("click", () => {
      closePalette();
    });
  }

  return {
    layout,
    relayout,
    select,
    saving,
    saved,
    failed,
    setPrefStatus,
    openPrefGroup: (key) => group(key, true),
    palette: {
      open: openPalette,
      close: closePalette,
      isOpen: isPaletteOpen,
      setProvider(fn) {
        getCommands = typeof fn === "function" ? fn : () => [];
      },
    },
  };
}

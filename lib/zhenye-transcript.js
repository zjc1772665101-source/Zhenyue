// 单事件委托字幕渲染：悬停无抖动微操作 + 菜单展开完整 4 项动作，兼容触屏与键盘。
const verbs = [
  ["note", "记笔记"],
  ["copy", "复制文字"],
  ["link", "复制时间链接"],
  ["explain", "AI 解释"],
];

const QUICK_ICONS = {
  note: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
  explain: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.7 4.6L18.3 9.3l-4.6 1.7L12 15.6l-1.7-4.6L5.7 9.3l4.6-1.7Z"></path></svg>',
};

const MORE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.5"></circle><circle cx="12" cy="12" r="1.5"></circle><circle cx="18.5" cy="12" r="1.5"></circle></svg>';

export function createTranscriptDesk(doc, list, { jump, act }) {
  let expanded = null;
  let lastRenderKey = "";

  function close(restore = false) {
    if (!expanded) return;
    const { toggle, bar } = expanded;
    expanded = null;
    bar.remove();
    toggle.setAttribute("aria-expanded", "false");
    if (restore && toggle.isConnected) toggle.focus({ preventScroll: true });
  }

  function toggleTools(row, button) {
    const same = expanded?.toggle === button;
    close();
    if (same) {
      button.focus({ preventScroll: true });
      return;
    }
    const bar = doc.createElement("div");
    bar.className = "zy-line-tools";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "处理这句字幕");
    for (const [action, label] of verbs) {
      const b = doc.createElement("button");
      b.type = "button";
      b.dataset.lineAction = action;
      b.textContent = label;
      bar.append(b);
    }
    button.setAttribute("aria-expanded", "true");
    expanded = { toggle: button, bar };
    row.append(bar);
    bar.firstElementChild.focus({ preventScroll: true });
  }

  list.addEventListener("click", (e) => {
    const row = e.target.closest(".segment[data-index]");
    if (!row) return;
    const i = Number(row.dataset.index);
    const a = e.target.closest("[data-line-action], [data-quick-action]");
    if (a) {
      const verb = a.dataset.lineAction || a.dataset.quickAction;
      close(Boolean(expanded));
      act(verb, i);
      return;
    }
    const toggle = e.target.closest(".zy-line-menu");
    if (toggle) {
      toggleTools(row, toggle);
      return;
    }
    if (e.target.closest(".zy-line-seek")) {
      close();
      jump(i);
    }
  });

  list.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && expanded) {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  });

  doc.addEventListener("click", (e) => {
    if (expanded && !expanded.toggle.closest(".segment")?.contains(e.target)) close();
  });

  return {
    render(rows, { animateKey = "" } = {}) {
      const selected = doc.activeElement?.closest(".segment")?.dataset.index;
      const keep = list.scrollTop;
      const shouldStagger = Boolean(animateKey && animateKey !== lastRenderKey);
      if (animateKey) lastRenderKey = animateKey;
      close();
      const frag = doc.createDocumentFragment();
      rows.forEach((item, pos) => {
        const row = doc.createElement("article");
        row.className = "segment" + (item.active ? " active" : "") + (shouldStagger && pos < 18 ? " zy-stagger" : "");
        if (shouldStagger && pos < 18) row.style.setProperty("--stagger", String(pos));
        row.dataset.index = String(item.index);

        const seek = doc.createElement("button");
        seek.type = "button";
        seek.className = "zy-line-seek";
        seek.title = "从这句开始播放";
        const time = doc.createElement("span");
        time.className = "segment-time";
        time.textContent = item.time;
        const copy = doc.createElement("span");
        copy.className = "zy-line-copy";
        // 由 highlightTextHtml 转义后仅插入高亮标记
        copy.innerHTML = item.text;
        seek.append(time, copy);

        const quick = doc.createElement("div");
        quick.className = "zy-quick-actions";
        quick.setAttribute("aria-label", "快捷操作");
        for (const [action, label] of [
          ["note", "记笔记"],
          ["copy", "复制"],
          ["explain", "AI 解释"],
        ]) {
          const qb = doc.createElement("button");
          qb.type = "button";
          qb.dataset.quickAction = action;
          qb.title = label;
          qb.setAttribute("aria-label", `${item.time} ${label}`);
          qb.innerHTML = QUICK_ICONS[action];
          quick.append(qb);
        }

        const tools = doc.createElement("button");
        tools.type = "button";
        tools.className = "zy-line-menu";
        tools.innerHTML = MORE_SVG;
        tools.setAttribute("aria-expanded", "false");
        tools.setAttribute("aria-label", item.time + " 的句子操作");

        row.append(seek, quick, tools);
        frag.append(row);
      });
      list.replaceChildren(frag);
      list.scrollTop = keep;
      if (selected != null) {
        list.querySelector('.segment[data-index="' + Number(selected) + '"] .zy-line-seek')?.focus({
          preventScroll: true,
        });
      }
    },
  };
}

{
  const article = document.querySelector(".lesson");
  const header = document.getElementById("lesson-header");
  const headings = article ? [...article.querySelectorAll("h2, h3")] : [];

  if (headings.length > 0 && header) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const FAST_SCROLL = 2000;
    const LINGER = 500;
    const TOP_GAP = 24;
    const WINDOW = 2;
    const usedIds = new Set([...document.querySelectorAll("[id]")].map((element) => element.id));

    for (const [index, heading] of headings.entries()) {
      if (heading.id) {
        usedIds.add(heading.id);
        continue;
      }
      const base = heading.textContent
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || `section-${index + 1}`;
      let id = base;
      let suffix = 2;
      while (usedIds.has(id)) id = `${base}-${suffix++}`;
      heading.id = id;
      usedIds.add(id);
    }

    const panel = document.createElement("nav");
    panel.id = "lesson-toc";
    panel.setAttribute("aria-label", "Table of contents");
    panel.setAttribute("aria-hidden", "true");

    const list = document.createElement("ol");
    list.className = "toc-list";

    const entries = [];
    const buttons = headings.map((heading, index) => {
      const entry = document.createElement("li");
      entry.className = "toc-entry";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "toc-item";
      button.dataset.depth = heading.tagName === "H3" ? "3" : "2";
      button.dataset.target = heading.id;
      button.textContent = heading.textContent.trim();
      button.title = heading.textContent.trim();
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const top = scrollY + heading.getBoundingClientRect().top - header.offsetHeight - TOP_GAP;
        scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
        setActive(index);
        panel.classList.add("is-settled");
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          hideTimer = 0;
          hide();
        }, LINGER);
      });
      entry.append(button);
      list.append(entry);
      entries.push(entry);
      return button;
    });

    panel.append(list);
    header.append(panel);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "toc-toggle";
    toggle.className = "toc-toggle";
    toggle.setAttribute("aria-label", "Table of contents");
    toggle.setAttribute("title", "Table of contents");
    toggle.setAttribute("aria-controls", "lesson-toc");
    toggle.setAttribute("aria-expanded", "false");
    toggle.innerHTML = '<i data-lucide="ellipsis-vertical"></i>';
    header.append(toggle);

    const paintIcons = () => window.lucide?.createIcons();
    if (window.lucide) paintIcons();
    else document.addEventListener("DOMContentLoaded", paintIcons, { once: true });

    const room = document.createElement("div");
    room.id = "toc-scroll-room";
    room.setAttribute("aria-hidden", "true");
    document.body.append(room);

    function ensureRoom() {
      const last = headings[headings.length - 1];
      const offset = header.offsetHeight + TOP_GAP;
      const lastTop = scrollY + last.getBoundingClientRect().top;
      const baseHeight = document.documentElement.scrollHeight - room.offsetHeight;
      const needed = Math.max(0, Math.ceil(lastTop + innerHeight - offset - baseHeight));
      room.style.height = `${needed}px`;
    }

    ensureRoom();
    addEventListener("resize", ensureRoom);
    document.fonts?.ready.then(ensureRoom);

    let active = -1;
    let visible = false;
    let mode = null;
    let frame = 0;
    let hideTimer = 0;

    function setWindow(index) {
      entries.forEach((entry, entryIndex) => {
        entry.hidden = entryIndex < index - WINDOW || entryIndex > index + WINDOW;
      });
    }

    function setActive(index) {
      if (index === active) return;
      active = index;
      setWindow(index);
      buttons.forEach((button, buttonIndex) => {
        const current = buttonIndex === index;
        button.classList.toggle("is-active", current);
        if (current) button.setAttribute("aria-current", "location");
        else button.removeAttribute("aria-current");
      });
    }

    function currentIndex() {
      const threshold = header.offsetHeight + 64;
      let current = 0;
      for (let index = 0; index < headings.length; index++) {
        if (headings[index].getBoundingClientRect().top <= threshold) current = index;
        else break;
      }
      return current;
    }

    function updateActive() {
      if (!visible) return;
      setActive(currentIndex());
    }

    function scheduleActive() {
      if (!visible || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateActive();
      });
    }

    function open(kind) {
      mode = kind;
      clearTimeout(hideTimer);
      hideTimer = 0;
      panel.classList.remove("is-settled");
      if (visible) return;
      visible = true;
      panel.classList.add("is-visible");
      panel.setAttribute("aria-hidden", "false");
      toggle.setAttribute("aria-expanded", "true");
      active = -1;
      updateActive();
    }

    function hide() {
      if (!visible) return;
      visible = false;
      mode = null;
      clearTimeout(hideTimer);
      hideTimer = 0;
      panel.classList.remove("is-visible", "is-settled");
      panel.setAttribute("aria-hidden", "true");
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (visible) hide();
      else open("manual");
    });

    document.addEventListener("click", (event) => {
      if (visible && !panel.contains(event.target) && !toggle.contains(event.target)) hide();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && visible) hide();
    });

    window.addEventListener("scroll-speed", (event) => {
      const speed = Math.abs(Number(event.detail?.speed) || 0);
      if (speed > FAST_SCROLL) {
        open("auto");
      } else if (visible) {
        panel.classList.add("is-settled");
        if (mode === "auto" && !hideTimer) {
          hideTimer = setTimeout(() => {
            hideTimer = 0;
            hide();
          }, LINGER);
        }
      }
    });

    window.addEventListener("scroll", scheduleActive, { passive: true });
    window.addEventListener("resize", scheduleActive);
  }
}

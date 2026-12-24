{
  const article = document.querySelector(".lesson");
  const headings = article ? [...article.querySelectorAll("h2, h3")] : [];

  if (headings.length > 0) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const header = document.getElementById("lesson-header");
    const FAST_SCROLL = 1000;
    const LINGER = 500;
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
      button.addEventListener("click", () => {
        const offset = header?.offsetHeight ?? 0;
        const top = scrollY + heading.getBoundingClientRect().top - offset - 24;
        scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
        setActive(index);
      });
      entry.append(button);
      list.append(entry);
      return button;
    });

    panel.append(list);
    document.body.append(panel);

    const room = document.createElement("div");
    room.id = "toc-scroll-room";
    room.setAttribute("aria-hidden", "true");
    document.body.append(room);

    function ensureRoom() {
      const last = headings[headings.length - 1];
      const offset = (header?.offsetHeight ?? 0) + 24;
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
    let frame = 0;
    let hideTimer = 0;

    function centerActive() {
      const item = buttons[active];
      if (!item || panel.clientHeight === 0) return;
      const itemCenter = item.offsetTop + item.offsetHeight / 2;
      const offset = panel.clientHeight / 2 - itemCenter;
      list.style.transform = `translateY(${Math.round(offset)}px)`;
    }

    function setActive(index) {
      if (index === active) return;
      active = index;
      buttons.forEach((button, buttonIndex) => {
        const current = buttonIndex === index;
        button.classList.toggle("is-active", current);
        if (current) button.setAttribute("aria-current", "location");
        else button.removeAttribute("aria-current");
      });
      centerActive();
    }

    function currentIndex() {
      const threshold = (header?.offsetHeight ?? 0) + 64;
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

    function show() {
      if (visible) return;
      visible = true;
      panel.classList.add("is-visible");
      panel.setAttribute("aria-hidden", "false");
      active = -1;
      updateActive();
      requestAnimationFrame(centerActive);
    }

    function hide() {
      if (!visible) return;
      visible = false;
      panel.classList.remove("is-visible");
      panel.setAttribute("aria-hidden", "true");
    }

    window.addEventListener("scroll-speed", (event) => {
      const speed = Math.abs(Number(event.detail?.speed) || 0);
      if (speed > FAST_SCROLL) {
        clearTimeout(hideTimer);
        hideTimer = 0;
        show();
      } else if (visible && !hideTimer) {
        hideTimer = setTimeout(() => {
          hideTimer = 0;
          hide();
        }, LINGER);
      }
    });

    window.addEventListener("scroll", scheduleActive, { passive: true });
    window.addEventListener("resize", scheduleActive);
  }
}

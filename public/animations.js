if (!window.Motion) {
  document.documentElement.classList.remove("motion");
} else if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const { animate, stagger } = Motion;
  const ease = [0.2, 0, 0, 1];

  const rows = document.querySelectorAll(".lessons li");
  if (rows.length) {
    animate(rows, { opacity: [0, 1], y: [14, 0] }, {
      duration: 0.2,
      delay: stagger(0.05, { startDelay: 0.05 }),
      ease,
    });
  }

  const nav = document.querySelector(".lesson-nav");
  if (nav) {
    animate(nav, { opacity: [0, 1], y: [12, 0] }, {
      duration: 0.2,
      delay: 0.15,
      ease,
    });
  }

  const article = document.querySelector(".lesson");
  if (article) {
    animate([...article.children], { opacity: [0, 1], y: [12, 0] }, {
      duration: 0.2,
      delay: stagger(0.04, { startDelay: 0.05 }),
      ease,
    });
  }

  for (const item of document.querySelectorAll(".lessons li")) {
    const number = item.querySelector(".number");
    if (!number) continue;
    item.addEventListener("pointerenter", () => {
      animate(number, { scale: 1.06 }, { duration: 0.12, ease: "easeOut" });
    });
    item.addEventListener("pointerleave", () => {
      animate(number, { scale: 1 }, { duration: 0.12, ease: "easeOut" });
    });
  }
}

{
  const rootEl = document.documentElement;
  if (rootEl.dataset.turn) {
    setTimeout(() => { delete rootEl.dataset.turn; }, 1000);
  }
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor) return;
    if (anchor.target && anchor.target !== "_self") return;
    if (anchor.hasAttribute("download")) return;
    const url = new URL(anchor.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    const backwards = anchor.classList.contains("previous") || anchor.classList.contains("back") || url.pathname === "/" || url.pathname === "/lessons";
    try {
      sessionStorage.setItem("page-turn", backwards ? "back" : "forward");
    } catch {}
  });
}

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

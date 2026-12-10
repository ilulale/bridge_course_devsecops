if (!window.Motion) {
  document.documentElement.classList.remove("motion");
} else if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const { animate, stagger } = Motion;
  const ease = [0.16, 1, 0.3, 1];

  const rows = document.querySelectorAll(".lessons li");
  if (rows.length) {
    animate(rows, { opacity: [0, 1], y: [14, 0] }, {
      duration: 0.5,
      delay: stagger(0.07, { startDelay: 0.05 }),
      ease,
    });
  }

  const article = document.querySelector(".lesson");
  if (article) {
    animate([...article.children], { opacity: [0, 1], y: [12, 0] }, {
      duration: 0.45,
      delay: stagger(0.05, { startDelay: 0.05 }),
      ease,
    });
  }

  for (const item of document.querySelectorAll(".lessons li")) {
    const number = item.querySelector(".number");
    if (!number) continue;
    item.addEventListener("pointerenter", () => {
      animate(number, { scale: 1.08 }, { duration: 0.25, ease: "easeOut" });
    });
    item.addEventListener("pointerleave", () => {
      animate(number, { scale: 1 }, { duration: 0.25, ease: "easeOut" });
    });
  }
}

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const motion = window.Motion;

function sectionBlocks() {
  const article = document.querySelector(".lesson");
  if (article) {
    const blocks = [];
    let current = null;
    for (const child of article.children) {
      if (!current || child.tagName === "H2") {
        current = [child];
        blocks.push(current);
      } else {
        current.push(child);
      }
    }
    return blocks;
  }
  const main = document.querySelector("main");
  if (!main) return [];
  const blocks = [];
  for (const child of main.children) {
    if (child.classList.contains("day-group")) {
      const label = child.querySelector(".day-label");
      if (label) blocks.push([label]);
      const list = child.querySelector(".lessons");
      if (list) for (const row of list.children) blocks.push([row]);
    } else if (child.classList.contains("lessons")) {
      for (const row of child.children) blocks.push([row]);
    } else {
      blocks.push([child]);
    }
  }
  return blocks;
}

if (!motion) {
  document.documentElement.classList.remove("motion");
} else if (!reduceMotion) {
  const { animate } = motion;
  const ease = [0.2, 0, 0, 1];

  function playIntro() {
    const blocks = sectionBlocks();
    blocks.forEach((group, index) => {
      animate(group, { opacity: [0, 1], y: [12, 0], filter: ["blur(4px)", "blur(0px)"] }, {
        duration: 0.4,
        delay: 0.1 + index * 0.1,
        ease,
      });
    });

    const nav = document.querySelector(".lesson-nav");
    if (nav) {
      animate(nav, { opacity: [0, 1], y: [12, 0], filter: ["blur(4px)", "blur(0px)"] }, {
        duration: 0.4,
        delay: 0.1 + blocks.length * 0.1,
        ease,
      });
    }
  }

  function resetElement(element) {
    element.style.opacity = "";
    element.style.transform = "";
    element.style.filter = "";
    element.style.clipPath = "";
  }

  playIntro();

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    for (const animation of document.getAnimations()) animation.cancel();
    for (const group of sectionBlocks()) {
      for (const element of group) resetElement(element);
    }
    const nav = document.querySelector(".lesson-nav");
    if (nav) resetElement(nav);
    const header = document.querySelector("body > header");
    if (header) resetElement(header);
    playIntro();
  });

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

if (motion && !reduceMotion) {
  let navigating = false;
  document.addEventListener("click", (event) => {
    if (navigating || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor) return;
    if (anchor.target && anchor.target !== "_self") return;
    if (anchor.hasAttribute("download")) return;
    const url = new URL(anchor.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;

    event.preventDefault();
    navigating = true;
    const blocks = sectionBlocks();
    const header = document.querySelector("body > header");
    const nav = document.querySelector(".lesson-nav");
    const easeIn = [0.4, 0, 1, 1];
    const duration = 0.32;
    const stagger = 0.09;

    if (header) {
      motion.animate(header, {
        opacity: [1, 0],
        y: [0, -8],
        filter: ["blur(0px)", "blur(4px)"],
        clipPath: ["inset(0% 0% 0% 0%)", "inset(42% 46% 42% 46%)"],
      }, {
        duration,
        delay: 0,
        ease: easeIn,
        fill: "forwards",
      });
    }

    blocks.forEach((group, index) => {
      motion.animate(group, { opacity: [1, 0], y: [0, -8], filter: ["blur(0px)", "blur(4px)"] }, {
        duration,
        delay: index * stagger,
        ease: easeIn,
        fill: "forwards",
      });
    });

    if (nav) {
      motion.animate(nav, { opacity: [1, 0], y: [0, -8], filter: ["blur(0px)", "blur(4px)"] }, {
        duration,
        delay: blocks.length * stagger,
        ease: easeIn,
        fill: "forwards",
      });
    }

    const total = Math.max((blocks.length + (nav ? 1 : 0) - 1) * stagger + duration, duration) * 1000;
    setTimeout(() => { location.href = url.href; }, Math.max(total, 120));
  });
}

{
  let lastY = scrollY;
  let lastTime = 0;
  let speed = 0;
  let settleTimer = 0;

  function publishSpeed() {
    window.dispatchEvent(new CustomEvent("scroll-speed", { detail: { speed } }));
  }

  addEventListener("scroll", () => {
    const now = performance.now();
    const y = scrollY;
    if (lastTime) {
      const dt = now - lastTime;
      if (dt > 0) {
        const instant = ((y - lastY) / dt) * 1000;
        speed = speed === 0 ? instant : speed * 0.65 + instant * 0.35;
        publishSpeed();
      }
    }
    lastY = y;
    lastTime = now;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      lastTime = 0;
      speed = 0;
      publishSpeed();
    }, 180);
  }, { passive: true });
}

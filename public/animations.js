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

if (motion && !reduceMotion) {
  let activeGroup = null;
  let activeAnchor = null;
  let lastPointer = null;
  let frame = 0;
  const zoomEase = [0.2, 0, 0, 1];

  function sectionFor(heading, article) {
    const children = [...article.children];
    const start = children.indexOf(heading);
    if (start === -1) return [heading];
    const level = Number(heading.tagName[1]);
    const maxLevel = Math.max(level, 2);
    const group = [heading];
    for (let i = start + 1; i < children.length; i++) {
      const child = children[i];
      const match = /^H([1-6])$/.exec(child.tagName);
      if (match && Number(match[1]) <= maxLevel) break;
      group.push(child);
    }
    return group;
  }

  function blockAt(target, article) {
    const heading = target.closest("h1, h2, h3");
    if (heading && article.contains(heading)) {
      return { anchor: heading, group: sectionFor(heading, article) };
    }
    const item = target.closest("li");
    if (item && article.contains(item)) {
      return { anchor: item, group: [item] };
    }
    const paragraph = target.closest("p");
    if (paragraph && article.contains(paragraph)) {
      return { anchor: paragraph, group: [paragraph] };
    }
    return null;
  }

  function clearActive() {
    if (!activeGroup) return;
    motion.animate(activeGroup, { scale: 1 }, { duration: 0.18, ease: zoomEase });
    activeGroup = null;
    activeAnchor = null;
  }

  function updateFromPointer() {
    if (!lastPointer) {
      clearActive();
      return;
    }
    const element = document.elementFromPoint(lastPointer.x, lastPointer.y);
    const article = element?.closest(".lesson");
    if (!article) {
      clearActive();
      return;
    }
    const block = blockAt(element, article);
    if (!block) {
      clearActive();
      return;
    }
    if (block.anchor === activeAnchor) return;
    if (activeGroup) {
      motion.animate(activeGroup, { scale: 1 }, { duration: 0.18, ease: zoomEase });
    }
    activeAnchor = block.anchor;
    activeGroup = block.group;
    motion.animate(activeGroup, { scale: 1.006 }, { duration: 0.18, ease: zoomEase });
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      updateFromPointer();
    });
  }

  document.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    lastPointer = { x: event.clientX, y: event.clientY };
    schedule();
  }, { passive: true });

  window.addEventListener("scroll", schedule, { passive: true });

  window.addEventListener("pointerout", (event) => {
    if (event.relatedTarget) return;
    lastPointer = null;
    schedule();
  });

  window.addEventListener("blur", () => {
    lastPointer = null;
    schedule();
  });
}

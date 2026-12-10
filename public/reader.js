const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const { animate, stagger } = window.Motion ?? {};

const toggle = document.getElementById("reader-toggle");
const menu = document.getElementById("reader-menu");
const themeButton = document.getElementById("theme-toggle");
const sizeButton = document.getElementById("size-toggle");
const copyButton = document.getElementById("copy-markdown");

const icons = () => window.lucide?.createIcons();

let open = false;
let copyTimer;

function currentTheme() {
  return root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

function paintTheme() {
  const dark = currentTheme() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  themeButton.innerHTML = `<i data-lucide="${dark ? "sun" : "moon"}"></i>`;
  themeButton.setAttribute("aria-label", label);
  themeButton.title = label;
  icons();
  const icon = themeButton.querySelector("svg");
  if (icon && animate && !reduce) {
    animate(icon, { rotate: [-90, 0], scale: [0.6, 1], opacity: [0, 1] }, {
      duration: 0.2,
      ease: [0.2, 0, 0, 1],
    });
  }
}

function currentSize() {
  return root.dataset.size === "compact" ? "compact" : "comfortable";
}

function paintSize() {
  const label = currentSize() === "compact" ? "Switch to comfortable text" : "Switch to compact text";
  sizeButton.setAttribute("aria-label", label);
  sizeButton.title = label;
}

function paintCopy(icon, label) {
  copyButton.innerHTML = `<i data-lucide="${icon}"></i>`;
  copyButton.setAttribute("aria-label", label);
  copyButton.title = label;
  icons();
}

function setOpen(next) {
  if (next === open) return;
  open = next;
  toggle.setAttribute("aria-expanded", String(open));

  if (!open) {
    if (!animate || reduce) {
      menu.hidden = true;
      return;
    }
    animate(menu, { opacity: [1, 0], scale: [1, 0.94], y: [0, 6] }, {
      duration: 0.15,
      ease: [0.3, 0, 1, 1],
    });
    setTimeout(() => {
      if (!open) menu.hidden = true;
    }, 150);
    return;
  }

  menu.hidden = false;
  if (!animate || reduce) return;
  animate(menu, { opacity: [0, 1], scale: [0.92, 1], y: [8, 0] }, {
    duration: 0.2,
    ease: [0.2, 0, 0, 1],
  });
  animate([...menu.children], { opacity: [0, 1], y: [6, 0] }, {
    duration: 0.2,
    delay: stagger(0.04),
    ease: [0.2, 0, 0, 1],
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {}
  field.remove();
  return copied;
}

toggle.addEventListener("click", () => setOpen(!open));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setOpen(false);
});

document.addEventListener("pointerdown", (event) => {
  if (open && !event.target.closest("#reader")) setOpen(false);
});

themeButton.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const update = () => {
    root.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
    paintTheme();
  };

  if (!reduce && typeof document.startViewTransition === "function") {
    document.startViewTransition(update);
    return;
  }

  root.classList.add("theme-switching");
  update();
  setTimeout(() => root.classList.remove("theme-switching"), 200);
});

sizeButton.addEventListener("click", () => {
  const next = currentSize() === "compact" ? "comfortable" : "compact";
  root.dataset.size = next;
  try {
    localStorage.setItem("size", next);
  } catch {}
  paintSize();
});

copyButton.addEventListener("click", async () => {
  clearTimeout(copyTimer);
  copyButton.disabled = true;
  try {
    const response = await fetch(`${location.pathname}/raw`);
    if (!response.ok) throw new Error(String(response.status));
    const copied = await copyText(await response.text());
    paintCopy(copied ? "check" : "x", copied ? "Copied" : "Copy failed");
  } catch {
    paintCopy("x", "Copy failed");
  }
  copyButton.disabled = false;
  copyTimer = setTimeout(() => paintCopy("copy", "Copy page as Markdown"), 1600);
});

paintTheme();
paintSize();
paintCopy("copy", "Copy page as Markdown");

const header = document.getElementById("lesson-header");
const crumb = document.getElementById("crumb");
const article = document.querySelector(".lesson");
const pageTitle = article?.querySelector("h1")?.textContent.trim() ?? "";
const sections = article ? [...article.querySelectorAll("h2, h3")] : [];

if (crumb) {
  crumb.textContent = "";
  const titlePart = document.createElement("span");
  titlePart.className = "crumb-part crumb-title";
  titlePart.textContent = pageTitle;
  crumb.append(titlePart);

  const ease = [0.2, 0, 0, 1];
  const timers = new WeakMap();
  let sectionText = null;
  let subText = null;
  let sectionSpan = null;
  let subSpan = null;
  let sectionNodes = [];
  let subNodes = [];

  function makeSegment() {
    const separator = document.createElement("span");
    separator.className = "crumb-sep";
    separator.textContent = ">";
    const span = document.createElement("span");
    span.className = "crumb-part";
    crumb.append(separator, span);
    if (animate && !reduce) {
      animate(separator, { opacity: [0, 1] }, { duration: 0.2, ease });
    }
    return [separator, span];
  }

  function swapText(span, text) {
    clearTimeout(timers.get(span));
    const enter = () => {
      span.textContent = text;
      if (!animate || reduce) return;
      span.style.opacity = "0";
      span.style.transform = "translateY(14px)";
      span.style.filter = "blur(4px)";
      animate(span, { y: 0 }, {
        type: "spring",
        stiffness: 180,
        damping: 8,
        mass: 1,
      });
      animate(span, { opacity: [0, 1] }, {
        duration: 0.25,
        ease: [0.2, 0, 0, 1],
      });
      animate(span, { filter: ["blur(4px)", "blur(0px)"] }, {
        duration: 0.5,
        ease: [0.2, 0, 0, 1],
      });
    };
    if (span.textContent && animate && !reduce) {
      animate(span, {
        opacity: [1, 0],
        y: [0, -10],
        filter: ["blur(0px)", "blur(4px)"],
      }, { duration: 0.3, ease: [0.4, 0, 1, 1] });
      timers.set(span, setTimeout(enter, 300));
    } else {
      enter();
    }
  }

  function removeNodes(nodes, span) {
    clearTimeout(timers.get(span));
    if (!animate || reduce) {
      for (const node of nodes) node.remove();
      return;
    }
    animate(span, {
      opacity: [1, 0],
      y: [0, -10],
      filter: ["blur(0px)", "blur(4px)"],
    }, { duration: 0.3, ease: [0.4, 0, 1, 1] });
    setTimeout(() => {
      for (const node of nodes) node.remove();
    }, 310);
  }

  let hoverY = null;

  function renderCrumb(anchorY) {
    const offset = anchorY ?? ((header?.offsetHeight ?? 0) + 64);
    let section = null;
    let sub = null;

    for (const heading of sections) {
      if (heading.getBoundingClientRect().top > offset) break;
      if (heading.tagName === "H2") {
        section = heading.textContent.trim();
        sub = null;
      } else if (section) {
        sub = heading.textContent.trim();
      }
    }

    if (section !== sectionText) {
      if (!section) {
        if (sectionSpan) removeNodes(sectionNodes, sectionSpan);
        sectionNodes = [];
        sectionSpan = null;
      } else if (!sectionSpan) {
        const [separator, span] = makeSegment();
        sectionSpan = span;
        sectionNodes = [separator, span];
        swapText(sectionSpan, section);
      } else {
        swapText(sectionSpan, section);
      }
      sectionText = section;
    }

    if (sub !== subText) {
      if (!sub) {
        if (subSpan) removeNodes(subNodes, subSpan);
        subNodes = [];
        subSpan = null;
      } else if (!subSpan) {
        const [separator, span] = makeSegment();
        subSpan = span;
        subNodes = [separator, span];
        swapText(subSpan, sub);
      } else {
        swapText(subSpan, sub);
      }
      subText = sub;
    }

    header?.classList.toggle("is-stuck", scrollY > 0);
  }

  let crumbFrame = 0;

  function queueCrumb() {
    if (crumbFrame) return;
    crumbFrame = requestAnimationFrame(() => {
      crumbFrame = 0;
      renderCrumb(hoverY);
    });
  }

  addEventListener("scroll", () => {
    hoverY = null;
    queueCrumb();
  }, { passive: true });

  addEventListener("resize", () => queueCrumb());

  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !article) return;
    const rect = article.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom;
    hoverY = inside ? event.clientY : null;
    queueCrumb();
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    hoverY = null;
    queueCrumb();
  });

  renderCrumb();
}

const back = document.querySelector("header .back");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

if (back && finePointer) {
  let pointerX = 0;
  let pointerY = 0;
  let hasPointer = false;
  let revealFrame = 0;

  const clamp = (value) => Math.min(1, Math.max(0, value));

  function revealBack() {
    revealFrame = 0;
    if (!hasPointer) return;
    const rect = header.getBoundingClientRect();
    const distance = Math.max(rect.top - pointerY, 0, pointerY - rect.bottom);
    const reveal = clamp(1 - (distance - 24) / 216);
    back.style.opacity = reveal.toFixed(3);
    back.style.transform = `translateX(${((reveal - 1) * 6).toFixed(1)}px) scale(${(0.9 + reveal * 0.1).toFixed(3)})`;
  }

  function queueReveal() {
    if (revealFrame) return;
    revealFrame = requestAnimationFrame(revealBack);
  }

  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    hasPointer = true;
    queueReveal();
  }, { passive: true });

  addEventListener("scroll", () => {
    if (hasPointer) queueReveal();
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    hasPointer = false;
    back.style.opacity = "0";
    back.style.transform = "translateX(-6px) scale(0.9)";
  });
}

const LANGUAGE_LABELS = {
  bash: "Bash",
  sh: "Bash",
  shell: "Bash",
  javascript: "JavaScript",
  js: "JavaScript",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  dockerfile: "Dockerfile",
  plaintext: "Text",
  text: "Text",
  txt: "Text",
};

const languageLabel = (raw) => {
  if (!raw) return "Text";
  return LANGUAGE_LABELS[raw.toLowerCase()] ?? raw;
};

const codeBlocks = document.querySelectorAll(".lesson pre");
const codeTargets = [];

for (const pre of codeBlocks) {
  const wrap = document.createElement("div");
  wrap.className = "code-block";
  wrap.style.opacity = "1";
  pre.before(wrap);
  wrap.append(pre);

  const language = pre.dataset.language
    || pre.querySelector("code")?.className.match(/language-([\w-]+)/)?.[1]
    || "";
  const pill = document.createElement("span");
  pill.className = "code-lang";
  pill.textContent = languageLabel(language);
  wrap.append(pill);
  codeTargets.push({ pre, pill });

  const button = document.createElement("button");
  button.type = "button";
  button.className = "code-copy";
  button.innerHTML = '<i data-lucide="copy"></i>';
  button.setAttribute("aria-label", "Copy code");
  button.title = "Copy code";
  let timer;
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    const code = (pre.querySelector("code")?.textContent ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\n+$/, "");
    const copied = await copyText(code);
    button.innerHTML = `<i data-lucide="${copied ? "check" : "x"}"></i>`;
    icons();
    timer = setTimeout(() => {
      button.innerHTML = '<i data-lucide="copy"></i>';
      icons();
    }, 1200);
  });
  wrap.append(button);
}
if (codeBlocks.length) icons();

if (codeTargets.length && finePointer) {
  let px = 0;
  let py = 0;
  let hasPointer = false;
  let langFrame = 0;

  const clamp = (value) => Math.min(1, Math.max(0, value));

  function revealLanguages() {
    langFrame = 0;
    if (!hasPointer) return;
    for (const { pre, pill } of codeTargets) {
      const rect = pre.getBoundingClientRect();
      const dx = Math.max(rect.left - px, 0, px - rect.right);
      const dy = Math.max(rect.top - py, 0, py - rect.bottom);
      const distance = Math.hypot(dx, dy);
      const reveal = clamp(1 - (distance - 24) / 150);
      pill.style.opacity = reveal.toFixed(3);
      pill.style.transform = `translateX(${((reveal - 1) * 4).toFixed(1)}px) scale(${(0.95 + reveal * 0.05).toFixed(3)})`;
    }
  }

  function queueLanguages() {
    if (langFrame) return;
    langFrame = requestAnimationFrame(revealLanguages);
  }

  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    px = event.clientX;
    py = event.clientY;
    hasPointer = true;
    queueLanguages();
  }, { passive: true });

  addEventListener("scroll", () => {
    if (hasPointer) queueLanguages();
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    hasPointer = false;
    for (const { pill } of codeTargets) {
      pill.style.opacity = "0";
      pill.style.transform = "translateX(-4px) scale(0.95)";
    }
  });
}

const externalTargets = [];

for (const link of document.querySelectorAll(".lesson a[href]")) {
  let url;
  try {
    url = new URL(link.href);
  } catch {
    continue;
  }
  if (url.origin === location.origin) continue;
  if (link.querySelector(".external-mark")) continue;

  link.classList.add("external-link");
  const mark = document.createElement("span");
  mark.className = "external-mark";
  mark.innerHTML = '<i data-lucide="arrow-up-right"></i>';
  link.append(mark);
  externalTargets.push({ link, mark });
}
if (externalTargets.length) icons();

if (externalTargets.length && finePointer) {
  let ex = 0;
  let ey = 0;
  let hasPointer = false;
  let externalFrame = 0;

  const clamp = (value) => Math.min(1, Math.max(0, value));

  function revealExternal() {
    externalFrame = 0;
    if (!hasPointer) return;
    for (const { link, mark } of externalTargets) {
      const rect = link.getBoundingClientRect();
      const dx = Math.max(rect.left - ex, 0, ex - rect.right);
      const dy = Math.max(rect.top - ey, 0, ey - rect.bottom);
      const distance = Math.hypot(dx, dy);
      const reveal = clamp(1 - (distance - 24) / 160);
      mark.style.opacity = reveal.toFixed(3);
      mark.style.transform = `translateX(${((reveal - 1) * 4).toFixed(1)}px)`;
      link.classList.toggle("near", reveal > 0.3);
    }
  }

  function queueExternal() {
    if (externalFrame) return;
    externalFrame = requestAnimationFrame(revealExternal);
  }

  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    ex = event.clientX;
    ey = event.clientY;
    hasPointer = true;
    queueExternal();
  }, { passive: true });

  addEventListener("scroll", () => {
    if (hasPointer) queueExternal();
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    hasPointer = false;
    for (const { link, mark } of externalTargets) {
      mark.style.opacity = "0";
      mark.style.transform = "translateX(-4px)";
      link.classList.remove("near");
    }
  });
}

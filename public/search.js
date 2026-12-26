const input = document.getElementById("lesson-search");
const toggle = document.getElementById("search-toggle");
const panel = document.getElementById("lesson-search-panel");
const main = document.querySelector("main");
const resultsSection = document.getElementById("search-results");
const list = document.getElementById("search-list");
const empty = document.getElementById("search-empty");
const status = document.getElementById("search-status");

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const { animate } = window.Motion ?? {};

let debounceTimer;
let controller;
let searchOpen = false;
let animations = [];
let animationId = 0;

function paintToggle() {
  toggle.innerHTML = `<i data-lucide="${searchOpen ? "x" : "search"}"></i>`;
  toggle.setAttribute("aria-label", searchOpen ? "Close search" : "Search lessons");
  toggle.setAttribute("aria-expanded", String(searchOpen));
  toggle.title = searchOpen ? "Close search" : "Search lessons";
  window.lucide?.createIcons();

  const icon = toggle.querySelector("svg");
  if (icon && animate && !reducedMotion) {
    animate(icon, { rotate: [-90, 0], scale: [0.6, 1], opacity: [0, 1] }, {
      duration: 0.2,
      ease: [0.2, 0, 0, 1],
    });
  }
}

function resetPanelStyles() {
  panel.style.height = "";
  panel.style.marginBottom = "";
  panel.style.overflow = "";
  panel.style.opacity = "";
  const content = panel.querySelector(".search");
  if (!content) return;
  content.style.opacity = "";
  content.style.transform = "";
  content.style.filter = "";
}

function stopAnimations() {
  for (const animation of animations) animation.stop();
  animations = [];
}

function openPanel() {
  const id = ++animationId;
  stopAnimations();
  panel.hidden = false;
  resetPanelStyles();

  if (!animate || reducedMotion) return;

  const content = panel.querySelector(".search");
  const height = panel.scrollHeight;

  panel.style.height = "0px";
  panel.style.marginBottom = "0px";
  panel.style.overflow = "hidden";
  panel.style.opacity = "0";
  content.style.opacity = "0";
  content.style.transform = "translateY(8px)";
  content.style.filter = "blur(4px)";

  animations = [
    animate(panel, {
      height: ["0px", `${height}px`],
      marginBottom: ["0px", "28px"],
      opacity: [0, 1],
    }, {
      duration: 0.28,
      ease: [0.2, 0, 0, 1],
    }),
    animate(content, {
      opacity: [0, 1],
      y: [8, 0],
      filter: ["blur(4px)", "blur(0px)"],
    }, {
      duration: 0.26,
      delay: 0.04,
      ease: [0.2, 0, 0, 1],
      onComplete: () => {
        if (id !== animationId || !searchOpen) return;
        resetPanelStyles();
        animations = [];
      },
    }),
  ];
}

function closePanel() {
  const id = ++animationId;
  stopAnimations();

  if (!animate || reducedMotion) {
    panel.hidden = true;
    resetPanelStyles();
    return;
  }

  const content = panel.querySelector(".search");
  const style = getComputedStyle(panel);
  const height = panel.getBoundingClientRect().height;
  const marginBottom = Number.parseFloat(style.marginBottom) || 0;

  panel.style.height = `${height}px`;
  panel.style.marginBottom = `${marginBottom}px`;
  panel.style.overflow = "hidden";

  animations = [
    animate(panel, {
      height: "0px",
      marginBottom: "0px",
      opacity: 0,
    }, {
      duration: 0.18,
      ease: [0.4, 0, 1, 1],
      onComplete: () => {
        if (id !== animationId || searchOpen) return;
        panel.hidden = true;
        resetPanelStyles();
        animations = [];
      },
    }),
    animate(content, {
      opacity: 0,
      y: -8,
      filter: "blur(4px)",
    }, {
      duration: 0.16,
      ease: [0.4, 0, 1, 1],
    }),
  ];
}

function appendHighlighted(parent, text, ranges) {
  let cursor = 0;

  for (const [start, end] of ranges ?? []) {
    const from = Math.max(cursor, Math.min(start, text.length));
    const to = Math.max(from, Math.min(end, text.length));
    if (from > cursor) parent.append(document.createTextNode(text.slice(cursor, from)));
    if (to > from) {
      const mark = document.createElement("mark");
      mark.textContent = text.slice(from, to);
      parent.append(mark);
    }
    cursor = to;
  }

  if (cursor < text.length) parent.append(document.createTextNode(text.slice(cursor)));
}

function renderResults(results, query) {
  list.replaceChildren();

  if (!results.length) {
    empty.textContent = `No lessons match “${query}”. Try a shorter or different search.`;
    empty.hidden = false;
    status.textContent = "No lessons found";
  } else {
    empty.hidden = true;
    empty.textContent = "";

    for (const result of results) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `/lessons/${encodeURIComponent(result.slug)}`;

      const number = document.createElement("span");
      number.className = "number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(result.number).padStart(2, "0");

      const entry = document.createElement("span");
      entry.className = "entry";

      const title = document.createElement("strong");
      appendHighlighted(title, result.title, result.titleRanges);
      entry.append(title);

      if (result.snippet) {
        const summary = document.createElement("span");
        summary.className = "summary";
        appendHighlighted(summary, result.snippet, result.snippetRanges);
        entry.append(summary);
      }

      link.append(number, entry);
      item.append(link);
      list.append(item);
    }

    status.textContent = `${results.length} ${results.length === 1 ? "lesson" : "lessons"}`;
  }

  main.classList.add("is-searching");
  resultsSection.hidden = false;
}

function showError() {
  list.replaceChildren();
  empty.textContent = "Search is unavailable right now.";
  empty.hidden = false;
  status.textContent = "Search failed";
  main.classList.add("is-searching");
  resultsSection.hidden = false;
}

function clearResults() {
  clearTimeout(debounceTimer);
  controller?.abort();
  controller = null;
  list.replaceChildren();
  empty.hidden = true;
  empty.textContent = "";
  status.textContent = "";
  main.classList.remove("is-searching");
  resultsSection.hidden = true;
}

async function runSearch(query) {
  controller?.abort();
  const current = new AbortController();
  controller = current;

  try {
    const response = await fetch(`/search?q=${encodeURIComponent(query)}`, {
      headers: { Accept: "application/json" },
      signal: current.signal,
    });
    if (!response.ok) throw new Error(`Search returned ${response.status}`);
    const data = await response.json();
    if (current !== controller || input.value.trim() !== query) return;
    renderResults(Array.isArray(data.results) ? data.results : [], query);
  } catch (error) {
    if (error?.name === "AbortError" || current !== controller || input.value.trim() !== query) return;
    showError();
  }
}

function setOpen(open) {
  if (open === searchOpen) return;
  searchOpen = open;
  paintToggle();

  if (open) {
    openPanel();
    input.focus();
    return;
  }

  input.value = "";
  clearResults();
  closePanel();
  toggle.focus();
}

toggle.addEventListener("click", () => setOpen(!searchOpen));

input.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  setOpen(false);
});

input.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  const query = input.value.trim();
  if (!query) {
    clearResults();
    return;
  }
  debounceTimer = setTimeout(() => runSearch(query), 120);
});

paintToggle();

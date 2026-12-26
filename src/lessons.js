import { readdir, readFile } from "node:fs/promises";
import { marked } from "marked";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import yaml from "highlight.js/lib/languages/yaml";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import plaintext from "highlight.js/lib/languages/plaintext";
import { lessonBodyText } from "./search.js";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("dockerfile", dockerfile);
hljs.registerLanguage("plaintext", plaintext);

const DEFAULT_DIR = new URL("../lessons/", import.meta.url);
const NAME = /^(\d+)-([a-z0-9-]+)\.md$/;
const cache = new Map();
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const BR = /^<br\s*\/?>$/i;
const escapeHtml = (raw) => raw.replace(/[&<>"']/g, (char) => ENTITIES[char]);

marked.use({
  renderer: {
    html(token) {
      const raw = String(token.text ?? token);
      if (BR.test(raw.trim())) return "<br>";
      return escapeHtml(raw);
    },
    code(token) {
      const language = (token.lang ?? "").trim().split(/\s+/)[0];
      const known = language && hljs.getLanguage(language);
      const body = known
        ? hljs.highlight(token.text, { language, ignoreIllegals: true }).value
        : escapeHtml(token.text);
      const className = known ? `hljs language-${language}` : "hljs";
      const lang = language ? ` data-language="${escapeHtml(language)}"` : "";
      return `<pre${lang}><code class="${className}">${body}</code></pre>`;
    },
  },
});

export function splitFrontmatter(raw) {
  if (!raw.startsWith("---\n")) return [{}, raw];
  const end = raw.indexOf("\n---\n", 4);
  if (end === -1) throw new Error("unterminated frontmatter");
  return [Bun.YAML.parse(raw.slice(4, end)) ?? {}, raw.slice(end + 5)];
}

function titleFrom(body) {
  const heading = body.split("\n").find((line) => line.startsWith("# "));
  return heading?.slice(2).trim();
}

export async function loadLessons(dir = DEFAULT_DIR) {
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".md") && !file.startsWith("_"))
    .sort();

  const bySlug = new Map();
  const lessons = [];

  for (const file of files) {
    const match = NAME.exec(file);
    if (!match) throw new Error(`bad lesson file name: ${file} (expected NN-slug.md)`);

    const slug = match[2];
    if (bySlug.has(slug)) throw new Error(`duplicate lesson slug: ${slug} in ${file} and ${bySlug.get(slug)}`);
    bySlug.set(slug, file);

    const raw = await readFile(new URL(file, dir), "utf8");
    const [meta, body] = splitFrontmatter(raw);
    lessons.push({
      slug,
      order: meta.order ?? Number(match[1]),
      title: meta.title ?? titleFrom(body) ?? slug,
      summary: meta.summary ?? "",
      back: meta.back ?? "",
      text: lessonBodyText(body),
      body,
      raw,
      html: marked.parse(body),
    });
  }

  lessons.sort((a, b) => a.order - b.order);
  for (let i = 1; i < lessons.length; i++) {
    if (lessons[i].order === lessons[i - 1].order) {
      throw new Error(`duplicate lesson order ${lessons[i].order}: ${lessons[i - 1].slug}, ${lessons[i].slug}`);
    }
  }
  return lessons;
}

export async function getLessons() {
  const cached = cache.get("all");
  if (cached) return cached;
  const lessons = await loadLessons();
  if (process.env.NODE_ENV === "production") cache.set("all", lessons);
  return lessons;
}

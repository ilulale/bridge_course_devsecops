import { test, expect } from "bun:test";
import { splitFrontmatter } from "../src/lessons.js";

test("splitFrontmatter leaves documents without frontmatter untouched", () => {
  const raw = "# Title\n\nBody\n\n---\n\nAfter rule\n";
  const [meta, body] = splitFrontmatter(raw);
  expect(meta).toEqual({});
  expect(body).toBe(raw);
});

test("splitFrontmatter parses YAML metadata and returns only the body", () => {
  const raw = '---\ntitle: "Containers: basics"\norder: 2\nback: /lessons/x\n---\n# Containers\n\nText.\n';
  const [meta, body] = splitFrontmatter(raw);
  expect(meta).toEqual({ title: "Containers: basics", order: 2, back: "/lessons/x" });
  expect(body).toBe("# Containers\n\nText.\n");
});

test("splitFrontmatter accepts an empty frontmatter block", () => {
  const [meta, body] = splitFrontmatter("---\n\n---\n# Title\n");
  expect(meta).toEqual({});
  expect(body).toBe("# Title\n");
});

test("splitFrontmatter rejects an unterminated frontmatter block", () => {
  expect(() => splitFrontmatter("---\ntitle: Broken\n# Missing close\n")).toThrow("unterminated frontmatter");
});

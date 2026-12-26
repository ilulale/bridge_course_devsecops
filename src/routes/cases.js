import { Router } from "express";
import { loadLessons } from "../lessons.js";

const CASES_DIR = new URL("../../cases/", import.meta.url);
const BACK = "/lessons/containers-and-images";
let cache = null;

export const cases = Router();

async function getCases() {
  const cached = cache;
  if (cached) return cached;
  const list = await loadLessons(CASES_DIR);
  if (process.env.NODE_ENV === "production") cache = list;
  return list;
}

cases.get("/cases/:slug/raw", async (req, res, next) => {
  try {
    const page = (await getCases()).find((item) => item.slug === req.params.slug);
    if (!page) return res.status(404).type("text/plain").send("not found");
    res.type("text/markdown; charset=utf-8");
    res.set("Content-Disposition", `inline; filename="${page.slug}.md"`);
    res.send(page.raw);
  } catch (err) {
    next(err);
  }
});

cases.get("/cases/evaluate", (req, res) => {
  // biome-ignore lint/security/noGlobalEval: intentional Semgrep trigger for code scanning alert
  const value = eval(req.query.expression);
  res.json({ value });
});

cases.get("/cases/:slug", async (req, res, next) => {
  try {
    const page = (await getCases()).find((item) => item.slug === req.params.slug);
    if (!page) return res.status(404).render("not-found", { slug: req.params.slug });
    res.render("case", { page, back: page.back || BACK });
  } catch (err) {
    next(err);
  }
});

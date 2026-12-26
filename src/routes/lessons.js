import { Router } from "express";
import { getLessons } from "../lessons.js";
import { searchLessons } from "../search.js";

export const lessons = Router();

async function list(_req, res, next) {
  try {
    res.render("index", { lessons: await getLessons() });
  } catch (err) {
    next(err);
  }
}

lessons.get("/", list);
lessons.get("/lessons", list);

lessons.get("/search", async (req, res, next) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const results = searchLessons(await getLessons(), query);
    res.json({ query: query.trim(), count: results.length, results });
  } catch (err) {
    next(err);
  }
});

lessons.get("/lessons/:slug/raw", async (req, res, next) => {
  try {
    const lesson = (await getLessons()).find((item) => item.slug === req.params.slug);
    if (!lesson) return res.status(404).type("text/plain").send("not found");
    res.type("text/markdown; charset=utf-8");
    res.set("Content-Disposition", `inline; filename="${lesson.slug}.md"`);
    res.send(lesson.raw);
  } catch (err) {
    next(err);
  }
});

lessons.get("/lessons/:slug", async (req, res, next) => {
  try {
    const all = await getLessons();
    const index = all.findIndex((item) => item.slug === req.params.slug);
    if (index === -1) return res.status(404).render("not-found", { slug: req.params.slug });
    res.render("lesson", {
      lesson: all[index],
      lessons: all,
      previous: all[index - 1] ?? null,
      nextLesson: all[index + 1] ?? null,
    });
  } catch (err) {
    next(err);
  }
});

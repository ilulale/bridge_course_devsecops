import { Router } from "express";
import { getLessons } from "../lessons.js";

export const lessons = Router();

async function list(req, res, next) {
  try {
    res.render("index", { lessons: await getLessons() });
  } catch (err) {
    next(err);
  }
}

lessons.get("/", list);
lessons.get("/lessons", list);

lessons.get("/lessons/:slug", async (req, res, next) => {
  try {
    const all = await getLessons();
    const lesson = all.find((item) => item.slug === req.params.slug);
    if (!lesson) return res.status(404).render("not-found", { slug: req.params.slug });
    res.render("lesson", { lesson, lessons: all });
  } catch (err) {
    next(err);
  }
});

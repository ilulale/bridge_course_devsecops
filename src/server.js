import express from "express";
import { fileURLToPath } from "node:url";
import { lessons } from "./routes/lessons.js";
import { cases } from "./routes/cases.js";
import { validators } from "./routes/validators.js";

const motionBundle = fileURLToPath(new URL("../node_modules/motion/dist/motion.js", import.meta.url));
const lucideBundle = fileURLToPath(new URL("../node_modules/lucide/dist/umd/lucide.min.js", import.meta.url));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", fileURLToPath(new URL("../views/", import.meta.url)));
  app.use(express.static(fileURLToPath(new URL("../public/", import.meta.url))));
  app.get("/vendor/motion.js", (_req, res) => {
    res.sendFile(motionBundle, { maxAge: "365d", immutable: true });
  });
  app.get("/vendor/lucide.js", (_req, res) => {
    res.sendFile(lucideBundle, { maxAge: "365d", immutable: true });
  });

  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use(validators);
  app.use(cases);
  app.use(lessons);
  app.use((_req, res) => res.status(404).render("not-found", { slug: null }));
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).type("text/plain").send("server error");
  });
  return app;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "0.0.0.0";
  createApp().listen(port, host, () => {
    console.log(`Lesson server: http://${host}:${port}/`);
  });
}

import express, { Router } from "express";
import { validateWorkflow } from "../workflow-validator.js";

export const validators = Router();

validators.get("/validators/github-actions", (_req, res) => {
  res.render("validator", { back: "/lessons/workflow-syntax-and-triggers" });
});

validators.post("/validators/github-actions/validate", express.json({ limit: "128kb" }), (req, res) => {
  const source = req.body?.yaml;
  res.json(validateWorkflow(typeof source === "string" ? source : ""));
});

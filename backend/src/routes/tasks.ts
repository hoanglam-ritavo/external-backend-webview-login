import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import { titleLimit, descriptionLimit } from "../../../shared/contracts/task.js";
import type { Tasks } from "../repositories/tasks.js";

const draft = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(titleLimit)
    .refine((v) => !v.includes("\0")),
  description: z
    .string()
    .trim()
    .max(descriptionLimit)
    .refine((v) => !v.includes("\0"))
    .nullish()
    .transform((v) => v || null),
});
const patch = draft
  .partial()
  .extend({ completed: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0);

export function taskRoutes(tasks: Tasks, ownerOf: (req: Request, res: Response) => string | undefined) {
  const router = Router({ caseSensitive: true, strict: true });
  router.use(express.json({ limit: "16kb" }));
  const invalid = (res: Response) => res.status(400).json({ error: "invalid_request" });
  const missing = (res: Response) => res.status(404).json({ error: "task_not_found" });
  router.use((req, res, next) => {
    const owner = ownerOf(req, res);
    if (!owner) return;
    if (req.method !== "GET" && (!req.is("application/json") || !req.body)) {
      invalid(res);
      return;
    }
    res.locals.owner = owner;
    next();
  });
  router.get("/", (_req, res) => {
    res.json(tasks.list(res.locals.owner));
  });
  router.post("/", (req, res) => {
    const result = draft.safeParse(req.body);
    if (!result.success) return void invalid(res);
    res.status(201).json(tasks.create(res.locals.owner, result.data));
  });
  router.param("id", (_req, res, next, id) => {
    if (!z.uuid().safeParse(id).success) return void missing(res);
    next();
  });
  router.get("/:id", (req, res) => {
    const task = tasks.find(res.locals.owner, req.params.id);
    if (!task) return void missing(res);
    res.json(task);
  });
  router.patch("/:id", (req, res) => {
    const result = patch.safeParse(req.body);
    if (!result.success) return void invalid(res);
    const task = tasks.update(res.locals.owner, req.params.id, result.data);
    if (!task) return void missing(res);
    res.json(task);
  });
  router.delete("/:id", (req, res) => {
    if (!z.strictObject({}).safeParse(req.body).success) return void invalid(res);
    if (!tasks.remove(res.locals.owner, req.params.id)) return void missing(res);
    res.json({ deleted: true });
  });
  return router;
}

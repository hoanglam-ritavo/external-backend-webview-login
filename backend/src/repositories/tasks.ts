import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Task, TaskDraft, TaskPatch } from "../../../shared/contracts/task.js";

const columns =
  "id,title,description,completed,created_at AS createdAt,updated_at AS updatedAt,completed_at AS completedAt";
const record = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  completed: z.union([z.literal(0), z.literal(1)]).transform((v) => v === 1),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});
function task(row: unknown): Task {
  return record.parse(row);
}

export class Tasks {
  constructor(
    private db: DatabaseSync,
    private now: () => number,
  ) {}
  list(owner: string) {
    return this.db
      .prepare(`SELECT ${columns} FROM personal_tasks WHERE snapshot_id=? ORDER BY updated_at DESC,id`)
      .all(owner)
      .map(task);
  }
  find(owner: string, id: string) {
    const row = this.db
      .prepare(`SELECT ${columns} FROM personal_tasks WHERE snapshot_id=? AND id=?`)
      .get(owner, id);
    return row && task(row);
  }
  create(owner: string, draft: TaskDraft) {
    const at = new Date(this.now()).toISOString();
    const row = this.db
      .prepare(
        `INSERT INTO personal_tasks
      (id,snapshot_id,title,description,completed,created_at,updated_at)
      VALUES(?,?,?,?,0,?,?) RETURNING ${columns}`,
      )
      .get(randomUUID(), owner, draft.title, draft.description ?? null, at, at);
    return task(row);
  }
  update(owner: string, id: string, patch: TaskPatch) {
    const at = new Date(this.now()).toISOString();
    const completed = patch.completed === undefined ? null : Number(patch.completed);
    const row = this.db
      .prepare(
        `UPDATE personal_tasks SET
      title=coalesce(?,title),description=CASE WHEN ? THEN ? ELSE description END,
      completed=coalesce(?,completed),
      completed_at=CASE ? WHEN 1 THEN coalesce(completed_at,?) WHEN 0 THEN NULL ELSE completed_at END,
      updated_at=? WHERE snapshot_id=? AND id=? RETURNING ${columns}`,
      )
      .get(
        patch.title ?? null,
        Number(patch.description !== undefined),
        patch.description ?? null,
        completed,
        completed,
        at,
        at,
        owner,
        id,
      );
    return row && task(row);
  }
  remove(owner: string, id: string) {
    return (
      this.db.prepare("DELETE FROM personal_tasks WHERE snapshot_id=? AND id=?").run(owner, id)
        .changes === 1
    );
  }
}

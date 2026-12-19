import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { immediateTransaction } from "../database/sqlite.js";
import { z } from "zod";
export const employeeSchema = z.object({
  _id: z.uuid(),
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  employee_id: z.string().nullable(),
  active: z.literal(true),
  groups: z.literal("EMPLOYEE"),
  position: z.object({ text: z.string().trim().nullish() }).nullish(),
});
export type Employee = z.infer<typeof employeeSchema>;
const stored = z.object({
  full_name: z.string(),
  department: z.string().nullable(),
  email: z.string(),
  employee_id: z.string().nullable(),
  active: z.number(),
  last_synced_at: z.string(),
});
export class Employees {
  constructor(
    private db: DatabaseSync,
    private now: () => number,
  ) {}
  sync(raw: Employee) {
    const p = employeeSchema.parse(raw);
    const at = new Date(this.now()).toISOString();
    return immediateTransaction(this.db, () => {
      const row = this.db
        .prepare(
          `INSERT INTO employee_snapshots
 (id,rita_user_id,full_name,email,employee_id,active,last_synced_at,created_at,updated_at,department)
 VALUES (?,?,?,?,?,1,?,?,?,?)
 ON CONFLICT(rita_user_id) DO UPDATE SET
 updated_at=CASE WHEN full_name IS NOT excluded.full_name OR email IS NOT excluded.email
 OR department IS NOT excluded.department OR employee_id IS NOT excluded.employee_id OR active IS NOT 1 THEN excluded.updated_at ELSE updated_at END,
 full_name=excluded.full_name,email=excluded.email,employee_id=excluded.employee_id,
 department=excluded.department,active=1,last_synced_at=excluded.last_synced_at RETURNING id`,
        )
        .get(randomUUID(), p._id, p.name, p.email, p.employee_id, at, at, at, p.position?.text || null);
      return z.uuid().parse(row?.id);
    });
  }
  findById(id: string) {
    const row = this.db
      .prepare(
        "SELECT full_name,email,employee_id,department,active,last_synced_at FROM employee_snapshots WHERE id=?",
      )
      .get(id);
    if (!row) return;
    const p = stored.parse(row);
    return {
      name: p.full_name,
      email: p.email,
      employee_id: p.employee_id,
      department: p.department,
      active: p.active === 1,
      lastSyncedAt: p.last_synced_at,
    };
  }
}

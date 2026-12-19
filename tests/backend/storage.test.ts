import { it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSnapshotDatabase } from "../../backend/src/database/sqlite.js";
import { Employees } from "../../backend/src/repositories/employees.js";
import { user, other, initial } from "../fixtures/rita.js";
it("persists an immutable identity key, updates only changed data and always records sync", () => {
  const dir = mkdtempSync(join(tmpdir(), "webview-test-"));
  const filename = join(dir, "private.sqlite");
  let db = openSnapshotDatabase(filename);
  try {
    let now = initial;
    const repo = new Employees(db, () => now);
    const id = repo.sync(user);
    now += 1000;
    expect(repo.sync(user)).toBe(id);
    const row = db.prepare("SELECT * FROM employee_snapshots").get();
    expect(row?.updated_at).toEqual(row?.created_at);
    expect(row?.last_synced_at).not.toEqual(row?.created_at);
    now += 1000;
    expect(repo.sync({ ...user, name: "New name" })).toBe(id);
    expect(repo.sync(other)).not.toBe(id);
    db.close();
    db = openSnapshotDatabase(filename);
    expect(new Employees(db, Date.now).findById(id)).toMatchObject({
      name: "New name",
      employee_id: "00016",
    });
    expect(db.prepare("SELECT count(*) AS n FROM employee_snapshots").get()?.n).toBe(2);
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

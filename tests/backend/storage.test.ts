import { DatabaseSync } from "node:sqlite";
import { Tasks } from "../../backend/src/repositories/tasks.js";
import { it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initializeSchema } from "../../backend/src/database/schema.js";
import { immediateTransaction, openSnapshotDatabase } from "../../backend/src/database/sqlite.js";
import { Employees } from "../../backend/src/repositories/employees.js";
import { user, other, initial } from "../fixtures/rita.js";
it("migrates a V1 snapshot without changing its identity and persists tasks across restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "project-x-"));
  const filename = join(dir, "test.sqlite");
  let db = new DatabaseSync(filename);
  try {
    db.exec(`CREATE TABLE employee_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  rita_user_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  employee_id TEXT,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  last_synced_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT; PRAGMA user_version = 1`);
    const id = "ef6612d0-801c-4764-8a43-2a395121c962";
    db.prepare("INSERT INTO employee_snapshots VALUES(?,?,?,?,?,1,'t','t','t')").run(
      id,
      user._id,
      user.name,
      user.email,
      user.employee_id,
    );
    expect(() =>
      immediateTransaction(db, () => {
        initializeSchema(db);
        throw Error("injected migration failure");
      }),
    ).toThrow("injected migration failure");
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(1);
    expect(db.prepare("SELECT id FROM employee_snapshots").get()?.id).toBe(id);
    db.close();
    db = openSnapshotDatabase(filename);
    const repo = new Employees(db, Date.now);
    expect(repo.findById(id)?.department).toBeNull();
    expect(repo.sync({ ...user, position: { text: "Dev" } })).toBe(id);
    expect(repo.findById(id)?.department).toBe("Dev");
    const tasks = new Tasks(db, Date.now);
    expect(() => tasks.create("missing", { title: "invalid" })).toThrow();
    tasks.create(id, { title: "My task" });
    db.close();
    db = openSnapshotDatabase(filename);
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(2);
    expect(new Tasks(db, Date.now).list(id)[0]?.title).toBe("My task");
    db.exec("CREATE TABLE unrelated(value TEXT)");
    db.close();
    expect(() => openSnapshotDatabase(filename)).toThrow(/Incompatible/);
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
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

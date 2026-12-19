import type { DatabaseSync } from "node:sqlite";

const schemaV1 = `CREATE TABLE employee_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  rita_user_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  employee_id TEXT,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  last_synced_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT`;

// Match the DDL SQLite records after ADD COLUMN, including the original newline.
const snapshots = schemaV1.replace(") STRICT", ", department TEXT) STRICT");
const tasks = `CREATE TABLE personal_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  snapshot_id TEXT NOT NULL REFERENCES employee_snapshots(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 150),
  description TEXT CHECK(length(description) <= 2000),
  completed INTEGER NOT NULL CHECK(completed IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  CHECK ((completed = 1) = (completed_at IS NOT NULL))
) STRICT`;
const taskIndex =
  "CREATE INDEX personal_tasks_owner_updated ON personal_tasks(snapshot_id, updated_at DESC, id)";

function matches(db: DatabaseSync, expected: string[]) {
  const rows = db.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL").all();
  return rows.length === expected.length && expected.every((sql) => rows.some((row) => row.sql === sql));
}

// The opener owns the immediate transaction. Never adopt an unrelated schema.
export function initializeSchema(db: DatabaseSync) {
  const version = db.prepare("PRAGMA user_version").get()?.user_version;
  if (version !== 2) {
    if (version === 0 && matches(db, [])) db.exec(snapshots);
    else if (version === 1 && matches(db, [schemaV1]))
      db.exec("ALTER TABLE employee_snapshots ADD COLUMN department TEXT");
    else throw new Error("Incompatible snapshot schema.");
    db.exec(tasks);
    db.exec(taskIndex);
    db.exec("PRAGMA user_version = 2");
  }
  if (!matches(db, [snapshots, tasks, taskIndex])) throw new Error("Incompatible snapshot schema.");
}

import console from "node:console";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { strict as assert } from "node:assert";
const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
const files = ["README.md", "ARCHITECTURE.md", "docs/operations.md", "docs/api.md"];
for (const path of files) {
  const doc = readFileSync(path, "utf8");
  for (const [, href] of doc.matchAll(/\]\(([^)]+)\)/g)) {
    if (!href.startsWith("https://")) assert(existsSync(resolve(dirname(path), href)), href);
  }
  for (const [, name] of doc.matchAll(/npm run ([a-z:-]+)/g)) assert(Object.hasOwn(scripts, name), name);
}
const api = readFileSync("docs/api.md", "utf8");
for (const path of [
  "start",
  "callback",
  "app",
  "api/session",
  "api/me",
  "api/private/example",
  "api/refresh",
  "api/logout",
  "api/tasks",
  "api/tasks/:id",
])
  assert(api.includes("/sso/mobile/" + path), path);
console.log("Checked four documents, local links, npm commands and WebView route inventory.");

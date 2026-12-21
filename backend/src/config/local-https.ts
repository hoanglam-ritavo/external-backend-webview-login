import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { readConfig, type Config } from "./index.js";

export const localDir = ".https-dev";
export const apiOrigin = "https://id-dev.ritavo.test";
export const projectOrigin = "https://example-dev.ritavo.test";

export function requireLocalProxy(config: Config) {
  if (
    !config.dev ||
    !config.secure ||
    !config.trustProxy ||
    config.host !== "127.0.0.1" ||
    config.port !== 3004 ||
    config.provider?.base !== "http://127.0.0.1:4000"
  )
    throw Error("Check X development settings against .env.https.example");
}

// Never merge the prepared profile with inherited credentials or the default HTTP .env.
export function localHttpsConfig(directory = localDir) {
  let source: string;
  try {
    source = readFileSync(join(directory, "x.env"), "utf8");
  } catch {
    throw Error("Missing local HTTPS profile. Run npm run https:prepare first.");
  }
  const raw = parseEnv(source);
  if (raw.NODE_ENV !== "development" || raw.WEBVIEW_SNAPSHOT_DB_PATH !== "./.https-dev/snapshots.sqlite")
    throw Error("Check X development environment and isolated SQLite path");
  const config = readConfig(raw);
  requireLocalProxy(config);
  if (config.origin !== projectOrigin) throw Error("Check X development HTTPS origin");
  return config;
}

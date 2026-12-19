import { extname, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import express, { type RequestHandler } from "express";
import { createApp } from "./app.js";
import { listenFailure, readConfig, startup, type Config } from "./config/index.js";
import { Tasks } from "./repositories/tasks.js";
import { Employees } from "./repositories/employees.js";
import { createExchange } from "./services/oauth.js";

function simulationPage(source: string) {
  return source.replace("<html ", '<html data-webview-mode="http_simulation" ');
}

async function frontend(config: Config) {
  const watch = process.argv.includes("--dev");
  const development = watch && config.secure;
  const htmlPath = development ? "frontend/index.html" : "dist/frontend/index.html";
  const csp =
    "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; img-src 'self'; script-src 'self'" +
    (development ? " 'unsafe-inline'" : "") +
    "; style-src 'self'" +
    (development ? " 'unsafe-inline'" : "");
  // HTTP development serves a closed set of assets, without exposing Vite middleware.
  if (watch && !config.secure) {
    const root = resolve(import.meta.dirname, "../..");
    const { build } = await import("vite");
    const result = await build({
      root: resolve(root, "frontend"),
      configFile: resolve(root, "vite.config.ts"),
      envFile: false,
      logLevel: "silent",
      build: { write: false },
    });
    const files = new Map<string, string | Uint8Array>();
    for (const bundle of Array.isArray(result) ? result : [result]) {
      if (!("output" in bundle)) throw Error("Unexpected Vite output");
      for (const entry of bundle.output) {
        files.set(
          "/sso/mobile/ui/" + entry.fileName,
          entry.type === "chunk" ? entry.code : entry.source,
        );
      }
    }
    const source = files.get("/sso/mobile/ui/index.html");
    if (typeof source !== "string") throw Error("Missing WebView entry");
    const html = simulationPage(source);
    const assets: RequestHandler = (req, res) => {
      const file = files.get(req.path);
      if (!req.path.startsWith("/sso/mobile/ui/assets/") || !file) return void res.sendStatus(404);
      res.type(extname(req.path)).send(Buffer.from(file));
    };
    const appPage: RequestHandler = (_req, res) => {
      res.set("Content-Security-Policy", csp).type("html").send(html);
    };
    return { assets, appPage, close: async () => {} };
  }
  if (development) {
    if (!config.dev) throw Error("Dev server requires NODE_ENV=development");
    const { createServer } = await import("vite");
    const vite = await createServer({
      appType: "custom",
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        cors: false,
        allowedHosts: [new URL(config.origin).hostname],
      },
    });
    const appPage: RequestHandler = async (_req, res) => {
      const source = await readFile(htmlPath, "utf8");
      res
        .set("Content-Security-Policy", csp)
        .type("html")
        .send(await vite.transformIndexHtml("/sso/mobile/ui/index.html", source));
    };
    return { assets: vite.middlewares as RequestHandler, appPage, close: () => vite.close() };
  }
  const source = await readFile(htmlPath, "utf8");
  const html = config.secure ? source : simulationPage(source);
  const assets = express
    .Router()
    .use(
      "/sso/mobile/ui/assets",
      express.static("dist/frontend/assets", { index: false, redirect: false }),
    );
  const appPage: RequestHandler = (_req, res) => {
    res.set("Content-Security-Policy", csp).type("html").send(html);
  };
  return { assets, appPage, close: async () => {} };
}

async function main() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const config = readConfig(process.env);
  const ui = await frontend(config);
  const db = config.secure
    ? (await import("./database/sqlite.js")).openSnapshotDatabase(config.dbPath)
    : undefined;
  const app = createApp(
    config,
    db
      ? {
          ...ui,
          employees: new Employees(db, Date.now),
          tasks: new Tasks(db, Date.now),
          exchange: createExchange(config, Date.now),
        }
      : undefined,
    Date.now,
    config.secure ? undefined : ui,
  );
  const server = app.listen(config.port, config.host);
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(listenFailure(error.code, config.port));
    process.exit(1);
  });
  server.once("listening", () => {
    const address = server.address();
    if (!address || typeof address === "string") {
      console.error("[ERROR] Cannot determine the TCP listener address.");
      process.exit(1);
    }
    const { info, warnings } = startup(config, address);
    console.log(info);
    for (const warning of warnings) console.warn("[WARN] " + warning);
  });
  const stop = () =>
    server.close(async () => {
      await ui?.close();
      db?.close();
    });
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : "";
  console.error(
    /^(Check environment fields|Invalid APP_BASE_URL|HTTPS requires|Invalid RITA_API_URL|Access lifetime|Dev server requires|Incompatible snapshot schema)/.test(
      message,
    )
      ? "[ERROR] " + message
      : "[ERROR] Cannot start External Backend. Check configuration, frontend build and snapshot storage.",
  );
  process.exit(1);
});

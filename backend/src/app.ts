import express, { type RequestHandler, type ErrorRequestHandler } from "express";
import helmet from "helmet";
import type { Config } from "./config/index.js";
import type { Employees } from "./repositories/employees.js";
import { WebViewAttempts, lifetimeMs } from "./services/attempts.js";
import { WebViewSessions } from "./services/session/session-service.js";
import { sessionCookies } from "./services/session/session-cookie.js";
import { RevocationUnconfirmed, type Exchange } from "./services/oauth.js";
import { landing } from "./controllers/landing.js";
import { sessionRoutes } from "./routes/session.js";

import type { Tasks } from "./repositories/tasks.js";
interface Services {
  tasks: Tasks;
  exchange: Exchange;
  employees: Pick<Employees, "findById" | "sync">;
  appPage: RequestHandler;
  assets: RequestHandler;
}
export function createApp(
  config: Config,
  services?: Services,
  now: () => number = Date.now,
  demoUI?: Pick<Services, "assets" | "appPage">,
) {
  const app = express();
  app.enable("case sensitive routing").enable("strict routing");
  if (config.trustProxy) app.set("trust proxy", "loopback");
  app.use(
    helmet({
      contentSecurityPolicy: false,
      strictTransportSecurity: config.secure ? undefined : false,
      referrerPolicy: { policy: "no-referrer" },
    }),
  );
  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  if (config.secure !== !!services) throw Error("Invalid service configuration");
  if (demoUI && (config.secure || !config.dev)) throw Error("Simulation requires development HTTP");
  const ui = services ?? demoUI;
  const { readPair, clearPair, setPair } = sessionCookies(!config.secure);
  const apiPrefix = config.secure ? "/api/" : "/simulation/";
  const attempts = new WebViewAttempts(now);
  const sessions = new WebViewSessions(config.session, now);
  const cookie = (config.secure ? "__Host-" : "") + "external_x.attempt";
  const flags = { path: "/", secure: config.secure, httpOnly: true, sameSite: "lax" as const };
  const origin = new URL(config.origin);
  const prefix = "/sso/mobile";
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const host = req.get("Host")?.toLowerCase();
    if (
      (host !== origin.host &&
        (origin.port || host !== origin.host + (config.secure ? ":443" : ":80"))) ||
      req.protocol + ":" !== origin.protocol ||
      req.get("Authorization") !== undefined ||
      !(
        req.method === "GET" ||
        (req.method === "POST" && req.path.startsWith(prefix + apiPrefix)) ||
        (config.secure &&
          ["PATCH", "DELETE"].includes(req.method) &&
          /^\/sso\/mobile\/api\/tasks\/[^/]+$/.test(req.path))
      )
    ) {
      res.sendStatus(404);
      return;
    }
    if (req.get("Origin") !== undefined && req.get("Origin") !== origin.origin) {
      res.status(403).json({ error: "invalid_origin" });
      return;
    }
    next();
  });
  app.get(prefix + "/start", (req, res) => {
    if (req.originalUrl !== prefix + "/start") return landing(res, "invalid");
    const simulation = !!demoUI && req.get("X-Rita-WebView-Simulation") === "1";
    if (services || simulation) {
      const pair = readPair(req);
      if (!pair || pair.access || pair.refresh) clearPair(res);
      if (!pair) return landing(res, "invalid");
      sessions.replace(pair);
    }
    const start = attempts.start(
      attemptKey(req.headers.cookie),
      config.clientId,
      config.callback,
      config.secure,
      simulation,
    );
    if (!start) return landing(res, "busy");
    res.cookie(cookie, start.key, { ...flags, maxAge: lifetimeMs });
    landing(res, "start", start);
  });
  app.get(prefix + "/callback", async (req, res) => {
    const query = req.originalUrl.slice((prefix + "/callback?").length);
    const params = new URLSearchParams(query);
    const code = params.get("code"),
      state = params.get("state");
    const key = attemptKey(req.headers.cookie);
    if (
      !key ||
      query.split("&").length !== 2 ||
      !code ||
      !/^[a-f0-9]{32}$/.test(code) ||
      !state ||
      !/^[A-Za-z0-9_-]{43}$/.test(state)
    )
      return landing(res, "invalid");
    const attempt = attempts.consume(key, state);
    if (!attempt) return landing(res, "invalid");
    if (config.dev) {
      // Signals describe compatibility only. Never log the URL, headers, code or employee.
      const mode = services ? "HTTPS" : attempt.simulation ? "HTTP_SIMULATION" : "HTTP_LEGACY";
      console.info("[Project X] CALLBACK_RECEIVED", mode);
    }
    if (!services) {
      res.clearCookie(cookie, flags);
      if (!attempt.simulation) {
        if (config.dev) {
          console.warn(
            "[Project X] No simulation signal at /start. Check the installed Mobile native patch and proxy header forwarding.",
          );
        }
        return landing(res, "http");
      }
      if (!demoUI || !attempt.launchId || !attempts.finish(key, attempt)) return landing(res, "invalid");
      const issued = sessions.create("demo", attempt.launchId);
      if (!issued) return landing(res, "busy");
      setPair(res, issued, now());
      return res.redirect(303, prefix + "/app");
    }
    // Only the current attempt may change cookies after awaiting the provider.
    const finish = () => {
      if (!attempts.finish(key, attempt) || res.destroyed) return false;
      res.clearCookie(cookie, flags);
      return true;
    };
    let employee;
    try {
      employee = await services.exchange(code, attempt);
    } catch (error) {
      if (!finish()) {
        if (!res.destroyed) landing(res, "invalid");
        return;
      }
      return landing(res, error instanceof RevocationUnconfirmed ? "warning" : "rejected");
    }
    if (!finish() || !attempt.launchId) {
      if (!res.destroyed) landing(res, "invalid");
      return;
    }
    let id;
    try {
      id = services.employees.sync(employee);
    } catch {
      return landing(res, "syncFailed");
    }
    const issued = sessions.create(id, attempt.launchId);
    if (!issued) return landing(res, "busy");
    setPair(res, issued, now());
    res.redirect(303, prefix + "/app");
  });
  if (ui) {
    app.use((req, res, next) =>
      req.path.startsWith(prefix + "/ui/") ? ui.assets(req, res, next) : next(),
    );
    app.use(
      prefix,
      sessionRoutes(
        sessions,
        services?.employees ?? null,
        config.origin,
        now,
        ui.appPage,
        services?.tasks,
      ),
    );
  }
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const malformed = err?.status === 400 || err?.status === 413;
    res.status(malformed ? 400 : 500).json({ error: malformed ? "invalid_request" : "internal_error" });
  };
  app.use(handleError);
  return app;
  function attemptKey(header?: string) {
    const entries = (header ?? "")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.startsWith(cookie + "="));
    const value = entries[0]?.slice(cookie.length + 1);
    return entries.length === 1 && value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : undefined;
  }
}

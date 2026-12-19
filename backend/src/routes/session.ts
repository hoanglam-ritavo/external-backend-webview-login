import express, { Router } from "express";
import type { RequestHandler } from "express";
import type { SessionStatus, DisplayProfile } from "../../../shared/contracts/session.js";
import type { Employees } from "../repositories/employees.js";
type SnapshotProfile = NonNullable<ReturnType<Employees["findById"]>>;
import type { Tasks } from "../repositories/tasks.js";
import { taskRoutes } from "./tasks.js";
import { authorize } from "../services/session/session-guard.js";
import { sessionCookies } from "../services/session/session-cookie.js";
import type { WebViewSessions } from "../services/session/session-service.js";
import type { LocalSession } from "../services/session/types.js";

export function displayIdentity({ name, email }: SnapshotProfile) {
  const at = email.indexOf("@");
  const local = Array.from(email.slice(0, at));
  return {
    name,
    maskedEmail: at > 0 ? (local.length > 1 ? local[0] : "") + "***" + email.slice(at) : "***",
  };
}

function status(session: LocalSession): SessionStatus {
  const { accessExpiresAt, expiresAt, lastRefreshedAt } = session;
  return { csrf: session.csrfToken, accessExpiresAt, expiresAt, lastRefreshedAt };
}

export function sessionRoutes(
  sessions: WebViewSessions,
  snapshots: Pick<Employees, "findById"> | null,
  origin: string,
  now: () => number,
  appPage: RequestHandler,
  tasks?: Tasks,
) {
  const simulation = snapshots === null;
  const cookies = sessionCookies(simulation);
  const api = simulation ? "/simulation" : "/api";
  const router = Router({ caseSensitive: true, strict: true });
  router.use((req, res, next) => {
    res.set("Referrer-Policy", "no-referrer");
    if (req.originalUrl.includes("?")) return void res.status(400).json({ error: "invalid_request" });
    if (req.method !== "GET" && req.get("Origin") !== origin)
      return void res.status(403).json({ error: "invalid_origin" });
    next();
  });
  router.get("/app", (req, res, next) => {
    if (simulation && !cookies.readPair(req)?.refresh) return void res.sendStatus(404);
    return appPage(req, res, next);
  });
  if (snapshots && tasks) {
    router.use(
      "/api/tasks",
      taskRoutes(tasks, (req, res) => {
        const session = authorize(req, res, sessions, cookies, req.method === "GET" ? "read" : "write");
        if (!session) return;
        if (!snapshots.findById(session.snapshotId)?.active) {
          sessions.revoke(session);
          cookies.clearPair(res);
          res.status(401).json({ error: "session_invalid" });
          return;
        }
        return session.snapshotId;
      }),
    );
  }
  router.use(api, express.json({ limit: "1kb" }), (req, res, next) => {
    if (
      req.method === "POST" &&
      (!req.is("application/json") ||
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        Object.keys(req.body).length)
    ) {
      res.status(400).json({ error: "invalid_request" });
      return;
    }
    next();
  });
  router.get(api + "/session", (req, res) => {
    const session = authorize(req, res, sessions, cookies, "bootstrap");
    if (session) res.json(status(session));
  });
  router.post(api + "/logout", (req, res) => {
    const session = authorize(req, res, sessions, cookies, "logout");
    if (!session) return;
    sessions.revoke(session);
    cookies.clearPair(res);
    res.json({ loggedOut: true });
  });
  router.post(api + "/refresh", protectedAction("refresh"));
  router.get(api + "/me", protectedAction("me"));
  router.get(api + "/private/example", protectedAction("private"));

  function protectedAction(action: "refresh" | "me" | "private"): express.RequestHandler {
    return (req, res) => {
      const session = authorize(req, res, sessions, cookies, action === "refresh" ? "refresh" : "read");
      if (!session) return;
      let employee: SnapshotProfile | undefined;
      try {
        employee = snapshots
          ? snapshots.findById(session.snapshotId)
          : {
              name: "Nhân viên mẫu",
              email: "demo@example.invalid",
              employee_id: "DEMO-001",
              department: "Phát triển sản phẩm",
              active: true,
              lastSyncedAt: new Date(session.createdAt).toISOString(),
            };
      } catch {
        return void res.status(503).json({ error: "temporarily_unavailable" });
      }
      if (!employee?.active) {
        sessions.revoke(session);
        return void res.status(401).json({ error: "session_invalid" });
      }
      if (action === "refresh") {
        const issued = sessions.rotate(session);
        cookies.setPair(res, issued, now());
        res.json(status(session));
      } else if (action === "me") {
        res.json({
          ...displayIdentity(employee),
          employee_id: employee.employee_id,
          department: employee.department,
          active: true,
          lastSyncedAt: employee.lastSyncedAt,
        } satisfies DisplayProfile);
      } else res.json({ message: "Bạn có quyền truy cập API riêng của X." });
    };
  }
  return router;
}

import request from "supertest";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rmdir } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

const host = "127.0.0.1";

function launch(cwd: string, port: number) {
  const args = ["--import", import.meta.resolve("tsx"), resolve("backend/src/server.ts"), "--dev"];
  const child = spawn(process.execPath, args, {
    cwd,
    windowsHide: true,
    timeout: 60000,
    env: {
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      TSX_DISABLE_CACHE: "1",
      NODE_ENV: "development",
      HOST: host,
      PORT: String(port),
      APP_BASE_URL: `http://10.0.1.1:${port}`,
      RITA_CLIENT_ID: "fictional-client",
      RITA_CLIENT_SECRET: "fictional-secret",
    },
  });
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk));
  const closed = once(child, "close");
  return { child, closed, stdout: () => out, stderr: () => err };
}

it("logs startup only for the listener that owns the port", async () => {
  // Use an empty working directory so the entry point cannot load the project's .env.
  const cwd = await mkdtemp(join(tmpdir(), "webview-startup-"));
  const reservation = createServer();
  try {
    reservation.listen(0, host);
    await once(reservation, "listening");
    const address = reservation.address();
    if (!address || typeof address === "string") throw Error("Expected a TCP listener");
    const { port } = address;
    const blocked = launch(cwd, port);
    const [exitCode] = await blocked.closed;
    expect(exitCode, blocked.stderr()).toBe(1);
    expect(blocked.stdout()).toBe("");
    expect(blocked.stderr()).toContain(`[ERROR] Port ${port} is already in use.`);
    expect(blocked.stderr()).not.toMatch(/started successfully|fictional-/);

    await new Promise<void>((done) => reservation.close(() => done()));
    const running = launch(cwd, port);
    try {
      await expect.poll(running.stderr, { timeout: 50000 }).toContain("[WARN] Check HOST");
      const health = `http://${host}:${port}/health`;
      expect(running.stdout()).toContain(`Listening      : ${host}:${port}`);
      expect(running.stdout()).toContain(health);
      const response = await fetch(health, { signal: AbortSignal.timeout(2000) });
      expect(await response.json()).toEqual({ ok: true });
      // Exercise the HTTP startup path with the real in-memory Vite output.
      const get = (path: string) =>
        request("http://" + host + ":" + port)
          .get(path)
          .set("Host", "10.0.1.1:" + port);
      const start = await get("/sso/mobile/start").set("X-Rita-WebView-Simulation", "1").expect(200);
      const message = JSON.parse(JSON.parse(start.text.match(/postMessage\((.+)\);/)![1]!));
      const cookie = (res: request.Response) =>
        res
          .get("Set-Cookie")!
          .map((row) => row.split(";")[0])
          .join("; ");
      expect(message.webViewMode).toBe("http_simulation");
      const legacy = await get("/sso/mobile/start").set("X-Rita-WebView-Request", "1").expect(200);
      const old = JSON.parse(JSON.parse(legacy.text.match(/postMessage\((.+)\);/)![1]!));
      expect(old.webViewMode).toBeUndefined();
      await get("/sso/mobile/callback?code=" + "b".repeat(32) + "&state=" + old.state)
        .set("Cookie", cookie(legacy))
        .expect(200)
        .expect(/chưa đăng nhập/);
      await expect.poll(running.stderr).toContain("No simulation signal");
      await expect.poll(running.stdout).toContain("CALLBACK_RECEIVED HTTP_LEGACY");
      const callback = await get(
        "/sso/mobile/callback?code=" + "a".repeat(32) + "&state=" + message.state,
      )
        .set("Cookie", cookie(start))
        .expect(303);
      await expect.poll(running.stdout).toContain("CALLBACK_RECEIVED HTTP_SIMULATION");
      for (const secret of [message.state, old.state, "a".repeat(32), "b".repeat(32), cookie(start)]) {
        expect(running.stdout() + running.stderr()).not.toContain(secret);
      }
      expect(callback.headers.location).toBe("/sso/mobile/app");
      const app = await get("/sso/mobile/app").set("Cookie", cookie(callback)).expect(200);
      expect(app.text).toContain('data-webview-mode="http_simulation"');
      const assets = [...app.text.matchAll(/"(\/sso\/mobile\/ui\/assets\/[A-Za-z0-9_-]+[.](js|css))"/g)];
      expect(assets.map((match) => match[2])).toEqual(expect.arrayContaining(["js", "css"]));
      for (const match of assets)
        await get(match[1]!)
          .expect("Content-Type", match[2] === "js" ? /javascript/ : /text\/css/)
          .expect(200);
    } finally {
      running.child.kill();
      await running.closed;
    }
    expect(running.stdout().match(/\[INFO\] External Backend started successfully/g)).toHaveLength(1);
    expect(running.stdout() + running.stderr()).not.toMatch(/fictional-|\[ERROR\]/);
  } finally {
    if (reservation.listening) await new Promise<void>((done) => reservation.close(() => done()));
    await rmdir(cwd);
  }
}, 125000);

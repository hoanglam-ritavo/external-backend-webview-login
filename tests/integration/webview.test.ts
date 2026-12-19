import { it, expect, vi, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import request, { type Response } from "supertest";
import { createHash } from "node:crypto";
import { createApp } from "../../backend/src/app.js";
import { initializeSchema } from "../../backend/src/database/schema.js";
import { Tasks } from "../../backend/src/repositories/tasks.js";
import { Employees } from "../../backend/src/repositories/employees.js";
import { config, user, other, rita, initial, scope } from "../fixtures/rita.js";
import { readConfig } from "../../backend/src/config/index.js";

function deferred() {
  let resolve!: (value: typeof user) => void;
  const promise = new Promise<typeof user>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}
const code = "e".repeat(32);
const prefix = "/sso/mobile";
const cookies = (response: Response) =>
  response
    .get("Set-Cookie")!
    .map((s) => s.split(";")[0])
    .join("; ");
const extract = (page: Response) => {
  const message = JSON.parse(JSON.parse(page.text.match(/postMessage\((.+)\);/)![1]!));
  return {
    message,
    cookie: cookies(page),
    launch: page.text.match(/setItem\("x.launch","([\w-]+)"\)/)?.[1] ?? "",
  };
};
const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});
function fixture() {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  initializeSchema(db);
  let time = initial;
  const now = () => time;
  const provider = rita(now);
  const employees = new Employees(db, now);
  const app = createApp(
    config,
    {
      exchange: provider.exchange,
      employees,
      tasks: new Tasks(db, now),
      assets: (_req, res) => {
        res.end();
      },
      appPage: (_req, res) => {
        res.send("React");
      },
    },
    now,
  );
  function call(path: string, cookie = "", launch = "", post = false) {
    const agent = request(app);
    return (post ? agent.post(prefix + path) : agent.get(prefix + path))
      .set("Host", "x.test")
      .set("X-Forwarded-Proto", "https")
      .set("Cookie", cookie)
      .set("X-WebView-Launch", launch);
  }
  const start = async (cookie = "") => extract(await call("/start", cookie).expect(200));
  const callback = (attempt: Awaited<ReturnType<typeof start>>) =>
    call("/callback?code=" + code + "&state=" + attempt.message.state, attempt.cookie);
  async function login(cookie = "") {
    const first = await start(cookie);
    const result = await callback(first).expect(303);
    const pair = cookies(result)
      .split("; ")
      .filter((item) => !item.includes("attempt"))
      .join("; ");
    const api = (path: string, token = pair, csrf?: string) => {
      const req = call("/api/" + path, token, first.launch, csrf !== undefined);
      return csrf === undefined
        ? req
        : req.set("Origin", config.origin).set("X-CSRF-Token", csrf).send({});
    };
    const session = await api("session").expect(200);
    return { first, pair, api, result, csrf: session.body.csrf as string };
  }
  return {
    db,
    app,
    call,
    start,
    callback,
    login,
    employees,
    provider,
    advance: (ms: number) => (time += ms),
  };
}
it("completes B → C → A → C → D, refresh and logout with no provider credentials exposed", async () => {
  const f = fixture();
  const { first, pair, result, api, csrf } = await f.login();
  expect(first.message).toMatchObject({
    type: "RITA_OAUTH_AUTHORIZE",
    client_id: "client",
    redirect_uri: config.callback,
    scope,
    response_type: "code",
    code_challenge_method: "S256",
  });
  expect(first.message.state).toMatch(/^[\w-]{43}$/);
  expect(result.headers.location).toBe(prefix + "/app");
  for (const cookie of result.get("Set-Cookie")!)
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  expect(f.provider.calls.map((c) => c.path)).toEqual([
    "/auth/oauth/token",
    "/auth/oauth/userinfo",
    "/auth/oauth/revoke",
  ]);
  const body = f.provider.calls[0]!.body;
  expect(body).toMatchObject({
    code,
    client_id: "client",
    client_secret: "fictional",
    redirect_uri: config.callback,
  });
  expect(createHash("sha256").update(body.code_verifier!).digest("base64url")).toBe(
    first.message.code_challenge,
  );
  expect(f.provider.calls[1]!.auth).toMatch(/^Bearer /);
  expect(f.provider.calls[2]!.body.token).toBe("provider-refresh");
  await f.call("/app", pair).expect(200, "React");
  const me = await api("me").expect(200);
  expect(me.body).toMatchObject({
    name: user.name,
    employee_id: user.employee_id,
    maskedEmail: "a***@example.test",
  });
  expect(me.text + result.text + JSON.stringify(first)).not.toMatch(
    /fictional|provider-refresh|an@example|access_token/,
  );
  await api("private/example").expect(200);
  f.advance(901000);
  await api("me").expect(401, { error: "access_expired" });
  const rotated = cookies(await api("refresh", pair, csrf).expect(200));
  expect(rotated).not.toEqual(pair);
  await api("me", rotated).expect(200);
  await api("logout", rotated, csrf).expect(200);
  await api("session", rotated).expect(401);
});
it("protects personal task writes and isolates data across accounts and sessions", async () => {
  const f = fixture();
  f.provider.state.user.position = { text: "  Logistics  ", ids_path: "1/2" };
  const a = await f.login();
  expect((await a.api("me")).body.department).toBe("Logistics");
  function write(
    auth: typeof a,
    method: "post" | "patch" | "delete",
    id = "",
    csrf = auth.csrf,
    origin = config.origin,
  ) {
    const client = request(f.app);
    return client[method]("/sso/mobile/api/tasks" + id)
      .set("Host", "x.test")
      .set("X-Forwarded-Proto", "https")
      .set("Cookie", auth.pair)
      .set("X-WebView-Launch", auth.first.launch)
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf);
  }
  await write(a, "post", "", "wrong").send({ title: "Test" }).expect(403);
  await write(a, "post", "", a.csrf, "https://other.test").send({ title: "Test" }).expect(403);
  await f.call("/api/tasks", a.pair).expect(401);
  for (const body of [
    { title: "  " },
    { title: "a".repeat(151) },
    { title: "Hi", description: "a".repeat(2001) },
    { title: "Hi", snapshotId: "user" },
  ])
    await write(a, "post").send(body).expect(400);
  const first = await write(a, "post").send({ title: " First ", description: "Notes" }).expect(201);
  expect(first.body.title).toBe("First");
  expect(first.body.snapshotId).toBeUndefined();
  const path = "/" + first.body.id;
  f.advance(1000);
  await write(a, "post").send({ title: "Second" }).expect(201);
  expect((await a.api("tasks")).body[0].title).toBe("Second");
  f.advance(1000);
  await write(a, "patch", path).send({}).expect(400);
  await write(a, "patch", path).send({ completed: "true" }).expect(400);
  const done = await write(a, "patch", path).send({ completed: true }).expect(200);
  expect(done.body).toMatchObject({
    completed: true,
    description: "Notes",
    completedAt: expect.any(String),
  });
  await write(a, "patch", path).send({ title: "New", completed: false, description: null }).expect(200);
  expect((await a.api("tasks" + path)).body).toMatchObject({
    title: "New",
    completed: false,
    completedAt: null,
    description: null,
  });
  f.provider.state.user = other;
  f.provider.state.claims.sub = other._id;
  const b = await f.login();
  await b.api("tasks").expect(200, []);
  await b.api("tasks" + path).expect(404);
  await write(b, "patch", path).send({ title: "Wrong owner" }).expect(404);
  await write(b, "delete", path).send({}).expect(404);
  f.provider.state.user = user;
  f.provider.state.claims.sub = user._id;
  const again = await f.login(a.pair);
  await a.api("tasks").expect(401);
  expect((await again.api("tasks")).body[0].title).toBe("New");
  await write(again, "delete", path).send({}).expect(200);
  await again.api("tasks" + path).expect(404);
  f.advance(901000);
  await write(again, "post").send({ title: "Expired" }).expect(401, { error: "access_expired" });
});
it("rejects tampering, expired attempts and repeated callbacks", async () => {
  const f = fixture();
  const a = await f.start();
  await f.callback({ ...a, cookie: "" }).expect(400);
  await f.callback({ ...a, message: { state: "z".repeat(43) } }).expect(400);
  await f.callback(a).expect(303);
  await f.callback(a).expect(400);
  const b = await f.start();
  f.advance(600000);
  await f.callback(b).expect(400);
  expect(f.provider.exchange).toHaveBeenCalledTimes(1);
});
it("requires launch, origin and CSRF and revokes on replay", async () => {
  const f = fixture();
  const { api, pair, csrf, first } = await f.login();
  await f.call("/api/me", pair).expect(401);
  await f.call("/api/logout", pair, first.launch, true).send({}).expect(403);
  await api("refresh", pair, "incorrect").expect(403);
  const rotated = cookies(await api("refresh", pair, csrf).expect(200));
  await api("refresh", pair, csrf).expect(401);
  await api("me", rotated).expect(401);
});
it("enforces absolute lifetime and inactive snapshots", async () => {
  const f = fixture();
  const a = await f.login();
  f.advance(28800000);
  await a.api("refresh", a.pair, a.csrf).expect(401);
  const b = await f.login();
  f.db.exec("UPDATE employee_snapshots SET active=0");
  await b.api("me").expect(401);
});
it("drops RAM sessions across process instances", async () => {
  const first = await fixture().login();
  const restarted = fixture();
  await restarted.call("/api/me", first.pair, first.first.launch).expect(401);
});
it("replaces the account on a shared WebView", async () => {
  const f = fixture();
  const a = await f.login();
  f.provider.state.user = other;
  f.provider.state.claims.sub = other._id;
  const b = await f.login(a.pair);
  await a.api("me").expect(401);
  await a.api("me", b.pair).expect(401);
  expect((await b.api("me")).body.name).toBe(other.name);
});
it("discards an in-flight callback superseded by a new start", async () => {
  const f = fixture();
  const a = await f.start();
  const pending = deferred();
  f.provider.exchange.mockReturnValueOnce(pending.promise);
  const late = f.callback(a).then((r) => r);
  await vi.waitFor(() => expect(f.provider.exchange).toHaveBeenCalledOnce());
  const b = await f.start(a.cookie);
  pending.resolve(user);
  const result = await late;
  expect(result.headers["set-cookie"]).toBeUndefined();
  expect(result.status).toBe(400);
  await f.callback(b).expect(303);
});
it.each(["sync", "revoke"])("hides profile and issues no session on %s failure", async (reason) => {
  const f = fixture();
  if (reason === "sync")
    vi.spyOn(f.employees, "sync").mockImplementation(() => {
      throw Error("disk");
    });
  else f.provider.state.fail = "/auth/oauth/revoke";
  const res = await f.callback(await f.start()).expect(200);
  expect(res.text).toContain(reason === "sync" ? "Chưa thể đồng bộ" : "Chưa xác nhận");
  expect(res.text).not.toContain(user.name);
  expect(cookies(res)).not.toContain("wv_access");
});
it("never injects HTML from client id into the bridge", async () => {
  const app = createApp(readConfig({ RITA_CLIENT_ID: "demo</script><script>evil()" }));
  const res = await request(app)
    .get(prefix + "/start")
    .set("Host", "localhost:3004")
    .expect(200);
  expect(res.text).not.toContain("</script><script>");
  expect(extract(res).message.client_id).toBe("demo</script><script>evil()");
  expect(res.headers["cache-control"]).toContain("no-store");
  expect(res.headers["content-security-policy"]).toContain("nonce-");
});
it("supports LAN simulation only and checks host", async () => {
  const host = "172.16.6.50:3004";
  const app = createApp(readConfig({ APP_BASE_URL: "http://" + host, RITA_CLIENT_ID: "client" }));
  const get = (p: string) =>
    request(app)
      .get(prefix + p)
      .set("Host", host);
  await get("/start").set("Host", "wrong.test").expect(404);
  const a = extract(await get("/start").expect(200));
  const response = await get("/callback?code=" + code + "&state=" + a.message.state)
    .set("Cookie", a.cookie)
    .expect(200);
  expect(response.text).toContain("Đã kết nối với Project X");
  expect(response.text).toContain("chưa đăng nhập");
  expect(response.text).not.toMatch(/\(001\)|<script|src=|Đăng nhập thành công/);
  expect(cookies(response)).not.toContain("wv_access");
  await get("/app").expect(404);
});

it("keeps the HTTP demo isolated, bound to one launch and compatible with receipt-only clients", async () => {
  const host = "172.16.6.50:3004";
  const config = readConfig({ APP_BASE_URL: "http://" + host, RITA_CLIENT_ID: "test" });
  let now = Date.now();
  const app = createApp(config, undefined, () => now, {
    assets: (_req, _res, next) => next(),
    appPage: (_req, res) => {
      res.send("demo");
    },
  });
  const get = (p: string) =>
    request(app)
      .get(prefix + p)
      .set("Host", host);
  const start = () => get("/start").set("X-Rita-WebView-Simulation", "1");
  const callback = (state: string) => get("/callback?code=" + code + "&state=" + state);
  const old = extract(await get("/start").expect(200));
  expect(old.message.webViewMode).toBeUndefined();
  await callback(old.message.state).set("Cookie", old.cookie).expect(200);
  const a = extract(await start().expect(200));
  expect(a.message.webViewMode).toBe("http_simulation");
  await callback(a.message.state).expect(400);
  await callback("z".repeat(43)).set("Cookie", a.cookie).expect(400);
  const response = await callback(a.message.state).set("Cookie", a.cookie).expect(303);
  expect(response.headers.location).toBe(prefix + "/app");
  await callback(a.message.state).set("Cookie", a.cookie).expect(400);
  let pair = cookies(response);
  expect(pair).toContain("external_x.demo_refresh");
  expect(pair).not.toContain("__Host-");
  const read = (name: string) =>
    get("/simulation/" + name)
      .set("Cookie", pair)
      .set("X-WebView-Launch", a.launch);
  await get("/app").set("Cookie", pair).expect(200);
  await get("/api/me").set("Cookie", pair).expect(404);
  await get("/simulation/me").set("Cookie", pair).expect(401);
  const { body } = await read("session").expect(200);
  expect((await read("me").expect(200)).body.employee_id).toBe("DEMO-001");
  await read("private/example").expect(200);
  const post = (p: string, csrf: string) =>
    request(app)
      .post(prefix + "/simulation/" + p)
      .set("Host", host)
      .set("Origin", config.origin)
      .set("Cookie", pair)
      .set("X-WebView-Launch", a.launch)
      .set("X-CSRF-Token", csrf)
      .send({});
  await post("refresh", "denied").expect(403);
  now += config.session.accessMs + 1;
  await read("me").expect(401);
  const refreshed = await post("refresh", body.csrf).expect(200);
  pair = cookies(refreshed);
  await read("me").expect(200);
  await read("tasks").expect(404);
  await post("logout", refreshed.body.csrf).expect(200);
  await read("session").expect(401);
  const next = extract(await start().expect(200));
  pair = cookies(await callback(next.message.state).set("Cookie", next.cookie).expect(303));
  await start().set("Cookie", pair).expect(200);
  await read("session").set("X-WebView-Launch", next.launch).expect(401);
});

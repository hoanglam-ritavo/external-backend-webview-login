import { expect, it, vi } from "vitest";
import { readFileSync, existsSync, writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve as resolvePath } from "node:path";
import { prepareHttps } from "../../scripts/prepare-https.js";
import { apiOrigin, localHttpsConfig } from "../../backend/src/config/local-https.js";
import { parseEnv } from "node:util";
import { checkHttps } from "../../scripts/check-https.js";
import { readConfig } from "../../backend/src/config/index.js";

const config = readConfig({
  NODE_ENV: "development",
  APP_BASE_URL: "https://project.test",
  RITA_API_URL: "http://127.0.0.1:4000",
  RITA_CLIENT_ID: "client",
  RITA_CLIENT_SECRET: "fictional-secret",
  TRUST_LOOPBACK_PROXY: "true",
});
const api = "https://id.test";
const ip = "192.168.1.22";
const resolve = async () => [ip];
async function reply(url: URL) {
  switch (url.pathname) {
    case "/.well-known/jwks.json":
      return {
        type: "application/json",
        body: JSON.stringify({ keys: [{ kty: "RSA", kid: "id", n: "n", e: "e" }] }),
      };
    case "/sso/mobile/app":
      return {
        type: "text/html",
        body: '<div id="root"></div><script src="/sso/mobile/ui/assets/main-a.js"></script><link href="/sso/mobile/ui/assets/main-b.css">',
      };
    case "/sso/mobile/ui/assets/main-a.js":
      return { type: "text/javascript", body: "export {}" };
    case "/sso/mobile/ui/assets/main-b.css":
      return { type: "text/css", body: "body{}" };
    default:
      throw Error("Unexpected request");
  }
}

it("checks the example environment and Caddy routes with fictional credentials and no network", async () => {
  const sample = parseEnv(readFileSync(".env.https.example", "utf8"));
  const dev = readConfig({ ...sample, RITA_CLIENT_ID: "fixture", RITA_CLIENT_SECRET: "fictional" });
  const caddy = readFileSync("Caddyfile.example", "utf8");
  const result = await checkHttps(dev, apiOrigin, ip, resolve, reply);
  for (const origin of [apiOrigin, dev.origin]) expect(caddy).toContain(origin + " {");
  for (const path of [result.start, result.callback]) expect(caddy).toContain(new URL(path).pathname);
  for (const fragment of [
    "forward_local 4000",
    "forward_local 3004",
    "X-Forwarded-Proto https",
    "/sso/mobile/app",
    "/sso/mobile/api/*",
    "/sso/mobile/ui/assets/*",
  ])
    expect(caddy).toContain(fragment);
});

it.each([
  ["/.well-known/jwks.json", "HTTP 502", /JWKS .*proxy upstream/],
  ["/sso/mobile/app", "HTTP 404", /Frontend .*proxy routes/],
  ["/sso/mobile/ui/assets/main-a.js", "HTTP 403", /JS .*proxy routes/],
  ["/sso/mobile/ui/assets/main-b.css", "HTTP 404", /CSS .*proxy routes/],
])("reports the failing stage for %s", async (path, message, expected) => {
  await expect(
    checkHttps(config, api, ip, resolve, async (url) => {
      if (url.pathname === path) throw Error(message);
      return reply(url);
    }),
  ).rejects.toThrow(expected);
});

it("checks both trusted origins and static assets without creating a login attempt", async () => {
  const fetchPage = vi.fn(reply);
  expect(await checkHttps(config, api, ip, resolve, fetchPage)).toEqual({
    start: "https://project.test/sso/mobile/start",
    callback: "https://project.test/sso/mobile/callback",
  });
  expect(fetchPage.mock.calls.map(([url]) => url.href)).toEqual([
    api + "/.well-known/jwks.json",
    config.origin + "/sso/mobile/app",
    config.origin + "/sso/mobile/ui/assets/main-a.js",
    config.origin + "/sso/mobile/ui/assets/main-b.css",
  ]);
});
it("rejects mismatched DNS, insecure origins and shared hosts before any HTTP request", async () => {
  const fetchPage = vi.fn(reply);
  for (const value of [api, "http://id.test", config.origin, api + "/api"]) {
    await expect(
      checkHttps(config, value, ip, async () => [ip, "10.1.2.3"], fetchPage),
    ).rejects.toThrow();
  }
  await expect(
    checkHttps({ ...config, trustProxy: false }, api, ip, resolve, fetchPage),
  ).rejects.toThrow();
  expect(fetchPage).not.toHaveBeenCalled();
});
it("does not expose raw TLS failures or follow supplied asset URLs", async () => {
  const fail = async () => {
    throw Object.assign(Error("fictional-secret"), { code: "CERT_HAS_EXPIRED" });
  };
  await expect(checkHttps(config, api, ip, resolve, fail)).rejects.toThrow(
    /^JWKS id\.test\/\.well-known\/jwks\.json failed \(CERT_HAS_EXPIRED\)\. Check TLS certificate/,
  );
  const external = vi.fn(async (url: URL) =>
    url.pathname === "/sso/mobile/app"
      ? {
          type: "text/html",
          body: '<div id="root"></div><script src="https://other.test/a.js"></script>',
        }
      : reply(url),
  );
  await expect(checkHttps(config, api, ip, resolve, external)).rejects.toThrow(/Missing built/);
  expect(external).toHaveBeenCalledTimes(2);
});

function isolatedDirectory(onTestFinished: (cleanup: () => void) => void) {
  const dir = mkdtempSync(join(tmpdir(), "x-https-test-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, ".https-dev");
}

it.for([true, false])(
  "prepares a separate proxy and WebView profile (internal CA %s)",
  async (internal, { onTestFinished }) => {
    const dir = isolatedDirectory(onTestFinished);
    const args = [ip, "192.168.1.0/24", ...(internal ? ["--internal-ca"] : [])];
    prepareHttps(args, dir);
    const file = (name: string) => readFileSync(join(dir, name), "utf8");
    const caddy = file("Caddyfile");
    expect(caddy).toContain("bind " + ip);
    expect(caddy).toContain("not remote_ip 192.168.1.0/24");
    expect(caddy).toContain("output discard");
    expect(caddy).not.toContain("/simulation/");
    expect(caddy.match(/tls internal/g)?.length ?? 0).toBe(internal ? 2 : 0);
    if (internal) {
      expect(caddy).toContain("skip_install_trust");
      expect(caddy).toContain("auto_https disable_redirects");
      expect(caddy).toContain("storage file_system");
      expect(caddy).not.toContain("C:/certs");
    } else {
      expect(caddy).toContain("auto_https off");
      expect(caddy).toContain("tls C:/certs/");
    }
    const mobile = parseEnv(file("mobile.env.example"));
    expect(mobile).toEqual({
      EXPO_PUBLIC_RITA_BUILD_PROFILE: "development",
      EXPO_PUBLIC_API_BASE_URL: apiOrigin + "/",
    });
    expect(parseEnv(file("backend.env.example")).TRUSTED_PROXY_CIDRS).toBe("127.0.0.1/32");
    expect(() => localHttpsConfig(dir)).toThrow(/RITA_CLIENT_ID/);
    const env = file("x.env")
      .replace("replace-with-registered-client-id", "fixture")
      .replace("RITA_CLIENT_SECRET=", "RITA_CLIENT_SECRET=fictional");
    writeFileSync(join(dir, "x.env"), env);
    expect(() => prepareHttps(args, dir)).toThrow(/EEXIST/);
    expect(file("x.env")).toBe(env);
    const local = localHttpsConfig(dir);
    expect(local.dbPath).toBe(resolvePath(".https-dev/snapshots.sqlite"));
    for (const origin of [apiOrigin, local.origin]) {
      expect(caddy).toContain(origin + " {");
      expect(file("dns.txt")).toContain(ip + " " + new URL(origin).hostname + "\n");
    }
    const urls = await checkHttps(local, apiOrigin, ip, resolve, reply);
    expect(urls.callback).toBe("https://example-dev.ritavo.test/sso/mobile/callback");
    expect(urls.start).toBe("https://example-dev.ritavo.test/sso/mobile/start");
    for (const bad of [
      env.replace(local.origin, "http://localhost:3004"),
      env.replace(local.origin, "https://different.test"),
      env.replace("HOST=127.0.0.1", "HOST=0.0.0.0"),
      env.replace("TRUST_LOOPBACK_PROXY=true", "TRUST_LOOPBACK_PROXY=false"),
      env.replace("NODE_ENV=development", "NODE_ENV=production"),
      env.replace("NODE_ENV=development", ""),
      env.replace("./.https-dev/snapshots.sqlite", "./data/shared.sqlite"),
      env.replace("http://127.0.0.1:4000", "http://192.168.1.22:4000"),
      env.replace("SECRET=fictional", "SECRET="),
    ]) {
      writeFileSync(join(dir, "x.env"), bad);
      expect(() => localHttpsConfig(dir)).toThrow();
    }
  },
);

it("rejects public addresses, invalid CIDRs and unsafe arguments before creating files", ({
  onTestFinished,
}) => {
  const dir = isolatedDirectory(onTestFinished);
  for (const args of [
    [],
    ["8.8.8.8", "8.8.8.0/24"],
    ["127.0.0.1", "127.0.0.0/8"],
    [ip, "192.168.0.0/24"],
    [ip, "192.168.1.1/24"],
    [ip, "0.0.0.0/0"],
    ["10.0.1.255", "10.0.1.0/24"],
    [ip, "192.168.1.0/24\nother"],
    [ip, "192.168.1.0/24", "--invalid"],
  ])
    expect(() => prepareHttps(args, dir)).toThrow();
  expect(existsSync(dir)).toBe(false);
  expect(() => localHttpsConfig(dir)).toThrow(/Missing local HTTPS/);
});

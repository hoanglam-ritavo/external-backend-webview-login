import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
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
  const apiOrigin = "https://id-dev.ritavo.test";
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

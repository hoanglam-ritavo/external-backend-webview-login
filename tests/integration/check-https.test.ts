import { expect, it, vi } from "vitest";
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
        body: '<script src="/sso/mobile/ui/assets/main-a.js"></script><link href="/sso/mobile/ui/assets/main-b.css">',
      };
    case "/sso/mobile/ui/assets/main-a.js":
      return { type: "text/javascript", body: "export {}" };
    case "/sso/mobile/ui/assets/main-b.css":
      return { type: "text/css", body: "body{}" };
    default:
      throw Error("Unexpected request");
  }
}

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
    /^id\.test\/\.well-known\/jwks\.json failed \(CERT_HAS_EXPIRED\)$/,
  );
  const external = vi.fn(async (url: URL) =>
    url.pathname === "/sso/mobile/app"
      ? { type: "text/html", body: '<script src="https://other.test/a.js"></script>' }
      : reply(url),
  );
  await expect(checkHttps(config, api, ip, resolve, external)).rejects.toThrow(/Missing built/);
  expect(external).toHaveBeenCalledTimes(2);
});

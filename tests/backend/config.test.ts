import { expect, it } from "vitest";
import { listenFailure, readConfig, startup } from "../../backend/src/config/index.js";
const env = {
  NODE_ENV: "development",
  RITA_CLIENT_ID: "client",
  RITA_CLIENT_SECRET: "private",
  RITA_API_URL: "https://id.test/api/",
};
it.each([
  "https://x.test:3004",
  "https://x.test:0443",
  " https://x.test",
  "http://8.8.8.8",
  "http://127.1",
  "http://user@localhost",
  "http://172.32.0.1",
  "https://x.test/login",
  "https://x.test?q=1",
  "http://192.168.1.1:0",
  "https://x.test#test",
])("rejects origin %s", (APP_BASE_URL) => {
  expect(() => readConfig({ ...env, APP_BASE_URL })).toThrow();
});
it.each(["localhost:3004", "127.0.0.1", "[::1]:3004", "192.168.10.1:9090", "172.16.0.1", "10.1.1.1"])(
  "admits HTTP only in development %s",
  (host) => {
    const APP_BASE_URL = "http://" + host;
    expect(readConfig({ ...env, APP_BASE_URL }).provider.base).toBe("https://id.test/api");
    for (const invalid of [
      { NODE_ENV: undefined },
      { NODE_ENV: "preview" },
      { RITA_CLIENT_SECRET: "" },
      { RITA_API_URL: "http://192.168.1.2:4000" },
    ])
      expect(() => readConfig({ ...env, APP_BASE_URL, ...invalid })).toThrow();
    expect(() => readConfig({ ...env, NODE_ENV: "production", APP_BASE_URL })).toThrow();
  },
);
it("fails closed on invalid fields and secret configuration", () => {
  const https = { ...env, APP_BASE_URL: "https://x.test:443/" };
  expect(readConfig(https).provider?.base).toBe("https://id.test/api");
  for (const change of [
    { PORT: "0" },
    { WEBVIEW_ACCESS_TOKEN_TTL_SECONDS: "28800" },
    { RITA_CLIENT_ID: "" },
    { RITA_CLIENT_SECRET: " " },
    { RITA_API_URL: "http://10.1.2.3:4000" },
  ])
    expect(() => readConfig({ ...https, ...change })).toThrow();
});

const lanConfig = readConfig({ ...env, HOST: "0.0.0.0", APP_BASE_URL: "http://10.0.1.1:3004" });
it("separates the actual listener from the configured WebView URLs", () => {
  const { info, warnings } = startup(lanConfig, { address: "127.0.0.1", port: 3003 });
  expect(info).toContain("Environment    : development");
  expect(info).toContain("Mode           : HTTP Development");
  expect(info).toContain("Listening      : 127.0.0.1:3003");
  expect(info).toContain("Health Check   : http://127.0.0.1:3003/health");
  expect(info).toContain("App Base URL   : http://10.0.1.1:3004");
  expect(info).toContain("WebView Start  : http://10.0.1.1:3004/sso/mobile/start");
  expect(info).toContain("Redirect URI   : http://10.0.1.1:3004/sso/mobile/callback");
  expect(warnings.join("\n")).toContain("Check PORT");
  expect(warnings.join("\n")).toContain("Check HOST");
});

it.each([
  ["0.0.0.0", "0.0.0.0", "127.0.0.1"],
  ["10.0.1.1", "10.0.1.1", "10.0.1.1"],
  ["::", "[::]", "[::1]"],
])("uses a concrete health address for %s", (address, listener, health) => {
  const { info, warnings } = startup(lanConfig, { address, port: 3004 });
  expect(info).toContain(`Listening      : ${listener}:3004`);
  expect(info).toContain(`Health Check   : http://${health}:3004/health`);
  expect(warnings).toEqual([]);
});

it("warns about phone loopback and formats IPv6 addresses", () => {
  const address = { address: "::1", port: 3004 };
  const { info, warnings } = startup(readConfig(env), address);
  expect(info).toContain("Listening      : [::1]:3004");
  expect(info).toContain("http://[::1]:3004/health");
  expect(warnings).toEqual(["Loopback on a phone refers to the phone itself."]);
  expect(startup(lanConfig, address).warnings.join(" ")).toContain("Check HOST");
});

it("keeps HTTPS public URLs separate from the HTTP proxy target and omits credentials", () => {
  const https = {
    ...env,
    NODE_ENV: "production",
    APP_BASE_URL: "https://x.test",
    RITA_CLIENT_ID: "fictional-client-id",
    RITA_CLIENT_SECRET: "fictional-client-secret",
  };
  const listener = { address: "127.0.0.1", port: 3004 };
  const { info, warnings } = startup(readConfig({ ...https, TRUST_LOOPBACK_PROXY: "true" }), listener);
  expect(info).toContain("Environment    : production");
  expect(info).toContain("Mode           : HTTPS Phase 3");
  expect(info).toContain("http://127.0.0.1:3004/health");
  expect(info).toContain("https://x.test/sso/mobile/callback");
  expect(info).not.toMatch(/fictional-client|id\.test/);
  expect(warnings).toEqual([]);
  expect(startup(readConfig(https), listener).warnings).toEqual([
    expect.stringContaining("TRUST_LOOPBACK_PROXY"),
  ]);
});

it.each([
  ["EADDRNOTAVAIL", "HOST address is unavailable"],
  ["EACCES", "Permission denied"],
  ["untrusted-error-code", "Could not open the network listener"],
])("reports a controlled listener failure for %s", (code, reason) => {
  const message = listenFailure(code, 3004);
  expect(message).toContain(reason);
  expect(message).not.toContain(code);
});

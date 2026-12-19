import { lookup } from "node:dns/promises";
import { existsSync } from "node:fs";
import { get } from "node:https";
import { isIPv4 } from "node:net";
import { readConfig, type Config } from "../backend/src/config/index.js";

type Reply = { type: string; body: string };
type Probe = (url: URL, ip: string) => Promise<Reply>;

export const probe: Probe = (url, ip) =>
  new Promise((resolve, reject) => {
    // Connect only to the pre-checked address, retaining the public SNI and Host.
    const req = get(
      {
        hostname: ip,
        port: url.port || 443,
        servername: url.hostname,
        headers: { Host: url.host },
        path: url.pathname,
        agent: false,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(6000),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error("HTTP " + res.statusCode));
          return;
        }
        res.setEncoding("utf8");
        let body = "";
        res.on("error", reject);
        res.on("data", (part: string) => {
          body += part;
          if (body.length > 2_000_000) res.destroy(Error("Response too large"));
        });
        res.on("end", () => resolve({ type: res.headers["content-type"] ?? "", body }));
      },
    );
    req.on("error", reject);
  });

const addresses = async (host: string) =>
  (await lookup(host, { all: true })).map((entry) => entry.address);

export async function checkHttps(
  config: Config,
  api: string,
  ip: string,
  resolve = addresses,
  fetchPage = probe,
) {
  if (!isIPv4(ip) || !/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip))
    throw Error("Expected a private IPv4 proxy address");
  if (
    !config.dev ||
    !config.secure ||
    !config.trustProxy ||
    config.host !== "127.0.0.1" ||
    config.port !== 3004 ||
    config.provider?.base !== "http://127.0.0.1:4000"
  )
    throw Error("Check X development settings against .env.https.example");
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(api))
    throw Error("Provide the HTTPS Rita API origin without a path");
  const id = new URL(api);
  const app = new URL(config.origin);
  if (
    id.hostname === app.hostname ||
    [id, app].some((url) => !/^[a-z0-9.-]+\.[a-z]+$/i.test(url.hostname))
  )
    throw Error("Use separate DNS names for Rita ID and X");
  for (const url of [id, app]) {
    const ips = await resolve(url.hostname).catch(() => []);
    if (!ips.length || ips.some((value) => value !== ip))
      throw Error("Check LAN DNS for " + url.hostname);
  }
  async function read(url: URL, stage: string) {
    try {
      return await fetchPage(url, ip);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code ?? "";
      const status = error instanceof Error && /^HTTP \d{3}$/.test(error.message) ? error.message : "";
      let hint = "Check the proxy listener and LAN connectivity";
      if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) {
        hint = "Check TLS certificate trust, hostname and expiry";
      } else if (status) {
        hint =
          status === "HTTP 502" || status === "HTTP 503"
            ? "Check proxy upstream and service port"
            : "Check proxy routes, Host and X-Forwarded-Proto";
      }
      const detail = status || (/^[A-Z0-9_]{1,64}$/.test(code) ? code : "connection");
      throw Error(stage + " " + url.hostname + url.pathname + " failed (" + detail + "). " + hint, {
        cause: error,
      });
    }
  }
  const jwks = await read(new URL("/.well-known/jwks.json", id), "JWKS");
  let valid = false;
  try {
    const keys = JSON.parse(jwks.body).keys;
    valid = Array.isArray(keys) && keys.some((k) => k?.kty === "RSA" && k.kid && k.n && k.e);
  } catch {
    /* Never print the response. */
  }
  if (!valid) throw Error("Check the Rita API origin, proxy path and JWKS");
  const page = await read(new URL("/sso/mobile/app", app), "Frontend");
  if (
    !page.type.startsWith("text/html") ||
    !page.body.includes('id="root"') ||
    page.body.includes("http_simulation")
  )
    throw Error("Expected the HTTPS project page");
  for (const extension of ["js", "css"]) {
    const path = [...page.body.matchAll(/(?:src|href)="(\/sso\/mobile\/ui\/assets\/[\w.-]+)"/g)]
      .map((match) => match[1]!)
      .find((file) => file.endsWith("." + extension));
    if (!path) throw Error("Missing built " + extension + " asset. Check the X build and start command");
    const asset = await read(new URL(path, app), extension.toUpperCase());
    const expected = extension === "js" ? /^(application|text)\/javascript\b/ : /^text\/css\b/;
    if (!asset.body || !expected.test(asset.type))
      throw Error("Check proxy asset routing for " + extension);
  }
  return { start: config.origin + "/sso/mobile/start", callback: config.callback };
}

if (import.meta.main) {
  try {
    if (existsSync(".env")) process.loadEnvFile(".env");
    const result = await checkHttps(
      readConfig(process.env),
      process.argv[2] ?? "",
      process.argv[3] ?? "",
    );
    console.log("LAN DNS, TLS, Rita JWKS and X frontend OK on this computer.");
    console.log("Register callback", result.callback);
    console.log("Then save start", result.start);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "HTTPS check failed");
    process.exitCode = 1;
  }
}

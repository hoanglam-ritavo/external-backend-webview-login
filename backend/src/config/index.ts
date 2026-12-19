import { resolve } from "node:path";
import { isIPv4, type AddressInfo } from "node:net";
import { z } from "zod";

const seconds = z.coerce.number().int().positive().max(86400);
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production"]).default("development"),
  HOST: z
    .string()
    .trim()
    .min(1)
    .regex(/^[a-zA-Z0-9.:-]+$/)
    .default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3004),
  APP_BASE_URL: z.url().default("http://localhost:3004"),
  RITA_CLIENT_ID: z
    .string()
    .regex(/^[!-~]{1,256}$/)
    .refine((s) => !s.startsWith("replace-with-")),
  RITA_CLIENT_SECRET: z.string().optional(),
  RITA_API_URL: z.url().optional(),
  WEBVIEW_SNAPSHOT_DB_PATH: z.string().trim().min(1).default("./data/webview-snapshots.sqlite"),
  WEBVIEW_ACCESS_TOKEN_TTL_SECONDS: seconds.default(900),
  WEBVIEW_REFRESH_TOKEN_TTL_SECONDS: seconds.default(28800),
  WEBVIEW_MAX_SESSION_ENTRIES: z.coerce.number().int().min(1).max(100000).default(1000),
  TRUST_LOOPBACK_PROXY: z.enum(["true", "false"]).default("false"),
});
export interface WebViewSessionSettings {
  accessMs: number;
  refreshMs: number;
  capacity: number;
}
function local(host: string) {
  return ["127.0.0.1", "localhost", "[::1]"].includes(host);
}
function lan(host: string) {
  return isIPv4(host) && /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(host);
}
export function readConfig(raw: NodeJS.ProcessEnv) {
  for (const name of ["APP_BASE_URL", "RITA_API_URL"]) {
    const value = raw[name];
    if (value !== undefined && /[\s\\]/u.test(value)) throw Error("Check environment fields: " + name);
  }
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success)
    throw Error(
      "Check environment fields: " + parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  const v = parsed.data;
  const origin = new URL(v.APP_BASE_URL);
  const secure = origin.protocol === "https:";
  const dev = v.NODE_ENV === "development";
  if (
    !/^https?:\/\/[^\s\\?#@/%]+\/?$/i.test(v.APP_BASE_URL) ||
    origin.origin.length + 20 > 2048 ||
    (secure
      ? !!origin.port || !/^https:\/\/(\[[\da-f:.]+\]|[^/:@%[\]?#]+)(?::443)?\/?$/i.test(v.APP_BASE_URL)
      : !dev ||
        origin.protocol !== "http:" ||
        (!local(origin.hostname) && !lan(origin.hostname)) ||
        !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]|[\d.]+)(?::[1-9]\d{0,4})?\/?$/i.test(
          v.APP_BASE_URL,
        ) ||
        ![origin.host, origin.hostname + ":80"].includes(
          v.APP_BASE_URL.slice(7).replace(/\/$/, "").toLowerCase(),
        ))
  )
    throw Error("Invalid APP_BASE_URL. Use HTTPS on 443 or development loopback / private IPv4 HTTP.");
  const api = v.RITA_API_URL?.replace(/\/+$/, "");
  if (secure && (!api || !v.RITA_CLIENT_SECRET?.trim()))
    throw Error("HTTPS requires RITA_API_URL and RITA_CLIENT_SECRET.");
  if (api) {
    const url = new URL(api);
    if (
      !/^https?:\/\/[^/]+/i.test(api) ||
      /[\s\\?#]/.test(api) ||
      api.split("/")[2]?.includes("@") ||
      (url.protocol !== "https:" &&
        !(dev && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::[1-9]\d{0,4})?(\/|$)/i.test(api)))
    )
      throw Error("Invalid RITA_API_URL. Use HTTPS or development loopback.");
  }
  const session: WebViewSessionSettings = {
    accessMs: v.WEBVIEW_ACCESS_TOKEN_TTL_SECONDS * 1000,
    refreshMs: v.WEBVIEW_REFRESH_TOKEN_TTL_SECONDS * 1000,
    capacity: v.WEBVIEW_MAX_SESSION_ENTRIES,
  };
  if (session.accessMs >= session.refreshMs)
    throw Error("Access lifetime must be shorter than refresh lifetime.");
  return {
    dev,
    secure,
    host: v.HOST,
    port: v.PORT,
    origin: origin.origin,
    callback: origin.origin + "/sso/mobile/callback",
    trustProxy: v.TRUST_LOOPBACK_PROXY === "true",
    clientId: v.RITA_CLIENT_ID,
    provider: secure ? { base: api!, secret: v.RITA_CLIENT_SECRET! } : undefined,
    dbPath: resolve(v.WEBVIEW_SNAPSHOT_DB_PATH),
    session,
  };
}
export type Config = ReturnType<typeof readConfig>;

function displayHost(address: string) {
  return address.includes(":") ? `[${address}]` : address;
}

export function startup(config: Config, { address, port }: Pick<AddressInfo, "address" | "port">) {
  const { origin, secure, trustProxy } = config;
  const url = new URL(origin);
  const healthHost = address === "0.0.0.0" ? "127.0.0.1" : address === "::" ? "::1" : address;
  const divider = "=".repeat(60);
  const info = [
    divider,
    "[INFO] External Backend started successfully",
    divider,
    "",
    `  Environment    : ${config.dev ? "development" : "production"}`,
    `  Mode           : ${secure ? "HTTPS Phase 3" : "HTTP simulation"}`,
    `  Listening      : ${displayHost(address)}:${port}`,
    `  App Base URL   : ${origin}`,
    "",
    `  Health Check   : http://${displayHost(healthHost)}:${port}/health`,
    `  WebView Start  : ${origin}/sso/mobile/start`,
    `  Redirect URI   : ${config.callback}`,
    "",
    divider,
  ].join("\n");

  const warnings: string[] = [];
  if (secure && !trustProxy)
    warnings.push("HTTPS requires a local TLS proxy. Verify TRUST_LOOPBACK_PROXY and forwarded protocol.");
  if (!secure && Number(url.port || 80) !== port)
    warnings.push("Listener port differs from APP_BASE_URL. Check PORT and APP_BASE_URL.");
  if (local(url.hostname)) warnings.push("Loopback on a phone refers to the phone itself.");
  const loopback = address === "::1" || /^(::ffff:)?127\./.test(address);
  if (!secure && lan(url.hostname) && loopback)
    warnings.push(
      "Server is listening on loopback only.",
      "Mobile devices cannot access this server directly via LAN.",
      "Check HOST and APP_BASE_URL configuration.",
    );
  return { info, warnings };
}

export function listenFailure(code: string | undefined, port: number) {
  let reason = "Could not open the network listener.";
  if (code === "EADDRINUSE") reason = `Port ${port} is already in use.`;
  if (code === "EADDRNOTAVAIL") reason = "The configured HOST address is unavailable.";
  if (code === "EACCES") reason = "Permission denied while opening the network listener.";
  return [
    "[ERROR] Cannot start External Backend.",
    `[ERROR] ${reason}`,
    "[ERROR] Check HOST and PORT configuration.",
  ].join("\n");
}

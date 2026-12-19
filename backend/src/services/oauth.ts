import axios, { type AxiosAdapter } from "axios";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Config } from "../config/index.js";
import type { WebViewAttempt } from "./attempts.js";
import { employeeSchema, type Employee } from "../repositories/employees.js";

export class RevocationUnconfirmed extends Error {}
export type Exchange = (code: string, attempt: WebViewAttempt) => Promise<Employee>;
const scopes = ["openid", "profile", "email"];
function sufficient(value: unknown) {
  return typeof value === "string" && scopes.every((s) => value.split(" ").includes(s));
}

export function createExchange(
  config: Config,
  now: () => number,
  options: { adapter?: AxiosAdapter; key?: JWTVerifyGetKey } = {},
): Exchange {
  if (!config.provider) throw new Error("HTTPS provider required");
  const { base, secret } = config.provider;
  const http = axios.create({
    baseURL: base,
    timeout: 10000,
    maxRedirects: 0,
    proxy: false,
    maxContentLength: 1024 * 1024,
    adapter: options.adapter,
  });
  const key =
    options.key ??
    createRemoteJWKSet(new URL(base + "/.well-known/jwks.json"), { timeoutDuration: 10000 });
  const post = async (path: string, body: Record<string, string>) =>
    (
      await http.post<unknown>(
        "/auth/oauth/" + path,
        { ...body, client_id: config.clientId, client_secret: secret },
        { signal: AbortSignal.timeout(10000) },
      )
    ).data;

  // Revocation failure takes precedence over any earlier verification result.
  async function revoke(token: string) {
    try {
      await post("revoke", { token });
    } catch {
      throw new RevocationUnconfirmed();
    }
  }
  return async (code, attempt) => {
    if (
      attempt.clientId !== config.clientId ||
      attempt.redirectUri !== config.callback ||
      attempt.expiresAt <= now()
    )
      throw Error("Invalid attempt");
    const data = await post("token", {
      grant_type: "authorization_code",
      code,
      redirect_uri: attempt.redirectUri,
      code_verifier: attempt.verifier,
    });
    const raw = z.record(z.string(), z.unknown()).parse(data);
    const refresh = raw.refresh_token;
    try {
      if (refresh !== undefined && (typeof refresh !== "string" || !refresh))
        throw Error("Invalid refresh");
      const token = z.string().min(1).parse(raw.access_token);
      if (raw.token_type !== "Bearer" || (raw.scope !== undefined && !sufficient(raw.scope)))
        throw Error("Invalid token response");
      const { payload } = await jwtVerify(
        token,
        async (header, jws) => {
          if (!header.kid) throw Error("Missing key identifier");
          return key(header, jws);
        },
        {
          audience: config.clientId,
          algorithms: ["RS256"],
          currentDate: new Date(now()),
          requiredClaims: ["sub", "aud", "exp", "token_use"],
        },
      );
      if (
        payload.token_use !== "oauth_access" ||
        payload.isClient === true ||
        !payload.exp ||
        payload.exp * 1000 <= now() ||
        !sufficient(payload.scope)
      )
        throw Error("Invalid access token");
      const subject = z.uuid().parse(payload.sub);
      const response = await http.get<unknown>("/auth/oauth/userinfo", {
        headers: { Authorization: "Bearer " + token },
        signal: AbortSignal.timeout(10000),
      });
      const employee = employeeSchema.parse(response.data);
      if (employee._id !== subject || payload.exp * 1000 <= now()) throw Error("Invalid identity");
      return employee;
    } finally {
      // The provider may have returned a refresh token even for an otherwise malformed response.
      if (typeof refresh === "string" && refresh) {
        await revoke(refresh);
      }
    }
  };
}

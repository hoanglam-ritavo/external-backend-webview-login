import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { vi } from "vitest";
import type { AxiosAdapter } from "axios";
import { createExchange } from "../../backend/src/services/oauth.js";
import { readConfig } from "../../backend/src/config/index.js";

export const config = readConfig({
  APP_BASE_URL: "https://x.test",
  RITA_API_URL: "https://id.test/api",
  RITA_CLIENT_ID: "client",
  RITA_CLIENT_SECRET: "fictional",
  TRUST_LOOPBACK_PROXY: "true",
});
export const user = {
  _id: "55266e2d-8d89-47ca-b03f-83fb58fd264a",
  name: "Hoàng An",
  employee_id: "00016",
  email: "an@example.test",
  groups: "EMPLOYEE",
  active: true,
} as const;
export const other = {
  ...user,
  _id: "60b461b4-fafd-4bb3-bfe8-5034c97470b7",
  name: "Bình",
  employee_id: "00019",
  email: "binh@example.test",
};
const pair = await generateKeyPair("RS256");
const publicKey = await exportJWK(pair.publicKey);
const key = createLocalJWKSet({ keys: [{ ...publicKey, kid: "test" }] });
export const scope = "openid profile email";
export const initial = Date.parse("2026-06-10T12:00:00Z");
export function rita(now: () => number, settings = config) {
  const state = {
    claims: {} as Record<string, unknown>,
    user: { ...user } as Record<string, unknown>,
    fail: "",
    refresh: true,
    kid: "test",
    invalidSignature: false,
  };
  const calls: { path: string; body: Record<string, string>; auth?: string }[] = [];
  const adapter: AxiosAdapter = async (req) => {
    const path = req.url!;
    calls.push({
      path,
      body: JSON.parse(req.data ?? "{}"),
      auth: req.headers.Authorization?.toString(),
    });
    if (state.fail === path) throw Error("Offline");
    let data: unknown;
    if (path === "/auth/oauth/token") {
      const access = await new SignJWT({
        aud: "client",
        token_use: "oauth_access",
        scope,
        sub: user._id,
        exp: Math.floor(now() / 1000) + 900,
        ...state.claims,
      })
        .setProtectedHeader({ alg: "RS256", kid: state.kid })
        .sign(pair.privateKey);
      data = {
        token_type: "Bearer",
        access_token: state.invalidSignature ? access + "notValid" : access,
        scope,
        ...(state.refresh ? { refresh_token: "provider-refresh" } : {}),
      };
    } else if (path === "/auth/oauth/userinfo") data = state.user;
    else if (path !== "/auth/oauth/revoke") throw Error("unexpected path");
    return { data, status: data ? 200 : 204, statusText: "ok", headers: {}, config: req };
  };
  return { exchange: vi.fn(createExchange(settings, now, { adapter, key })), state, calls };
}

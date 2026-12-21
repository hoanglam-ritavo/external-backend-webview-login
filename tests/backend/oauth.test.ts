import { it, expect } from "vitest";
import { rita, initial, user, config } from "../fixtures/rita.js";
import { RevocationUnconfirmed } from "../../backend/src/services/oauth.js";
const attempt = {
  launchId: "fixture",
  clientId: "client",
  redirectUri: config.callback,
  verifier: "v".repeat(43),
  state: "s".repeat(43),
  createdAt: initial,
  expiresAt: initial + 600000,
};
it.each([
  "bad signature",
  "bad key",
  "expired",
  "audience",
  "token use",
  "scope",
  "mismatch",
  "inactive",
  "group",
  "empty name",
  "bad email",
  "userinfo outage",
])("fails closed for %s and revokes once", async (reason) => {
  const { state, calls, exchange } = rita(() => initial);
  switch (reason) {
    case "bad signature":
      state.invalidSignature = true;
      break;
    case "bad key":
      state.kid = "unknown";
      break;
    case "expired":
      state.claims.exp = initial / 1000;
      break;
    case "audience":
      state.claims.aud = "other";
      break;
    case "token use":
      state.claims.token_use = "id_token";
      break;
    case "scope":
      state.claims.scope = "openid";
      break;
    case "mismatch":
      state.user._id = "other";
      break;
    case "inactive":
      state.user.active = false;
      break;
    case "group":
      state.user.groups = "CUSTOMER";
      break;
    case "empty name":
      state.user.name = " ";
      break;
    case "bad email":
      state.user.email = "bad";
      break;
    case "userinfo outage":
      state.fail = "/auth/oauth/userinfo";
      break;
  }
  await expect(exchange("code", attempt)).rejects.toThrow();
  expect(calls.filter((c) => c.path.endsWith("/revoke"))).toHaveLength(1);
});
it("does not repeat a failed exchange", async () => {
  const r = rita(() => initial);
  r.state.fail = "/auth/oauth/token";
  await expect(r.exchange("code", attempt)).rejects.toThrow();
  expect(r.calls).toHaveLength(1);
});
it("blocks login if revoke fails", async () => {
  const r = rita(() => initial);
  r.state.fail = "/auth/oauth/revoke";
  await expect(r.exchange("code", attempt)).rejects.toThrow(RevocationUnconfirmed);
});
it("accepts valid access without a refresh token", async () => {
  const r = rita(() => initial);
  r.state.refresh = false;
  expect(await r.exchange("code", attempt)).toEqual(user);
  expect(r.calls).toHaveLength(2);
});

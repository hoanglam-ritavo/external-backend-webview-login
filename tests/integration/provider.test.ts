import { it, expect } from "vitest";
import express from "express";
import { once } from "node:events";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import { readConfig } from "../../backend/src/config/index.js";
import { createExchange } from "../../backend/src/services/oauth.js";
import { scope, user } from "../fixtures/rita.js";

it("contacts the configured loopback provider including API prefix and real JWKS transport", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  const jwt = await new SignJWT({ sub: user._id, aud: "client", token_use: "oauth_access", scope })
    .setProtectedHeader({ alg: "RS256", kid: "local" })
    .setExpirationTime("5m")
    .sign(privateKey);
  const provider = express();
  const endpoints: string[] = [];
  provider.use(express.json(), (req, _res, next) => {
    endpoints.push(req.path);
    next();
  });
  provider.post("/api/auth/oauth/token", (req, res) => {
    if (req.body.client_secret !== "fiction" || req.body.code_verifier !== "v".repeat(43)) {
      res.sendStatus(401);
      return;
    }
    res.json({ access_token: jwt, token_type: "Bearer", refresh_token: "fake", scope });
  });
  provider.get("/api/.well-known/jwks.json", (_req, res) => {
    res.json({ keys: [{ ...jwk, kid: "local" }] });
  });
  provider.get("/api/auth/oauth/userinfo", (req, res) => {
    if (req.get("Authorization") !== "Bearer " + jwt) {
      res.sendStatus(401);
      return;
    }
    res.json(user);
  });
  provider.post("/api/auth/oauth/revoke", (req, res) => {
    res.sendStatus(req.body.token === "fake" && req.body.client_secret === "fiction" ? 204 : 400);
  });
  const server = provider.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No address");
    const config = readConfig({
      NODE_ENV: "development",
      RITA_CLIENT_ID: "client",
      RITA_CLIENT_SECRET: "fiction",
      APP_BASE_URL: "https://x.test",
      RITA_API_URL: "http://127.0.0.1:" + address.port + "/api/",
    });
    const exchange = createExchange(config, Date.now);
    const employee = await exchange("e".repeat(32), {
      launchId: "fixture",
      state: "a".repeat(43),
      verifier: "v".repeat(43),
      clientId: "client",
      redirectUri: config.callback,
      createdAt: Date.now(),
      expiresAt: Date.now() + 600000,
    });
    expect(employee).toEqual(user);
    expect(endpoints).toEqual([
      "/api/auth/oauth/token",
      "/api/.well-known/jwks.json",
      "/api/auth/oauth/userinfo",
      "/api/auth/oauth/revoke",
    ]);
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});

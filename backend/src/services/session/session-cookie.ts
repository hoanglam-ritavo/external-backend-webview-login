import type { Request, Response } from "express";
import type { CookiePair, Issuance } from "./types.js";

export function sessionCookies(simulation: boolean) {
  const prefix = simulation ? "external_x.demo_" : "__Host-external_x.wv_";
  const accessName = prefix + "access",
    refreshName = prefix + "refresh";
  const options = {
    secure: !simulation,
    httpOnly: true,
    path: simulation ? "/sso/mobile" : "/",
    sameSite: simulation ? ("strict" as const) : ("lax" as const),
  };

  function readPair(req: Request): CookiePair | undefined {
    const pair: CookiePair = {};
    for (const part of (req.headers.cookie ?? "").split(";")) {
      const item = part.trim();
      const name = item.split("=", 1)[0];
      if (name !== accessName && name !== refreshName) continue;
      const field = name === accessName ? "access" : "refresh";
      const value = item.slice(name.length + 1);
      if (pair[field] || !/^[A-Za-z0-9_-]{43}$/.test(value)) return;
      pair[field] = value;
    }
    return pair;
  }

  function setPair(res: Response, issued: Issuance, now: number) {
    res.cookie(accessName, issued.access, { ...options, maxAge: issued.session.accessExpiresAt - now });
    res.cookie(refreshName, issued.refresh, { ...options, maxAge: issued.session.expiresAt - now });
  }

  function clearPair(res: Response) {
    res.clearCookie(accessName, options);
    res.clearCookie(refreshName, options);
  }
  return { readPair, setPair, clearPair };
}

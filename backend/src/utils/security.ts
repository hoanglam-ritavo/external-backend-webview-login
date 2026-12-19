import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
export const random = () => randomBytes(32).toString("base64url");
export const keyHash = (s: string) => createHash("sha256").update(s).digest("base64url");
export const pkceChallenge = keyHash;
export function same(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

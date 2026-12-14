import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "kf_session";
export const SESSION_HOURS = 12;

function secret() {
  const value = process.env.KAYAFAMILY_SECRET;
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV === "production") throw new Error("KAYAFAMILY_SECRET manquant (32 caractères minimum).");
  return "kayafamily-dev-secret-not-for-production-use";
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: "owner", iat: now, exp: now + SESSION_HOURS * 3600000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null, now = Date.now()) {
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub?: string; exp?: number };
    return data.sub === "owner" && typeof data.exp === "number" && data.exp > now;
  } catch {
    return false;
  }
}

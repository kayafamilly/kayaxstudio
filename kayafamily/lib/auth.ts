import "server-only";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export const DEV_PASSWORD = "kayafamily";

export function passwordConfigured() {
  return Boolean(process.env.KAYAFAMILY_PASSWORD_HASH);
}

export function verifyPassword(password: string) {
  const stored = process.env.KAYAFAMILY_PASSWORD_HASH;
  if (!stored) {
    // Local development only: a fixed password, refused in production.
    return process.env.NODE_ENV !== "production" && password === DEV_PASSWORD;
  }
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

const WINDOW_MS = 15 * 60000;
const MAX_ATTEMPTS = 5;

export function loginAllowed(ip: string) {
  const since = Date.now() - WINDOW_MS;
  db().prepare("DELETE FROM login_attempts WHERE at < ?").run(since);
  const { n } = db().prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at >= ?").get(ip, since) as { n: number };
  return n < MAX_ATTEMPTS;
}

export function recordFailedLogin(ip: string) {
  db().prepare("INSERT INTO login_attempts VALUES (?, ?)").run(ip, Date.now());
}

export async function isAuthenticated() {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export function bearerAllowed(header: string | null) {
  const token = process.env.KAYAFAMILY_MCP_TOKEN;
  if (!token || token.length < 32 || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

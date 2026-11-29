import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { NextRequest } from "next/server";

const COOKIE = "vibetest_visitor";
let database: Database.Database | undefined;

function secret(): string {
  const value = process.env.VIBETEST_SIGNING_SECRET;
  if (!value || value.length < 32) throw new Error("VIBETEST_SIGNING_SECRET is not configured");
  return value;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("hex");
}

function getDatabase(): Database.Database {
  if (database) return database;
  const filename = process.env.VIBETEST_DB_PATH || path.join(process.cwd(), ".data", "vibetest.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true });
  database = new Database(filename);
  database.pragma("journal_mode = WAL");
  database.exec("CREATE TABLE IF NOT EXISTS quota (day TEXT NOT NULL, kind TEXT NOT NULL, identity TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, kind, identity))");
  return database;
}

export function visitor(request: NextRequest): { id: string; cookie: string } {
  const stored = request.cookies.get(COOKIE)?.value || "";
  const [id, signature] = stored.split(".");
  if (id && signature && /^[0-9a-f-]{36}$/.test(id)) {
    const expected = Buffer.from(sign(id), "hex");
    const provided = Buffer.from(signature, "hex");
    if (provided.length === expected.length && timingSafeEqual(expected, provided)) {
      return { id, cookie: stored };
    }
  }
  const newId = randomUUID();
  return { id: newId, cookie: `${newId}.${sign(newId)}` };
}

export function setVisitorCookie(response: Response, cookie: string): void {
  const secure = process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ? "; Secure" : "";
  response.headers.append("Set-Cookie", `${COOKIE}=${cookie}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`);
}

function day(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function ipHash(request: NextRequest): string {
  // nginx is the only public proxy and replaces X-Real-IP with the client address.
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
  return sign(ip);
}

export function quotaRemaining(request: NextRequest, id: string): number {
  const db = getDatabase();
  const today = day();
  const count = db.prepare("SELECT count FROM quota WHERE day = ? AND kind = ? AND identity = ?");
  const visitorCount = (count.get(today, "visitor", id) as { count: number } | undefined)?.count || 0;
  const ipCount = (count.get(today, "ip", ipHash(request)) as { count: number } | undefined)?.count || 0;
  return ipCount >= 30 ? 0 : Math.max(0, 3 - visitorCount);
}

export function consumeQuota(request: NextRequest, id: string): boolean {
  const db = getDatabase();
  const today = day();
  const ip = ipHash(request);
  return db.transaction(() => {
    if (quotaRemaining(request, id) <= 0) return false;
    const insert = db.prepare("INSERT INTO quota (day, kind, identity, count) VALUES (?, ?, ?, 1) ON CONFLICT(day, kind, identity) DO UPDATE SET count = count + 1");
    insert.run(today, "visitor", id);
    insert.run(today, "ip", ip);
    db.prepare("DELETE FROM quota WHERE day < ?").run(today);
    return true;
  })();
}

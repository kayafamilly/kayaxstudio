import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const apps = [
  "VibeTest",
  "VibeAR",
  "GmailVibe",
  "VibePDF",
  "Shadow",
  "Vocalia",
  "VibeMobileStudio",
  "Recruitment Agent",
] as const;
export const audienceEvents = [
  "page_view",
  "app_open",
  "reviews_open",
  "external_click",
] as const;
export const operationEvents = [
  "account_created",
  "login",
  "key_saved",
  "key_removed",
  "like_changed",
  "review_published",
  "review_removed",
  "preparation_ready",
  "session_authorized",
  "session_connected",
  "session_ended",
  "report_created",
  "app_error",
  "quota_blocked",
  "access_blocked",
] as const;
export type Operation = (typeof operationEvents)[number];
let database: Database.Database | undefined;
let lastPurge = 0;
export function parisDay(at = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at));
}
export function analyticsDb() {
  if (database) return database;
  const filename =
    process.env.KAYAX_ANALYTICS_DB_PATH ||
    path.join(process.cwd(), ".data", "analytics.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const db = new Database(filename);
  if (process.platform !== "win32") chmodSync(filename, 0o600);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 250");
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS counters (day TEXT NOT NULL, kind TEXT NOT NULL, dimension TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day,kind,dimension));
    CREATE TABLE IF NOT EXISTS audience_days (day TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY(day,visitor));
    CREATE TABLE IF NOT EXISTS audience_sessions (id TEXT PRIMARY KEY, last_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS dedup (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS activity (id TEXT PRIMARY KEY, at INTEGER NOT NULL, user_id TEXT, kind TEXT NOT NULL, app TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS activity_user ON activity(user_id,at);
    CREATE INDEX IF NOT EXISTS activity_date ON activity(at);`);
  db.prepare("INSERT OR IGNORE INTO meta VALUES('started_at',?)").run(
    String(Date.now()),
  );
  database = db;
  return db;
}
function increment(
  db: Database.Database,
  day: string,
  kind: string,
  dimension = "",
) {
  db.prepare(
    "INSERT INTO counters VALUES(?,?,?,1) ON CONFLICT(day,kind,dimension) DO UPDATE SET count=count+1",
  ).run(day, kind, dimension);
}
function purge(db: Database.Database, now: number) {
  if (now - lastPurge < 3600000) return;
  db.prepare("DELETE FROM activity WHERE at < ?").run(now - 90 * 86400000);
  db.prepare("DELETE FROM dedup WHERE at < ?").run(now - 90 * 86400000);
  db.prepare("DELETE FROM audience_sessions WHERE last_at < ?").run(
    now - 3600000,
  );
  const cutoff = parisDay(now - 365 * 86400000);
  db.prepare("DELETE FROM counters WHERE day < ?").run(cutoff);
  db.prepare("DELETE FROM audience_days WHERE day < ?").run(cutoff);
  lastPurge = now;
}
export function pruneAnalytics() {
  lastPurge = 0;
  const db = analyticsDb();
  purge(db, Date.now());
  db.pragma("wal_checkpoint(PASSIVE)");
}
export function recordOperation(
  kind: Operation,
  app = "",
  userId: string | null = null,
  id: string = randomUUID(),
) {
  if (process.env.KAYAX_ANALYTICS_ENABLED !== "true") return;
  try {
    const now = Date.now(),
      db = analyticsDb();
    db.transaction(() => {
      purge(db, now);
      if (
        !db
          .prepare("INSERT OR IGNORE INTO dedup VALUES(?,?)")
          .run(`${kind}:${id}`, now).changes
      )
        return;
      increment(db, parisDay(now), kind, app);
      db.prepare("INSERT INTO activity VALUES(?,?,?,?,?)").run(
        `${kind}:${id}`,
        now,
        userId,
        kind,
        app,
      );
    })();
  } catch {
    console.warn("management_analytics_unavailable");
  }
}
/** Detail counters (for example TestMe model rollout) kept apart from the operation dashboard. */
export function recordDetail(kind: string, dimension: string) {
  if (process.env.KAYAX_ANALYTICS_ENABLED !== "true") return;
  try {
    const now = Date.now(),
      db = analyticsDb();
    db.transaction(() => {
      purge(db, now);
      increment(db, parisDay(now), kind, dimension.slice(0, 200));
    })();
  } catch {
    console.warn("management_analytics_unavailable");
  }
}
function sign(value: string) {
  const secret = process.env.KAYAX_ANALYTICS_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("Analytics is not configured");
  return createHmac("sha256", secret).update(value).digest("hex");
}
export function audienceIdentity(cookie: string | undefined, now = Date.now()) {
  const parts = (cookie || "").split(".");
  if (
    parts.length === 3 &&
    /^[0-9a-f-]{36}$/.test(parts[0]) &&
    /^\d{13}$/.test(parts[1])
  ) {
    const expiry = Number(parts[1]),
      signature = Buffer.from(parts[2], "hex"),
      expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`), "hex");
    if (
      expiry > now &&
      expiry <= now + 366 * 86400000 &&
      signature.length === expected.length &&
      timingSafeEqual(signature, expected)
    )
      return { id: parts[0], cookie: cookie!, expiry };
  }
  const id = randomUUID(),
    expiry = now + 365 * 86400000,
    value = `${id}.${expiry}`;
  return { id, expiry, cookie: `${value}.${sign(value)}` };
}
export function recordAudience(input: {
  id: string;
  kind: (typeof audienceEvents)[number];
  dimension: string;
  visitor: string;
  device: string;
  source: string;
}) {
  const now = Date.now(),
    db = analyticsDb(),
    day = parisDay(now);
  db.transaction(() => {
    purge(db, now);
    if (
      !db
        .prepare("INSERT OR IGNORE INTO dedup VALUES(?,?)")
        .run(`audience:${input.id}`, now).changes
    )
      return;
    // No page, account, or action is attached to this identifier: it only counts unique browsers.
    const anonymous = sign(input.visitor);
    db.prepare("INSERT OR IGNORE INTO audience_days VALUES(?,?)").run(
      day,
      anonymous,
    );
    increment(db, day, input.kind, input.dimension);
    if (input.kind === "page_view") {
      increment(db, day, "device", input.device);
      increment(db, day, "source", input.source);
      const previous = db
        .prepare("SELECT last_at FROM audience_sessions WHERE id=?")
        .get(anonymous) as { last_at: number } | undefined;
      if (!previous || now - previous.last_at >= 30 * 60000)
        increment(db, day, "visits");
      db.prepare(
        "INSERT INTO audience_sessions VALUES(?,?) ON CONFLICT(id) DO UPDATE SET last_at=excluded.last_at",
      ).run(anonymous, now);
    }
  })();
}

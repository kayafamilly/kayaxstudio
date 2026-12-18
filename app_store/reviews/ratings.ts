import "server-only";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

// Store ratings: 1 to 5 stars, one per account and app, optional text, moderated by reports and the studio.
export const ratedApps = ["vibetest", "vibepdf", "voiceme", "oneforallvideo", "vibecodingstudio"] as const;
export type RatedApp = typeof ratedApps[number];
export const MIN_RATINGS_FOR_AVERAGE = 5;
const HIDE_AFTER_REPORTS = 3;

export type Rating = { id: string; stars: number; text: string | null; author: string; locale: "fr" | "en"; reply: string | null; createdAt: number; updatedAt: number };
export type RatingSummary = { count: number; average: number | null; distribution: number[] };

let database: Database.Database | undefined;

function ratingsDb(): Database.Database {
  if (database) return database;
  const base = process.env.VIBETEST_DB_PATH || path.join(process.cwd(), ".data", "vibetest.sqlite");
  const filename = process.env.PUBLIC_REVIEWS_DB_PATH || path.join(path.dirname(base), "public-reviews.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS app_ratings (
    id TEXT PRIMARY KEY,
    app_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
    text TEXT,
    locale TEXT NOT NULL CHECK(locale IN ('fr', 'en')),
    author TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible', 'hidden')),
    reports INTEGER NOT NULL DEFAULT 0,
    reply TEXT,
    reply_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(app_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS app_ratings_app ON app_ratings(app_id, status, updated_at DESC);
  CREATE TABLE IF NOT EXISTS app_rating_reports (
    rating_id TEXT NOT NULL,
    reporter_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(rating_id, reporter_id)
  );`);
  database = db;
  return db;
}

const clean = (text: string) => text.trim()
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email masqué]")
  .replace(/(?:\+\d{1,3}[ \t().-]*)?(?:\d[ \t().-]*){9,14}/g, "[numéro masqué]");

function publicAuthor(name: string | null | undefined, locale: "fr" | "en") {
  const [first, last] = (name || "").trim().split(/\s+/);
  if (!first) return locale === "fr" ? "Utilisateur" : "User";
  return `${first.slice(0, 30)}${last ? ` ${last[0].toUpperCase()}.` : ""}`;
}

export function isRatedApp(value: unknown): value is RatedApp {
  return typeof value === "string" && (ratedApps as readonly string[]).includes(value);
}

export function saveRating(input: { appId: RatedApp; userId: string; name: string | null; stars: number; text: string | null; locale: "fr" | "en" }) {
  if (!Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5) throw new Error("INVALID_RATING");
  const text = input.text ? clean(input.text) : "";
  if (text.length > 600) throw new Error("INVALID_RATING");
  const now = Date.now();
  // Editing a review clears earlier reports and shows it again: the new text is a new review.
  ratingsDb().prepare(`INSERT INTO app_ratings (id, app_id, user_id, stars, text, locale, author, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(app_id, user_id) DO UPDATE SET stars = excluded.stars, text = excluded.text, locale = excluded.locale,
      author = excluded.author, updated_at = excluded.updated_at, status = 'visible', reports = 0`)
    .run(randomUUID(), input.appId, input.userId, input.stars, text || null, input.locale, publicAuthor(input.name, input.locale), now, now);
}

export function deleteOwnRating(appId: RatedApp, userId: string): boolean {
  return Boolean(ratingsDb().prepare("DELETE FROM app_ratings WHERE app_id = ? AND user_id = ?").run(appId, userId).changes);
}

export function ownRatings(userId: string) {
  return ratingsDb().prepare("SELECT app_id AS appId, stars, text, reply, updated_at AS updatedAt, status FROM app_ratings WHERE user_id = ? ORDER BY updated_at DESC")
    .all(userId) as { appId: RatedApp; stars: number; text: string | null; reply: string | null; updatedAt: number; status: string }[];
}

export function ratingSummaries(): Record<RatedApp, RatingSummary> {
  const rows = ratingsDb().prepare("SELECT app_id AS appId, stars, count(*) AS count FROM app_ratings WHERE status = 'visible' GROUP BY app_id, stars")
    .all() as { appId: string; stars: number; count: number }[];
  const result = Object.fromEntries(ratedApps.map((app) => [app, { count: 0, average: null, distribution: [0, 0, 0, 0, 0] }])) as Record<RatedApp, RatingSummary>;
  for (const row of rows) {
    if (!isRatedApp(row.appId)) continue;
    result[row.appId].count += row.count;
    result[row.appId].distribution[row.stars - 1] += row.count;
  }
  for (const summary of Object.values(result)) {
    // An average of one or two ratings misleads more than it informs.
    if (summary.count >= MIN_RATINGS_FOR_AVERAGE) {
      summary.average = Math.round(summary.distribution.reduce((sum, count, index) => sum + count * (index + 1), 0) / summary.count * 10) / 10;
    }
  }
  return result;
}

export function appRatings(appId: RatedApp, userId: string | null) {
  const db = ratingsDb();
  const reviews = db.prepare(`SELECT id, stars, text, author, locale, reply, created_at AS createdAt, updated_at AS updatedAt FROM app_ratings
    WHERE app_id = ? AND status = 'visible' AND text IS NOT NULL ORDER BY updated_at DESC LIMIT 30`).all(appId) as Rating[];
  const mine = userId ? db.prepare("SELECT stars, text FROM app_ratings WHERE app_id = ? AND user_id = ?").get(appId, userId) as { stars: number; text: string | null } | undefined : undefined;
  return { summary: ratingSummaries()[appId], reviews, mine: mine ?? null };
}

export function reportRating(id: string, reporterId: string): void {
  const db = ratingsDb();
  db.transaction(() => {
    const added = db.prepare("INSERT OR IGNORE INTO app_rating_reports (rating_id, reporter_id, created_at) SELECT id, ?, ? FROM app_ratings WHERE id = ? AND user_id <> ?")
      .run(reporterId, Date.now(), id, reporterId).changes;
    if (!added) return;
    db.prepare("UPDATE app_ratings SET reports = reports + 1, status = CASE WHEN reports + 1 >= ? THEN 'hidden' ELSE status END WHERE id = ?")
      .run(HIDE_AFTER_REPORTS, id);
  })();
}

// Studio moderation.
export function moderationQueue() {
  return ratingsDb().prepare(`SELECT id, app_id AS appId, stars, text, author, status, reports, reply, updated_at AS updatedAt
    FROM app_ratings ORDER BY (status = 'hidden') DESC, reports DESC, updated_at DESC LIMIT 200`).all() as
    { id: string; appId: RatedApp; stars: number; text: string | null; author: string; status: "visible" | "hidden"; reports: number; reply: string | null; updatedAt: number }[];
}

export function moderateRating(id: string, change: { status?: "visible" | "hidden"; reply?: string | null }): boolean {
  const db = ratingsDb();
  let changed = 0;
  if (change.status) changed += db.prepare("UPDATE app_ratings SET status = ?, reports = CASE WHEN ? = 'visible' THEN 0 ELSE reports END WHERE id = ?")
    .run(change.status, change.status, id).changes;
  if (change.reply !== undefined) {
    const reply = change.reply?.trim().slice(0, 600) || null;
    changed += db.prepare("UPDATE app_ratings SET reply = ?, reply_at = ? WHERE id = ?").run(reply, reply ? Date.now() : null, id).changes;
  }
  return changed > 0;
}

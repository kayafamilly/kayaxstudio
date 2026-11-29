import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { recordOperation } from "@/lib/management/analytics";

export type ReviewApp = "VibeTest" | "GmailVibe";
export type PublicReview = { id: string; quote: string; author: string; locale: "fr" | "en"; createdAt: number };

let database: Database.Database | undefined;

function reviewsDb(): Database.Database {
  if (database) return database;
  const base = process.env.VIBETEST_DB_PATH || path.join(process.cwd(), ".data", "vibetest.sqlite");
  const filename = process.env.PUBLIC_REVIEWS_DB_PATH || path.join(path.dirname(base), "public-reviews.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS public_reviews (
    id TEXT PRIMARY KEY,
    app TEXT NOT NULL CHECK(app IN ('VibeTest', 'GmailVibe')),
    locale TEXT NOT NULL CHECK(locale IN ('fr', 'en')),
    author TEXT NOT NULL,
    quote TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS public_reviews_app_date ON public_reviews(app, created_at DESC);`);
  const columns = db.prepare("PRAGMA table_info(public_reviews)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "user_id")) db.exec("ALTER TABLE public_reviews ADD COLUMN user_id TEXT");
  if (!columns.some((column) => column.name === "visitor_id")) db.exec("ALTER TABLE public_reviews ADD COLUMN visitor_id TEXT");
  db.exec("CREATE INDEX IF NOT EXISTS public_reviews_owner ON public_reviews(user_id, created_at DESC)");
  database = db;
  return db;
}

export function hasPublicReview(id: string): boolean {
  return Boolean(reviewsDb().prepare("SELECT 1 FROM public_reviews WHERE id = ?").get(id));
}

export function publishReview(input: { id: string; app: ReviewApp; locale: "fr" | "en"; author: string; quote: string; userId?: string; visitorId?: string }): void {
  const author = input.author.trim().slice(0, 60) || (input.locale === "fr" ? "Anonyme" : "Anonymous");
  const quote = input.quote.trim()
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email masqué]")
    .replace(/(?:\+\d{1,3}[ \t().-]*)?(?:\d[ \t().-]*){9,14}/g, "[numéro masqué]");
  if (!quote || quote.length > 600) throw new Error("INVALID_REVIEW");
  reviewsDb().prepare("INSERT OR IGNORE INTO public_reviews (id, app, locale, author, quote, created_at, user_id, visitor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(input.id, input.app, input.locale, author, quote, Date.now(), input.userId || null, input.visitorId || null);
  recordOperation("review_published", input.app, input.userId || null, input.id);
}

export function claimGuestReviews(visitorId: string, userId: string): void {
  reviewsDb().prepare("UPDATE public_reviews SET user_id = ?, visitor_id = NULL WHERE visitor_id = ? AND user_id IS NULL").run(userId, visitorId);
}

export function listOwnReviews(userId: string): (PublicReview & { app: ReviewApp })[] {
  return reviewsDb().prepare("SELECT id, app, quote, author, locale, created_at AS createdAt FROM public_reviews WHERE user_id = ? ORDER BY created_at DESC").all(userId) as (PublicReview & { app: ReviewApp })[];
}

export function deleteOwnReview(id: string, userId: string): boolean {
  return Boolean(reviewsDb().prepare("DELETE FROM public_reviews WHERE id = ? AND user_id = ?").run(id, userId).changes);
}

export function listPublicReviews(): { counts: Record<ReviewApp, number>; reviews: Record<ReviewApp, PublicReview[]> } {
  const db = reviewsDb();
  const counts = { VibeTest: 0, GmailVibe: 0 };
  const reviews: Record<ReviewApp, PublicReview[]> = { VibeTest: [], GmailVibe: [] };
  for (const app of ["VibeTest", "GmailVibe"] as const) {
    counts[app] = (db.prepare("SELECT count(*) AS count FROM public_reviews WHERE app = ?").get(app) as { count: number }).count;
    reviews[app] = (db.prepare("SELECT id, quote, author, locale, created_at AS createdAt FROM public_reviews WHERE app = ? ORDER BY created_at DESC, id DESC LIMIT 50").all(app) as PublicReview[]);
  }
  return { counts, reviews };
}

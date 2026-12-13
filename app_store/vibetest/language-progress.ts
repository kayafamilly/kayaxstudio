import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { LanguageMemory } from "./practice";
import type { PracticeLanguage } from "./languages";

/**
 * TestMyLanguage progress for signed-in accounts, in the existing VibeTest database.
 * Only short summaries are kept (never a transcript), 20 sessions per language and account.
 */
export const MAX_PROGRESS_SESSIONS = 20;

let database: Database.Database | undefined;
let databaseFile: string | undefined;

function db(): Database.Database {
  const filename = process.env.VIBETEST_DB_PATH || path.join(process.cwd(), ".data", "vibetest.sqlite");
  if (database && databaseFile === filename) return database;
  database?.close();
  mkdirSync(path.dirname(filename), { recursive: true });
  database = new Database(filename);
  databaseFile = filename;
  database.pragma("journal_mode = WAL");
  database.exec(`CREATE TABLE IF NOT EXISTS language_progress (
    user_id TEXT NOT NULL,
    target_language TEXT NOT NULL,
    session_at INTEGER NOT NULL,
    declared_level TEXT,
    observed_level TEXT,
    focus TEXT,
    recurring TEXT,
    topics TEXT,
    PRIMARY KEY (user_id, target_language, session_at)
  )`);
  return database;
}

type Row = { session_at: number; declared_level: string | null; observed_level: string | null; focus: string | null; recurring: string | null; topics: string | null };

function list(value: string | null, max: number): string[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").slice(0, max) : [];
  } catch { return []; }
}

export type LanguageSession = {
  declaredLevel: string;
  observedLevel: string | null;
  focus: string[];
  recurring: string[];
  topics: string[];
};

export function recordLanguageSession(userId: string, language: PracticeLanguage, session: LanguageSession, at = Date.now()): void {
  const store = db();
  store.transaction(() => {
    store.prepare(`INSERT OR REPLACE INTO language_progress (user_id, target_language, session_at, declared_level, observed_level, focus, recurring, topics)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(userId, language, at, session.declaredLevel, session.observedLevel,
      JSON.stringify(session.focus.slice(0, 3)), JSON.stringify(session.recurring.slice(0, 5)), JSON.stringify(session.topics.slice(0, 5)));
    store.prepare(`DELETE FROM language_progress WHERE user_id = ? AND target_language = ? AND session_at NOT IN (
      SELECT session_at FROM language_progress WHERE user_id = ? AND target_language = ? ORDER BY session_at DESC LIMIT ?)`)
      .run(userId, language, userId, language, MAX_PROGRESS_SESSIONS);
  })();
}

function rows(userId: string, language: PracticeLanguage, limit = MAX_PROGRESS_SESSIONS): Row[] {
  return db().prepare(`SELECT session_at, declared_level, observed_level, focus, recurring, topics FROM language_progress
    WHERE user_id = ? AND target_language = ? ORDER BY session_at DESC LIMIT ?`).all(userId, language, limit) as Row[];
}

/** Memory passed to the teacher, and topics of the last three sessions to avoid repeating them. */
export function languageMemory(userId: string, language: PracticeLanguage): { memory: LanguageMemory | undefined; recentTopics: Set<string> } {
  const history = rows(userId, language);
  if (!history.length) return { memory: undefined, recentTopics: new Set() };
  const recurring = new Map<string, number>();
  for (const row of history.slice(0, 5)) for (const item of list(row.recurring, 5)) recurring.set(item, (recurring.get(item) ?? 0) + 1);
  return {
    memory: {
      sessions: history.length,
      observedLevel: history.find((row) => row.observed_level)?.observed_level ?? null,
      focus: list(history[0].focus, 3),
      recurring: [...recurring.entries()].sort((a, b) => b[1] - a[1]).map(([item]) => item).slice(0, 5),
    },
    recentTopics: new Set(history.slice(0, 3).flatMap((row) => list(row.topics, 5))),
  };
}

/** One line per language for the access response: « Espagnol · B1 observé · 4 sessions ». */
export function languageProgressSummary(userId: string): Array<{ language: string; sessions: number; observedLevel: string | null; lastAt: number }> {
  const summary = db().prepare(`SELECT target_language AS language, COUNT(*) AS sessions, MAX(session_at) AS lastAt FROM language_progress
    WHERE user_id = ? GROUP BY target_language ORDER BY lastAt DESC`).all(userId) as Array<{ language: string; sessions: number; lastAt: number }>;
  return summary.map((item) => ({
    ...item,
    observedLevel: (db().prepare(`SELECT observed_level FROM language_progress WHERE user_id = ? AND target_language = ? AND observed_level IS NOT NULL
      ORDER BY session_at DESC LIMIT 1`).get(userId, item.language) as { observed_level: string } | undefined)?.observed_level ?? null,
  }));
}

/** « Effacer ma progression »: one language, or every language when none is given. */
export function clearLanguageProgress(userId: string, language?: PracticeLanguage): number {
  const statement = language
    ? db().prepare("DELETE FROM language_progress WHERE user_id = ? AND target_language = ?").run(userId, language)
    : db().prepare("DELETE FROM language_progress WHERE user_id = ?").run(userId);
  return statement.changes;
}

/** Closes the database, for tests and shutdown. */
export function closeLanguageProgress(): void {
  database?.close();
  database = databaseFile = undefined;
}

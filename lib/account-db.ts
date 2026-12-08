import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const globalState = globalThis as typeof globalThis & { __kayaxAccountDb?: Database.Database };

export function accountDb(): Database.Database {
  if (globalState.__kayaxAccountDb) return globalState.__kayaxAccountDb;
  const fallback = path.join(path.dirname(process.env.VIBETEST_DB_PATH || path.join(process.cwd(), ".data", "vibetest.sqlite")), "accounts.sqlite");
  const filename = process.env.KAYAX_ACCOUNT_DB_PATH || fallback;
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS labs_account (
    user_id TEXT PRIMARY KEY,
    trial_used INTEGER NOT NULL DEFAULT 0,
    gemini_key TEXT,
    gemini_key_hint TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS labs_guest_trial (
    visitor_id TEXT PRIMARY KEY,
    used_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS labs_desktop_trial (
    device_hash TEXT PRIMARY KEY,
    used_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS labs_like (
    app TEXT NOT NULL,
    identity_kind TEXT NOT NULL CHECK(identity_kind IN ('guest', 'user')),
    identity_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(app, identity_kind, identity_id)
  );
  CREATE INDEX IF NOT EXISTS labs_like_app ON labs_like(app);
  CREATE TABLE IF NOT EXISTS store_trial (
    device_hash TEXT PRIMARY KEY,
    user_id TEXT,
    started_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ai_usage (
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    app TEXT NOT NULL,
    day TEXT NOT NULL,
    requests INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, provider, app, day)
  );
  CREATE TABLE IF NOT EXISTS store_subscription (
    user_id TEXT PRIMARY KEY,
    plan TEXT NOT NULL CHECK(plan IN ('monthly', 'yearly')),
    status TEXT NOT NULL,
    current_period_end INTEGER NOT NULL,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    updated_at INTEGER NOT NULL
  );`);
  globalState.__kayaxAccountDb = db;
  return db;
}

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { seed } from "./seed";

declare global {
  var __kayafamilyDb: Database.Database | undefined;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'saas',
  status TEXT NOT NULL DEFAULT 'active',
  health TEXT NOT NULL DEFAULT 'good',
  summary TEXT NOT NULL DEFAULT '',
  objective TEXT NOT NULL DEFAULT '',
  next_milestone TEXT NOT NULL DEFAULT '',
  milestone_date TEXT,
  gradient TEXT NOT NULL DEFAULT 'cobalt',
  repo TEXT,
  folder TEXT,
  url TEXT,
  stack TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo',
  priority INTEGER NOT NULL DEFAULT 2,
  due TEXT,
  recurrence TEXT,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id, status);
CREATE INDEX IF NOT EXISTS tasks_due ON tasks(status, due);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'note',
  tags TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  google_id TEXT,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_start ON events(starts_at);
CREATE TABLE IF NOT EXISTS content_items (
  id TEXT PRIMARY KEY,
  network TEXT NOT NULL,
  title TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'idea',
  planned_for TEXT,
  link TEXT,
  notes TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  quarter TEXT NOT NULL,
  title TEXT NOT NULL,
  key_results TEXT NOT NULL DEFAULT '',
  progress INTEGER NOT NULL DEFAULT 0,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY,
  decided_on TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  alternatives TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  mission TEXT NOT NULL DEFAULT '',
  amount_eur INTEGER,
  status TEXT NOT NULL DEFAULT 'lead',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'owner',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shadow_memory (
  id TEXT PRIMARY KEY,
  fact TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'shadow',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shadow_conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'Nouvelle conversation',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shadow_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES shadow_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tool_calls TEXT NOT NULL DEFAULT '[]',
  provider TEXT,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shadow_messages_conv ON shadow_messages(conversation_id, created_at);
CREATE TABLE IF NOT EXISTS shadow_actions (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  tool TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  level TEXT NOT NULL DEFAULT 'autonomous',
  status TEXT NOT NULL DEFAULT 'done',
  conversation_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shadow_actions_at ON shadow_actions(created_at);
CREATE TABLE IF NOT EXISTS briefs (day TEXT PRIMARY KEY, body TEXT NOT NULL, provider TEXT, model TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(entity UNINDEXED, entity_id UNINDEXED, title, body, tokenize = 'unicode61 remove_diacritics 2');
`;

const INDEXED: Array<[table: string, entity: string, title: string, body: string]> = [
  ["projects", "project", "name", "summary || ' ' || objective || ' ' || next_milestone || ' ' || stack"],
  ["tasks", "task", "title", "notes"],
  ["notes", "note", "title", "body || ' ' || tags"],
  ["content_items", "content", "title", "network || ' ' || notes"],
  ["goals", "goal", "title", "key_results"],
  ["decisions", "decision", "decision", "reason || ' ' || alternatives"],
  ["shadow_memory", "memory", "fact", "source"],
  ["events", "event", "title", "starts_at"],
  ["clients", "client", "name", "mission || ' ' || contact"],
];

function triggers() {
  return INDEXED.map(([table, entity, title, body]) => {
    const values = (row: string) =>
      `'${entity}', ${row}.id, ${row}.${title}, ${body.replace(/\b(summary|objective|next_milestone|stack|notes|body|tags|network|key_results|reason|alternatives|source|starts_at|mission|contact)\b/g, `${row}.$1`)}`;
    return `
CREATE TRIGGER IF NOT EXISTS ${table}_ai AFTER INSERT ON ${table} BEGIN
  INSERT INTO search_index(entity, entity_id, title, body) VALUES (${values("new")});
END;
CREATE TRIGGER IF NOT EXISTS ${table}_au AFTER UPDATE ON ${table} BEGIN
  DELETE FROM search_index WHERE entity = '${entity}' AND entity_id = old.id;
  INSERT INTO search_index(entity, entity_id, title, body) VALUES (${values("new")});
END;
CREATE TRIGGER IF NOT EXISTS ${table}_ad AFTER DELETE ON ${table} BEGIN
  DELETE FROM search_index WHERE entity = '${entity}' AND entity_id = old.id;
END;`;
  }).join("\n");
}

export function databasePath() {
  return process.env.KAYAFAMILY_DB_PATH || path.join(process.cwd(), ".data", "kayafamily.sqlite");
}

export function openDatabase(filename = databasePath()) {
  if (filename !== ":memory:") mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 2000");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  db.exec(triggers());
  const seeded = db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get();
  if (!seeded) {
    db.transaction(() => {
      seed(db);
      db.prepare("INSERT INTO meta VALUES ('seeded', ?)").run(String(Date.now()));
    })();
  }
  return db;
}

export function db() {
  return (globalThis.__kayafamilyDb ??= openDatabase());
}

/** Swap the shared connection, for tests. */
export function setDatabase(instance: Database.Database) {
  globalThis.__kayafamilyDb = instance;
}

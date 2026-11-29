import "server-only";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { accountDb } from "@/lib/account-db";

export const SESSION_MS = 24 * 60 * 60 * 1000;
const MAX_REQUESTS = 20;
type Session = { id: string; visitor_id: string; user_id: string | null; document_id: string; expires: number; requests: number; locked_until: number; local_mode: number };
function db() {
  const database = accountDb();
  database.exec(`CREATE TABLE IF NOT EXISTS vibepdf_session (
    id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, user_id TEXT, document_id TEXT NOT NULL,
    expires INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0
  ); CREATE INDEX IF NOT EXISTS vibepdf_session_expiry ON vibepdf_session(expires);`);
  if (!(database.prepare("PRAGMA table_info(vibepdf_session)").all() as { name: string }[]).some(column => column.name === "local_mode")) {
    database.exec("ALTER TABLE vibepdf_session ADD COLUMN local_mode INTEGER NOT NULL DEFAULT 0");
  }
  return database;
}

export function createPdfSession(request: NextRequest, visitorId: string, userId: string | null, documentId: string, localMode = false) {
  const database = db();
  return database.transaction(() => {
    database.prepare("DELETE FROM vibepdf_session WHERE expires < ?").run(Date.now());
    void request;
    const session = { id: randomUUID(), expires: localMode ? Number.MAX_SAFE_INTEGER : Date.now() + SESSION_MS };
    database.prepare("INSERT INTO vibepdf_session (id,visitor_id,user_id,document_id,expires,local_mode) VALUES (?,?,?,?,?,?)")
      .run(session.id, visitorId, userId, documentId, session.expires, Number(localMode));
    return session;
  }).immediate();
}

export function claimPdfSession(id: string, visitorId: string, userId: string | null, documentId: string, localMode = false) {
  const database = db();
  return database.transaction(() => {
    const session = database.prepare("SELECT * FROM vibepdf_session WHERE id = ?").get(id) as Session | undefined;
    if (!session || session.visitor_id !== visitorId || session.document_id !== documentId) throw new Error("INVALID_SESSION");
    if (Boolean(session.local_mode) !== localMode) throw new Error("INVALID_SESSION");
    if (session.expires <= Date.now()) throw new Error("INVALID_SESSION");
    // A public session may be finished after sign-in, but a personal session requires its original account.
    if (session.user_id && session.user_id !== userId) throw new Error("SIGN_IN_REQUIRED");
    if (!localMode && session.user_id && session.requests >= MAX_REQUESTS) throw new Error("SESSION_LIMIT");
    if (session.locked_until > Date.now()) throw new Error("SESSION_BUSY");
    const lease = Date.now() + 240_000;
    database.prepare("UPDATE vibepdf_session SET requests = requests + 1, locked_until = ? WHERE id = ?").run(lease, id);
    return { userId: session.user_id, lease, expires: session.expires, localMode };
  }).immediate();
}

export function releasePdfSession(id: string, lease: number) {
  db().prepare("UPDATE vibepdf_session SET locked_until = 0 WHERE id = ? AND locked_until = ?").run(id, lease);
}

export function closePdfSession(id: string, visitorId: string) {
  db().prepare("DELETE FROM vibepdf_session WHERE id = ? AND visitor_id = ?").run(id, visitorId);
}

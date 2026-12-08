import "server-only";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { accountDb } from "@/lib/account-db";
import { consumeTrial, desktopTrialDevice, trialAvailable } from "@/lib/labs-account";
import { assertStoreAccess } from "@/lib/store-access";

export const SESSION_MS = 24 * 60 * 60 * 1000;
const MAX_REQUESTS = 20;
type Session = { id: string; visitor_id: string; user_id: string | null; document_id: string; expires: number; requests: number; locked_until: number; local_mode: number; desktop_device: string | null; desktop_job: string | null };
const initialized = new WeakSet<ReturnType<typeof accountDb>>();
function db() {
  const database = accountDb();
  if (initialized.has(database)) return database;
  database.exec(`CREATE TABLE IF NOT EXISTS vibepdf_session (
    id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, user_id TEXT, document_id TEXT NOT NULL,
    expires INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0
  ); CREATE INDEX IF NOT EXISTS vibepdf_session_expiry ON vibepdf_session(expires);`);
  database.transaction(() => {
    const columns = new Set((database.prepare("PRAGMA table_info(vibepdf_session)").all() as { name: string }[]).map(column => column.name));
    if (!columns.has("local_mode")) database.exec("ALTER TABLE vibepdf_session ADD COLUMN local_mode INTEGER NOT NULL DEFAULT 0");
    if (!columns.has("desktop_device")) database.exec("ALTER TABLE vibepdf_session ADD COLUMN desktop_device TEXT");
    if (!columns.has("desktop_job")) database.exec("ALTER TABLE vibepdf_session ADD COLUMN desktop_job TEXT");
  }).immediate();
  initialized.add(database);
  return database;
}

export function createPdfSession(request: NextRequest, visitorId: string, userId: string | null, documentId: string, localMode = false, device: string | null = null) {
  const database = db();
  return database.transaction(() => {
    database.prepare("DELETE FROM vibepdf_session WHERE expires < ?").run(Date.now());
    assertStoreAccess(device, userId);
    if (device && !userId && !trialAvailable(request, visitorId, null)) throw new Error("ACCOUNT_REQUIRED");
    const session = { id: randomUUID(), expires: localMode ? Number.MAX_SAFE_INTEGER : Date.now() + SESSION_MS };
    database.prepare("INSERT INTO vibepdf_session (id,visitor_id,user_id,document_id,expires,local_mode,desktop_device) VALUES (?,?,?,?,?,?,?)")
      .run(session.id, visitorId, userId, documentId, session.expires, Number(localMode), device);
    return session;
  }).immediate();
}

export function claimPdfSession(id: string, visitorId: string, userId: string | null, documentId: string, localMode = false, device: string | null = null) {
  const database = db();
  return database.transaction(() => {
    const session = database.prepare("SELECT * FROM vibepdf_session WHERE id = ?").get(id) as Session | undefined;
    if (!session || session.visitor_id !== visitorId || session.document_id !== documentId) throw new Error("INVALID_SESSION");
    if (Boolean(session.local_mode) !== localMode || session.desktop_device !== device) throw new Error("INVALID_SESSION");
    if (session.expires <= Date.now()) throw new Error("INVALID_SESSION");
    if (session.user_id && session.user_id !== userId) throw new Error("SIGN_IN_REQUIRED");
    if (device && userId && !session.user_id) throw new Error("INVALID_SESSION");
    if (!localMode && session.user_id && session.requests >= MAX_REQUESTS) throw new Error("SESSION_LIMIT");
    if (session.locked_until > Date.now()) throw new Error("SESSION_BUSY");
    const lease = Date.now() + 240_000;
    database.prepare("UPDATE vibepdf_session SET requests = requests + 1, locked_until = ? WHERE id = ?").run(lease, id);
    return { userId: session.user_id, lease, expires: session.expires, localMode, desktopJob: session.desktop_job };
  }).immediate();
}

export function grantPdfDesktopTrial(request: NextRequest, visitorId: string, id: string, lease: number, jobId: string): boolean {
  const database = db();
  return database.transaction(() => {
    const session = database.prepare("SELECT * FROM vibepdf_session WHERE id = ? AND visitor_id = ? AND locked_until = ?")
      .get(id, visitorId, lease) as Session | undefined;
    if (!session?.desktop_device || session.desktop_device !== desktopTrialDevice(request) ||
        session.expires <= Date.now() || lease <= Date.now() || session.user_id) throw new Error("INVALID_SESSION");
    if (session.desktop_job === jobId) return false;
    if (session.desktop_job || !consumeTrial(request, visitorId, null)) throw new Error("ACCOUNT_REQUIRED");
    database.prepare("UPDATE vibepdf_session SET desktop_job = ? WHERE id = ?").run(jobId, id);
    return true;
  }).immediate();
}

export function releasePdfSession(id: string, lease: number) {
  db().prepare("UPDATE vibepdf_session SET locked_until = 0 WHERE id = ? AND locked_until = ?").run(id, lease);
}

export function closePdfSession(id: string, visitorId: string) {
  db().prepare("DELETE FROM vibepdf_session WHERE id = ? AND visitor_id = ?").run(id, visitorId);
}

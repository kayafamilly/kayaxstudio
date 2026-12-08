import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { cosine } from "./fusion";
import type { Detection, Label, Neighbor } from "./contracts";
import { unlimitedLocalTester } from "./local-testing";

let database: Database.Database | undefined;
export function detectorDb() {
  if (database) return database;
  const file = process.env.VIBEDETECTOR_DB_PATH || path.join(process.cwd(), ".data", "vibedetector.sqlite");
  mkdirSync(path.dirname(file), { recursive: true });
  database = new Database(file);
  database.pragma("journal_mode = WAL");
  database.exec(`CREATE TABLE IF NOT EXISTS detector_run(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_hash TEXT NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL, result TEXT, truth TEXT, note TEXT);
    CREATE INDEX IF NOT EXISTS detector_run_day ON detector_run(day);
    CREATE TABLE IF NOT EXISTS detector_lock(id INTEGER PRIMARY KEY CHECK(id=1), owner TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS detector_reference(image_hash TEXT PRIMARY KEY, model TEXT NOT NULL, label TEXT NOT NULL, source TEXT NOT NULL, rights TEXT NOT NULL, vector TEXT NOT NULL);`);
  return database;
}
function positiveLimit(raw: string | undefined, fallback: number) {
  const n = Number(raw); return Number.isInteger(n) && n > 0 && n <= 1000 ? n : fallback;
}
export function reserve(id: string, userId: string, hash: string) {
  const db = detectorDb();
  db.transaction(() => {
    const now = Date.now();
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    db.prepare("DELETE FROM detector_run WHERE created_at < ?").run(now - 30 * 86400000);
    const total = (db.prepare("SELECT count(*) n FROM detector_run WHERE day=?").get(day) as { n: number }).n;
    const own = (db.prepare("SELECT count(*) n FROM detector_run WHERE day=? AND user_id=?").get(day, userId) as { n: number }).n;
    if (!unlimitedLocalTester(userId) && (total >= positiveLimit(process.env.VIBEDETECTOR_DAILY_LIMIT, 50) || own >= positiveLimit(process.env.VIBEDETECTOR_USER_DAILY_LIMIT, 20))) throw new Error("DAILY_LIMIT");
    const lock = db.prepare("SELECT expires FROM detector_lock WHERE id=1").get() as { expires: number } | undefined;
    if (lock && lock.expires > now) throw new Error("DETECTOR_BUSY");
    db.prepare("INSERT OR REPLACE INTO detector_lock VALUES (1,?,?)").run(id, now + 360000);
    // Failed requests remain counted: retries cannot bypass the API spending limit.
    db.prepare("INSERT INTO detector_run(id,user_id,image_hash,day,created_at) VALUES (?,?,?,?,?)").run(id, userId, hash, day, now);
  }).immediate();
}
export function release(id: string) { detectorDb().prepare("DELETE FROM detector_lock WHERE owner=?").run(id); }
export function saveResult(userId: string, result: Detection) { detectorDb().prepare("UPDATE detector_run SET result=? WHERE id=? AND user_id=?").run(JSON.stringify(result), result.id, userId); }
export function saveFeedback(userId: string, id: string, truth: Label, note: string) {
  if (!detectorDb().prepare("UPDATE detector_run SET truth=?,note=? WHERE id=? AND user_id=? AND result IS NOT NULL").run(truth, note, id, userId).changes) throw new Error("NOT_FOUND");
}
export function nearest(vector: number[], model: string, hash: string): { count: number; neighbors: Neighbor[] } {
  const rows = detectorDb().prepare("SELECT label,source,vector FROM detector_reference WHERE model=? AND image_hash != ? LIMIT 1000").all(model, hash) as { label: Exclude<Label, "uncertain">; source: string; vector: string }[];
  const neighbors = rows.map(r => ({ label: r.label, source: r.source, similarity: cosine(vector, JSON.parse(r.vector)) })).sort((a, b) => b.similarity - a.similarity).slice(0, 5);
  return { count: rows.length, neighbors };
}
export function addReference(hash: string, model: string, label: string, source: string, rights: string, vector: number[]) {
  const db = detectorDb();
  if ((db.prepare("SELECT count(*) n FROM detector_reference").get() as { n: number }).n >= 1000 && !db.prepare("SELECT 1 FROM detector_reference WHERE image_hash=?").get(hash)) throw new Error("REFERENCE_LIMIT");
  db.prepare("INSERT OR REPLACE INTO detector_reference VALUES (?,?,?,?,?,?)").run(hash, model, label, source, rights, JSON.stringify(vector));
}
export function exportRuns(userId: string) {
  return detectorDb().prepare("SELECT id,image_hash,created_at,result,truth,note FROM detector_run WHERE user_id=? AND result IS NOT NULL ORDER BY created_at DESC LIMIT 2000").all(userId) as { id: string; image_hash: string; created_at: number; result: string; truth: string | null; note: string | null }[];
}

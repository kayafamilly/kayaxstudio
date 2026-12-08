import { detectorDb } from "../app_store/VibeDetector/store";
const db = detectorDb();
const removed = db.prepare("DELETE FROM detector_run WHERE created_at < ?").run(Date.now() - 30 * 86400000).changes;
db.prepare("DELETE FROM detector_lock WHERE expires < ?").run(Date.now());
db.pragma("wal_checkpoint(TRUNCATE)");
db.close();
console.log(`VibeDetector: ${removed} expired test results removed.`);

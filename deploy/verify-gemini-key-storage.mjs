import { createDecipheriv, timingSafeEqual } from "node:crypto";
import Database from "better-sqlite3";

const email = process.argv[2];
const dbPath = process.env.KAYAX_ACCOUNT_DB_PATH;
const encryptionKey = Buffer.from(process.env.KAYAX_KEY_ENCRYPTION_KEY || "", "base64url");
if (!email || !dbPath || encryptionKey.length !== 32) throw new Error("Storage verification configuration is incomplete");

const db = new Database(dbPath, { readonly: true, fileMustExist: true });
try {
  const row = db.prepare(`SELECT user.id AS user_id, labs_account.gemini_key, labs_account.gemini_key_hint
    FROM user LEFT JOIN labs_account ON labs_account.user_id = user.id
    WHERE lower(user.email) = lower(?)`).get(email);
  if (!row) {
    console.log(JSON.stringify({ accountFound: false, keySaved: false }));
    process.exitCode = 2;
  } else if (!row.gemini_key) {
    console.log(JSON.stringify({ accountFound: true, keySaved: false }));
  } else {
    const packed = Buffer.from(row.gemini_key, "base64url");
    if (packed.length < 29) throw new Error("Stored key is incomplete");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, packed.subarray(0, 12));
    decipher.setAAD(Buffer.from(row.user_id));
    decipher.setAuthTag(packed.subarray(12, 28));
    const key = Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]);
    const hint = Buffer.from(row.gemini_key_hint || "");
    const ending = key.subarray(-hint.length);
    const hintMatches = hint.length === 4 && ending.length === hint.length && timingSafeEqual(ending, hint);
    console.log(JSON.stringify({ accountFound: true, keySaved: true, keyDecryptable: true, hintMatches }));
    if (!hintMatches) process.exitCode = 3;
    key.fill(0);
  }
} finally {
  db.close();
}

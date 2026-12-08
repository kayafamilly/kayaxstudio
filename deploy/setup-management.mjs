/** Reads the initial password from stdin; never put credentials in argv, source or logs. */
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { getMigrations } from "better-auth/db/migration";
import { hashPassword } from "better-auth/crypto";
import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
loadEnvConfig(process.cwd(), false);
const filename = process.env.KAYAX_MANAGEMENT_DB_PATH;
if (!filename || !process.env.KAYAX_MANAGEMENT_SECRET)
  throw new Error("Management environment is missing");
mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
const db = new Database(filename);
db.pragma("journal_mode = WAL");
const options = {
  database: db,
  secret: process.env.KAYAX_MANAGEMENT_SECRET,
  baseURL: process.env.NEXT_PUBLIC_SITE_URL,
  basePath: "/api/management/auth",
  emailAndPassword: { enabled: true, disableSignUp: true },
  rateLimit: { enabled: true, storage: "database" },
};
await (await getMigrations(options)).runMigrations();
if (db.prepare("SELECT 1 FROM user WHERE id='kayax-owner'").get()) {
  console.log("Administrator already exists; credentials unchanged.");
} else {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk.toString();
    if (input.length > 512) throw new Error("Invalid credential length");
  }
  const password = input.trim();
  if (password.length < 12)
    throw new Error("A password of at least 12 characters is required");
  const hash = await hashPassword(password),
    now = Date.now();
  db.transaction(() => {
    if (db.prepare("SELECT count(*) AS count FROM user").get().count !== 0)
      throw new Error("Unexpected existing management users");
    db.prepare(
      "INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)",
    ).run(
      "kayax-owner",
      "Administrateur",
      "kayaxstudio@gmail.com",
      1,
      now,
      now,
    );
    db.prepare(
      "INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)",
    ).run(
      "kayax-owner-credential",
      "kayax-owner",
      "credential",
      "kayax-owner",
      hash,
      now,
      now,
    );
  })();
  console.log("Administrator installed with a hashed password.");
}
chmodSync(filename, 0o600);
db.close();

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";

async function main() {
  const directory = mkdtempSync(
    path.join(os.tmpdir(), "kayax-management-test-"),
  );
  Object.assign(process.env, {
    KAYAX_ANALYTICS_DB_PATH: path.join(directory, "analytics.sqlite"),
    KAYAX_MANAGEMENT_DB_PATH: path.join(directory, "management.sqlite"),
    KAYAX_ACCOUNT_DB_PATH: path.join(directory, "accounts.sqlite"),
    PUBLIC_REVIEWS_DB_PATH: path.join(directory, "reviews.sqlite"),
    KAYAX_MANAGEMENT_SECRET: randomBytes(32).toString("hex"),
    KAYAX_ANALYTICS_SECRET: randomBytes(32).toString("hex"),
    KAYAX_ANALYTICS_ENABLED: "true",
    NEXT_PUBLIC_SITE_URL: "https://kayaxstudio.com",
  });
  const seed = spawnSync(process.execPath, ["deploy/setup-management.mjs"], {
    env: process.env,
    input: "Test-password-only-2026\n",
    encoding: "utf8",
  });
  assert.equal(
    seed.status,
    0,
    "Isolated management bootstrap must succeed: " + seed.stderr,
  );
  const accounts = new Database(process.env.KAYAX_ACCOUNT_DB_PATH!);
  accounts.exec(`CREATE TABLE user(id TEXT,name TEXT,email TEXT,emailVerified INTEGER,createdAt INTEGER,acquisitionSource TEXT,newsletterConsent INTEGER);
    CREATE TABLE labs_account(user_id TEXT,trial_used INTEGER,gemini_key TEXT);
    CREATE TABLE labs_like(app TEXT,identity_kind TEXT,identity_id TEXT,created_at INTEGER);`);
  accounts
    .prepare("INSERT INTO user VALUES(?,?,?,?,?,?,?)")
    .run("u1", "Alice", "alice@example.test", 1, Date.now(), "instagram", 0);
  accounts
    .prepare("INSERT INTO labs_account VALUES(?,?,?)")
    .run("u1", 1, "PRIVATE_KEY_MUST_NOT_APPEAR");
  accounts
    .prepare("INSERT INTO labs_like VALUES(?,?,?,?)")
    .run("VibeTest", "user", "u1", Date.now());
  accounts.close();
  const reviews = new Database(process.env.PUBLIC_REVIEWS_DB_PATH!);
  reviews.exec(
    "CREATE TABLE public_reviews(app TEXT,quote TEXT,created_at INTEGER,user_id TEXT)",
  );
  reviews
    .prepare("INSERT INTO public_reviews VALUES(?,?,?,?)")
    .run("VibeTest", "Avis public", Date.now(), "u1");
  reviews.close();
  const {
    analyticsDb,
    audienceIdentity,
    recordAudience,
    recordOperation,
    parisDay,
  } = await import("../lib/management/analytics");
  const { managementData, period } = await import("../lib/management/data");
  const { managementAuth, administrator } = await import(
    "../lib/management/auth"
  );
  const { GET } = await import("../app/api/management/data/route");
  const { POST: authRoute } = await import(
    "../app/api/management/auth/[...all]/route"
  );
  const identity = audienceIdentity(undefined),
    same = audienceIdentity(identity.cookie);
  assert.equal(identity.id, same.id);
  assert.equal(
    identity.expiry,
    same.expiry,
    "Cookie expiry must not extend on visit",
  );
  assert.notEqual(
    audienceIdentity(identity.cookie.replace(/.$/, "z")).id,
    identity.id,
  );
  assert.notEqual(
    audienceIdentity(identity.cookie, identity.expiry + 1).id,
    identity.id,
  );
  const one = {
    id: randomUUID(),
    kind: "page_view" as const,
    dimension: "/fr/labs",
    visitor: identity.id,
    device: "Mobile",
    source: "instagram.com",
  };
  recordAudience(one);
  recordAudience(one);
  recordAudience({ ...one, id: randomUUID(), dimension: "/en" });
  recordOperation("session_authorized", "VibeTest", "u1", "session1");
  recordOperation("session_connected", "VibeTest", "u1", "session1");
  recordOperation("session_connected", "VibeTest", "u1", "session1");
  recordOperation("quota_blocked", "VibeTest", "u1");
  const query = new URLSearchParams({
    view: "users",
    from: parisDay(),
    to: parisDay(),
    userId: "u1",
  });
  const result = managementData(query);
  assert.equal(result.visitors, 1);
  assert.equal(result.views, 2);
  assert.equal(result.visits, 1);
  assert.equal(result.accounts?.total, 1);
  assert.equal(result.accounts?.new, 1);
  assert.equal(result.accounts?.configured, 1);
  assert.equal(result.labs[0].authorized, 1);
  assert.equal(result.labs[0].connected, 1);
  assert.equal(result.labs[0].quotas, 1);
  assert.equal(result.labs[0].likes, 1);
  assert.equal(result.labs[0].reviews, 1);
  assert(!JSON.stringify(result).includes("PRIVATE_KEY_MUST_NOT_APPEAR"));
  assert.equal(result.comparison, null, "No invented previous history");
  assert.equal(
    period(new URLSearchParams({ from: "2026-03-29", to: "2026-03-29" })).end -
      period(new URLSearchParams({ from: "2026-03-29", to: "2026-03-29" }))
        .start,
    23 * 3600000,
    "Paris summer-time transition",
  );
  assert.throws(() =>
    period(new URLSearchParams({ from: "2026-02-30", to: "2026-03-02" })),
  );
  assert.throws(() =>
    period(new URLSearchParams({ from: "2026-10-05", to: "2026-10-04" })),
  );
  const db = analyticsDb();
  const columns = db.prepare("PRAGMA table_info(audience_days)").all() as {
    name: string;
  }[];
  assert.deepEqual(
    columns.map((c) => c.name),
    ["day", "visitor"],
    "Audience identifiers must have no page or user mapping",
  );
  assert.equal(
    (
      db.prepare("SELECT visitor FROM audience_days").get() as {
        visitor: string;
      }
    ).visitor.includes(identity.id),
    false,
  );
  assert.equal(
    (await GET(new Request("https://kayaxstudio.com/api/management/data")))
      .status,
    401,
  );
  const auth = managementAuth();
  const send = (
    endpoint: string,
    body: unknown,
    cookie = "",
    ip = "192.0.2.1",
  ) =>
    authRoute(
      new Request(`https://kayaxstudio.com/api/management/auth/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://kayaxstudio.com",
          Cookie: cookie,
          "x-real-ip": ip,
        },
        body: JSON.stringify(body),
      }),
    );
  assert.equal(
    (
      await send("sign-up/email", {
        email: "other@example.test",
        password: "Another-test-only-123",
        name: "Other",
      })
    ).status,
    404,
  );
  assert(
    !(await administrator(
      new Headers({ cookie: "better-auth.session_token=fake-public-account" }),
    )),
  );
  const { betterAuth } = await import("better-auth");
  const { getMigrations } = await import("better-auth/db/migration");
  const publicDb = new Database(path.join(directory, "public-auth.sqlite"));
  const publicOptions = { database: publicDb, secret: randomBytes(32).toString("hex"), baseURL: "https://kayaxstudio.com", emailAndPassword: { enabled: true } };
  await (await getMigrations(publicOptions)).runMigrations();
  const publicAuth = betterAuth(publicOptions);
  const publicSignup = await publicAuth.handler(new Request("https://kayaxstudio.com/api/auth/sign-up/email", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://kayaxstudio.com" }, body: JSON.stringify({ name: "Public user", email: "public@example.test", password: "Public-test-only-2026" }) }));
  assert.equal(publicSignup.status, 200);
  const publicCookie = publicSignup.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
  assert(await publicAuth.api.getSession({ headers: new Headers({ cookie: publicCookie }) }), "Valid public account session");
  assert(!await administrator(new Headers({ cookie: publicCookie })), "A valid public account must not authorize management");
  const login = await send("sign-in/email", {
    email: "kayaxstudio@gmail.com",
    password: "Test-password-only-2026",
    rememberMe: false,
  });
  assert.equal(login.status, 200, "Admin login");
  const cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  assert(cookie.includes("kayax-management"));
  assert(!cookie.includes("better-auth.session_token"));
  const session = await administrator(new Headers({ cookie }));
  assert(session);
  assert(
    session.session.expiresAt.getTime() - Date.now() <= 8 * 3600000 + 1000,
  );
  assert.equal(
    (
      await GET(
        new Request("https://kayaxstudio.com/api/management/data", {
          headers: { cookie },
        }),
      )
    ).status,
    200,
  );
  const csrf = await auth.handler(
    new Request("https://kayaxstudio.com/api/management/auth/sign-out", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
        cookie,
      },
      body: "{}",
    }),
  );
  assert.equal(csrf.status, 403);
  assert.equal((await send("sign-out", {}, cookie)).status, 200);
  assert(
    !(await administrator(new Headers({ cookie }))),
    "Logout revokes the session",
  );
  const login2 = await send("sign-in/email", {
    email: "kayaxstudio@gmail.com",
    password: "Test-password-only-2026",
  });
  assert.equal(login2.status, 200);
  const cookie2 = login2.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const adminDb = new Database(process.env.KAYAX_MANAGEMENT_DB_PATH!);
  adminDb.prepare("UPDATE session SET expiresAt=?").run(Date.now() - 1);
  assert(
    !(await administrator(new Headers({ cookie: cookie2 }))),
    "Expired sessions are refused",
  );
  let limited = false;
  for (let i = 0; i < 7; i++) {
    const r = await send(
      "sign-in/email",
      { email: "kayaxstudio@gmail.com", password: "Wrong-test-only" },
      "",
      "192.0.2.22",
    );
    if (r.status === 429) limited = true;
    else assert.notEqual(r.status, 200);
  }
  assert(limited, "Password attempts are limited");
  assert.equal(
    (adminDb.prepare("SELECT count(*) AS n FROM user").get() as { n: number })
      .n,
    1,
  );
  adminDb.close();
  publicDb.close();
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all() as { name: string }[];
  assert(
    !tables.some((t) => t.name === "user"),
    "Analytics and credentials use separate databases",
  );
  db.close();
  // Tests use only this newly created directory, never production databases.
  if (process.platform !== "win32")
    rmSync(directory, { recursive: true, force: true });
  console.log(
    "PASS: isolated authentication, authorization, logout, expiry, rate limiting, anonymous counts, deduplication, Paris dates and secret exclusion.",
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.stack : "Management checks failed.",
  );
  process.exitCode = 1;
});

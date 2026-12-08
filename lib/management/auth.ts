import { betterAuth } from "better-auth";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

let instance: ReturnType<typeof createManagementAuth> | undefined;
export function managementAuth() {
  return (instance ??= createManagementAuth());
}
function createManagementAuth() {
  const filename =
    process.env.KAYAX_MANAGEMENT_DB_PATH ||
    path.join(process.cwd(), ".data", "management.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 1000");
  const secret = process.env.KAYAX_MANAGEMENT_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("Management authentication is not configured");
  return betterAuth({
    database: db,
    baseURL: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    basePath: "/api/management/auth",
    secret,
    emailAndPassword: { enabled: true, disableSignUp: true, autoSignIn: false },
    session: {
      expiresIn: 8 * 3600,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (data) => ({
            data: {
              ...data,
              expiresAt: new Date(
                Math.min(
                  new Date(data.expiresAt).getTime(),
                  Date.now() + 8 * 3600000,
                ),
              ),
            },
          }),
        },
      },
    },
    advanced: {
      cookiePrefix: "kayax-management",
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 30,
      customRules: { "/sign-in/email": { window: 60, max: 5 } },
    },
  });
}

export async function administrator(headers: Headers) {
  try {
    const session = await managementAuth().api.getSession({ headers });
    if (
      !session ||
      session.user.id !== "kayax-owner" ||
      session.user.email !== "kayaxstudio@gmail.com" ||
      Date.now() - session.session.createdAt.getTime() >= 8 * 3600000
    )
      return null;
    return session;
  } catch {
    return null;
  }
}

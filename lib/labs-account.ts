import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { auth } from "./auth";
import { accountDb } from "./account-db";
import { recordAiUsage, type UsageApp } from "./ai-usage";
import { quotaRemaining, consumeQuota } from "@/app_store/vibetest/quota";
import { claimGuestReviews } from "@/app_store/reviews/server";

export const labApps = ["VibeTest", "VibeAR", "GmailVibe", "VibePDF", "Shadow", "Vocalia", "VibeMobileStudio", "Recruitment Agent"] as const;
export type LabApp = typeof labApps[number];
type AccountRow = { trial_used: number; gemini_key: string | null; gemini_key_hint: string | null };

export async function currentUser(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user.emailVerified ? session.user : null;
}

function ensureAccount(userId: string): AccountRow {
  const db = accountDb();
  db.prepare("INSERT OR IGNORE INTO labs_account (user_id, created_at) VALUES (?, ?)").run(userId, Date.now());
  return db.prepare("SELECT trial_used, gemini_key, gemini_key_hint FROM labs_account WHERE user_id = ?").get(userId) as AccountRow;
}

function encryptionKey(): Buffer {
  const raw = process.env.KAYAX_KEY_ENCRYPTION_KEY || "";
  const bytes = Buffer.from(raw, "base64url");
  if (bytes.length !== 32) throw new Error("KAYAX_KEY_ENCRYPTION_KEY must contain 32 base64url-encoded bytes");
  return bytes;
}

export function storeGeminiKey(userId: string, key: string): void {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(userId));
  const encrypted = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  const packed = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
  ensureAccount(userId);
  accountDb().prepare("UPDATE labs_account SET gemini_key = ?, gemini_key_hint = ? WHERE user_id = ?")
    .run(packed, key.slice(-4), userId);
}

export function getGeminiKey(userId: string, usage?: UsageApp): string | null {
  const packed = ensureAccount(userId).gemini_key;
  if (!packed) return null;
  if (usage) recordAiUsage(userId, usage);
  const bytes = Buffer.from(packed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

export function removeGeminiKey(userId: string): void {
  ensureAccount(userId);
  accountDb().prepare("UPDATE labs_account SET gemini_key = NULL, gemini_key_hint = NULL WHERE user_id = ?").run(userId);
}

export function accountStatus(userId: string): { keyHint: string | null; trialUsed: boolean } {
  const row = ensureAccount(userId);
  return { keyHint: row.gemini_key_hint, trialUsed: Boolean(row.trial_used) };
}

export function mergeGuest(visitorId: string, userId: string): void {
  const db = accountDb();
  db.transaction(() => {
    ensureAccount(userId);
    if (db.prepare("SELECT 1 FROM labs_guest_trial WHERE visitor_id = ?").get(visitorId)) {
      db.prepare("UPDATE labs_account SET trial_used = 1 WHERE user_id = ?").run(userId);
    }
    db.prepare("INSERT OR IGNORE INTO labs_like (app, identity_kind, identity_id, created_at) SELECT app, 'user', ?, created_at FROM labs_like WHERE identity_kind = 'guest' AND identity_id = ?").run(userId, visitorId);
    db.prepare("DELETE FROM labs_like WHERE identity_kind = 'guest' AND identity_id = ?").run(visitorId);
  })();
  claimGuestReviews(visitorId, userId);
}

export function desktopTrialDevice(request: Request): string | null {
  const device = request.headers.get("x-kayax-desktop-device");
  if (device === null) return null;
  if (!/^[a-f0-9]{64}$/.test(device)) throw new Error("INVALID_INPUT");
  const secret = process.env.VIBETEST_SIGNING_SECRET;
  if (!secret || secret.length < 32) throw new Error("Desktop trial signing secret is not configured");
  return createHmac("sha256", secret).update("kayaxstudio-desktop-trial:v1:").update(device).digest("hex");
}

export function rememberDesktopTrial(device: string, visitorId: string): void {
  accountDb().prepare(
    "INSERT OR IGNORE INTO labs_desktop_trial (device_hash, used_at) SELECT ?, used_at FROM labs_guest_trial WHERE visitor_id = ?",
  ).run(device, visitorId);
}

export function trialAvailable(request: NextRequest, visitorId: string, userId: string | null): boolean {
  const db = accountDb();
  const device = desktopTrialDevice(request);
  // Desktop users bring their own Google key: the studio-key guest trial is web only.
  if (device) return false;
  if (db.prepare("SELECT 1 FROM labs_guest_trial WHERE visitor_id = ?").get(visitorId)) {
    if (device) rememberDesktopTrial(device, visitorId);
    return false;
  }
  if (device && db.prepare("SELECT 1 FROM labs_desktop_trial WHERE device_hash = ?").get(device)) return false;
  if (userId && ensureAccount(userId).trial_used) return false;
  return quotaRemaining(request, visitorId) > 0;
}

export function consumeTrial(request: NextRequest, visitorId: string, userId: string | null): boolean {
  const db = accountDb();
  const device = desktopTrialDevice(request);
  return db.transaction(() => {
    if (!trialAvailable(request, visitorId, userId)) return false;
    if (!consumeQuota(request, visitorId)) return false;
    const usedAt = Date.now();
    db.prepare("INSERT INTO labs_guest_trial (visitor_id, used_at) VALUES (?, ?)").run(visitorId, usedAt);
    if (device) db.prepare("INSERT INTO labs_desktop_trial (device_hash, used_at) VALUES (?, ?)").run(device, usedAt);
    if (userId) {
      ensureAccount(userId);
      db.prepare("UPDATE labs_account SET trial_used = 1 WHERE user_id = ?").run(userId);
    }
    return true;
  }).immediate();
}

export function likeCounts(visitorId: string, userId: string | null) {
  const db = accountDb();
  const kind = userId ? "user" : "guest";
  const id = userId || visitorId;
  return Object.fromEntries(labApps.map((app) => {
    const count = (db.prepare("SELECT count(*) AS count FROM labs_like WHERE app = ?").get(app) as { count: number }).count;
    const liked = Boolean(db.prepare("SELECT 1 FROM labs_like WHERE app = ? AND identity_kind = ? AND identity_id = ?").get(app, kind, id));
    return [app, { count, liked }];
  })) as Record<LabApp, { count: number; liked: boolean }>;
}

export function toggleLike(app: LabApp, visitorId: string, userId: string | null) {
  const db = accountDb();
  const kind = userId ? "user" : "guest";
  const id = userId || visitorId;
  const existing = db.prepare("DELETE FROM labs_like WHERE app = ? AND identity_kind = ? AND identity_id = ?").run(app, kind, id);
  if (!existing.changes) db.prepare("INSERT INTO labs_like (app, identity_kind, identity_id, created_at) VALUES (?, ?, ?, ?)").run(app, kind, id, Date.now());
  return likeCounts(visitorId, userId)[app];
}

export function likedProjects(userId: string): LabApp[] {
  return (accountDb().prepare("SELECT app FROM labs_like WHERE identity_kind = 'user' AND identity_id = ? ORDER BY created_at DESC").all(userId) as { app: LabApp }[]).map((row) => row.app);
}

import "server-only";
import type { NextRequest } from "next/server";
import { desktopTrialDevice, getGeminiKey, mergeGuest, trialAvailable } from "./labs-account";
import { auth } from "./auth";
import { assertStoreAccess } from "./store-access";

function studioCredentials(report = false) {
  const studioKey = process.env.GEMINI_API_KEY?.trim();
  const secondary = process.env.GEMINI_API_KEY_Fallback?.trim();
  const key = report ? secondary || studioKey : studioKey || secondary;
  if (!key) throw new Error("GEMINI_API_KEY is not configured");
  const alternative = report ? studioKey : secondary;
  return { key, backupKey: alternative !== key ? alternative : undefined };
}

export async function preparationAccess(request: NextRequest, visitorId: string) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user && !session.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
  const user = session?.user || null;
  assertStoreAccess(desktopTrialDevice(request), user?.id ?? null);
  if (user) {
    mergeGuest(visitorId, user.id);
    const personalKey = getGeminiKey(user.id, "vibetest");
    if (!personalKey) throw new Error("API_KEY_REQUIRED");
    return { key: personalKey, backupKey: undefined, providerUserId: user.id, trial: false, userId: user.id };
  }
  if (!trialAvailable(request, visitorId, null)) throw new Error("ACCOUNT_REQUIRED");
  return { ...studioCredentials(), providerUserId: undefined, trial: true, userId: null };
}

async function preparedCredentials(request: NextRequest, prepared: { providerUserId?: string }, operation: "live" | "feedback") {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user && !session.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
  const user = session?.user || null;
  if (user) {
    if (prepared.providerUserId && prepared.providerUserId !== user.id) throw new Error("SIGN_IN_REQUIRED");
    const key = getGeminiKey(user.id, "vibetest");
    if (!key) throw new Error("API_KEY_REQUIRED");
    return { key, backupKey: undefined };
  }
  if (prepared.providerUserId) throw new Error("SIGN_IN_REQUIRED");
  return studioCredentials(operation === "feedback");
}

export function liveCredentials(request: NextRequest, prepared: { providerUserId?: string }) {
  return preparedCredentials(request, prepared, "live");
}

export function feedbackCredentials(request: NextRequest, prepared: { providerUserId?: string }) {
  return preparedCredentials(request, prepared, "feedback");
}

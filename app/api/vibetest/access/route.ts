import type { NextRequest } from "next/server";
import { versionGuard, visibleCategories } from "@/app_store/vibetest/flags";
import { languageProgressSummary } from "@/app_store/vibetest/language-progress";
import { accountStatus, mergeGuest, trialAvailable } from "@/lib/labs-account";
import { auth } from "@/lib/auth";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  const guest = visitor(request);
  const session = await auth.api.getSession({ headers: request.headers });
  const user = session?.user.emailVerified ? session.user : null;
  if (user) mergeGuest(guest.id, user.id);
  const keyHint = user ? accountStatus(user.id).keyHint : null;
  const signedIn = Boolean(session?.user);
  const categories = visibleCategories(user?.id ?? null);
  let languageProgress: ReturnType<typeof languageProgressSummary> = [];
  if (user && categories["test-my-language"]) {
    try { languageProgress = languageProgressSummary(user.id); }
    catch { languageProgress = []; }
  }
  const response = Response.json({ signedIn, verificationRequired: signedIn && !user, keyConnected: Boolean(keyHint), trialAvailable: !signedIn && trialAvailable(request, guest.id, null),
    categories, languageProgress }, { headers: { "Cache-Control": "private, no-store" } });
  setVisitorCookie(response, guest.cookie);
  return response;
}

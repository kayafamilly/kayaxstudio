import type { NextRequest } from "next/server";
import { versionGuard } from "@/app_store/vibetest/flags";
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
  const response = Response.json({ signedIn, verificationRequired: signedIn && !user, keyConnected: Boolean(keyHint), trialAvailable: !signedIn && trialAvailable(request, guest.id, null) }, { headers: { "Cache-Control": "private, no-store" } });
  setVisitorCookie(response, guest.cookie);
  return response;
}

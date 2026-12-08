import type { NextRequest } from "next/server";
import { currentAccount, oauthReady } from "@/app_store/gmailvibe/oauth-server";
import { accountStatus, currentUser } from "@/lib/labs-account";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const account = currentAccount(request.cookies.get("gmailvibe_session")?.value);
  const user = await currentUser(request);
  return Response.json({
    mode: account?.gmailAccessGranted ? "GMAIL_CONNECTED" : "GMAIL_ONBOARDING",
    publicEnabled: process.env.GMAILVIBE_PUBLIC_ENABLED === "true",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || user && accountStatus(user.id).keyHint),
    oauthConfigured: oauthReady(),
    gmailConnected: Boolean(account),
    realGmailAvailable: Boolean(account?.gmailAccessGranted),
  }, { headers: { "Cache-Control": "no-store" } });
}

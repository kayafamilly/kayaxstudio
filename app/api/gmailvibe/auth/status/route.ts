import { NextRequest } from "next/server";
import { currentAccount, oauthReady } from "@/app_store/gmailvibe/oauth-server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const account = currentAccount(request.cookies.get("gmailvibe_session")?.value);
  return Response.json({ oauthConfigured: oauthReady(), connected: Boolean(account), email: account?.email || null, gmailAccessGranted: Boolean(account?.gmailAccessGranted), realGmailAvailable: Boolean(account?.gmailAccessGranted) }, { headers: { "Cache-Control": "no-store" } });
}

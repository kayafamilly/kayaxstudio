import type { NextRequest } from "next/server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";
import { gmailVibeLiveAccess } from "@/app_store/gmailvibe/live-server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    const access = await gmailVibeLiveAccess(request);
    return Response.json({ provider: access.provider }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "SERVICE_UNAVAILABLE";
    const status = /ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED/.test(code) ? 403 : /GMAIL_NOT_CONNECTED/.test(code) ? 401 : 503;
    return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
  }
}

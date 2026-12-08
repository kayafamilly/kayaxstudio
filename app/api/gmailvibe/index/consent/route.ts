import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { consentToIndex } from "@/app_store/gmailvibe/mail-index-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "ORIGIN_REQUIRED" }, { status: 403 });
  const input = await request.json().catch(() => null) as { version?: number } | null;
  try { return Response.json(consentToIndex(request.cookies.get("gmailvibe_session")?.value, input?.version || 0), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    const code = error instanceof Error ? error.message : "INDEX_UNAVAILABLE";
    return Response.json({ error: code }, { status: code === "GMAIL_NOT_CONNECTED" ? 401 : 503 });
  }
}

export const POST = withGmailRequest(handlePOST);

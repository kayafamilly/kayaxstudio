import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { runIndexCycle } from "@/app_store/gmailvibe/mail-index-server";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  try { return Response.json(await runIndexCycle(), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "INDEX_UNAVAILABLE" }, { status: 503 }); }
}

export const POST = withGmailRequest(handlePOST);

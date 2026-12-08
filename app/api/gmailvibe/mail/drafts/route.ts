import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { listGmailDrafts } from "@/app_store/gmailvibe/gmail-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  try {
    const drafts = await listGmailDrafts(request.cookies.get("gmailvibe_session")?.value);
    return Response.json({ drafts }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "DRAFTS_UNAVAILABLE" }, { status: 503 }); }
}

export const GET = withGmailRequest(handleGET);

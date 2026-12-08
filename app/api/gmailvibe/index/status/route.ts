import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { indexStatus } from "@/app_store/gmailvibe/mail-index-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  try { return Response.json(indexStatus(request.cookies.get("gmailvibe_session")?.value), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    const disconnected = error instanceof Error && error.message === "GMAIL_NOT_CONNECTED";
    if (!disconnected) console.warn("gmailvibe_index_status", { code: error instanceof Error ? error.message.slice(0, 100) : "UNKNOWN" });
    return Response.json({ error: disconnected ? "GMAIL_NOT_CONNECTED" : "INDEX_UNAVAILABLE" }, { status: disconnected ? 401 : 503 });
  }
}

export const GET = withGmailRequest(handleGET);

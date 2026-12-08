import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { getGmailDraft } from "@/app_store/gmailvibe/gmail-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const draft = await getGmailDraft(request.cookies.get("gmailvibe_session")?.value, id);
    return Response.json({ draft }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "DRAFT_UNAVAILABLE" }, { status: 503 }); }
}

export const GET = withGmailRequest(handleGET);

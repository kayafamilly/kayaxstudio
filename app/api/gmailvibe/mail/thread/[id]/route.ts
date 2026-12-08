import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { getGmailThread } from "@/app_store/gmailvibe/gmail-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = request.cookies.get("gmailvibe_session")?.value;
  if (!session) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  const { id } = await context.params;
  try {
    const messages = await getGmailThread(session, id);
    return Response.json({ messages }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "THREAD_UNAVAILABLE";
    return Response.json({ error: code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED" || code === "INVALID_THREAD_ID" ? code : "THREAD_UNAVAILABLE" }, {
      status: code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED" ? 401 : code === "INVALID_THREAD_ID" ? 400 : 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}

export const GET = withGmailRequest(handleGET);

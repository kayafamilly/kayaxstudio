import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { getGmailMessage } from "@/app_store/gmailvibe/gmail-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = request.cookies.get("gmailvibe_session")?.value;
  if (!session) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  const { id } = await context.params;
  try {
    const message = await getGmailMessage(session, id);
    return Response.json({ message }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return Response.json({ error: code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED" ? code : "MESSAGE_UNAVAILABLE" }, {
      status: code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED" ? 401 : code === "INVALID_MESSAGE_ID" ? 400 : 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}

export const GET = withGmailRequest(handleGET);

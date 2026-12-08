import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { countGmail } from "@/app_store/gmailvibe/gmail-server";
import { mailAreas, mailCategories, type MailArea, type MailCategory } from "@/app_store/gmailvibe/mail-search";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  const session = request.cookies.get("gmailvibe_session")?.value;
  if (!session) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const area = params.get("area") || undefined;
  const category = params.get("category") || undefined;
  if (area && !mailAreas.includes(area as MailArea) || category && !mailCategories.includes(category as MailCategory)) {
    return Response.json({ error: "INVALID_SEARCH_FILTER" }, { status: 400 });
  }
  try {
    const result = await countGmail(session, {
      query: params.get("q") || undefined,
      area: area as MailArea | undefined,
      category: category as MailCategory | undefined,
      labelId: params.get("labelId") || undefined,
      unread: params.get("unread") === "true",
      hasAttachment: params.get("hasAttachment") === "true",
    });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "GMAIL_UNAVAILABLE";
    const invalid = code.startsWith("INVALID_");
    const disconnected = code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED";
    return Response.json({ error: invalid || disconnected ? code : "GMAIL_UNAVAILABLE" }, { status: invalid ? 400 : disconnected ? 401 : 503, headers: { "Cache-Control": "private, no-store" } });
  }
}

export const GET = withGmailRequest(handleGET);

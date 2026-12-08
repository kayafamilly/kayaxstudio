import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { searchMailIndex } from "@/app_store/gmailvibe/mail-index-server";
import { mailAreas, mailCategories, type MailArea, type MailCategory } from "@/app_store/gmailvibe/mail-search";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const area = params.get("area") || undefined;
  const category = params.get("category") || undefined;
  if (area && !mailAreas.includes(area as MailArea) || category && !mailCategories.includes(category as MailCategory)) return Response.json({ error: "INVALID_SEARCH_FILTER" }, { status: 400 });
  const query = params.get("q") || "";
  const limit = Number(params.get("limit") || 10);
  if (query.length > 500 || !Number.isInteger(limit) || limit < 1 || limit > 20) return Response.json({ error: "INVALID_SEARCH" }, { status: 400 });
  try {
    return Response.json(await searchMailIndex(request.cookies.get("gmailvibe_session")?.value, {
      query, area: area as MailArea | undefined, category: category as MailCategory | undefined,
      labelId: params.get("labelId") || undefined, unread: params.get("unread") === "true", hasAttachment: params.get("hasAttachment") === "true",
    }, limit), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INDEX_UNAVAILABLE";
    return Response.json({ error: code === "GMAIL_NOT_CONNECTED" ? code : "INDEX_UNAVAILABLE" }, { status: code === "GMAIL_NOT_CONNECTED" ? 401 : 503 });
  }
}

export const GET = withGmailRequest(handleGET);

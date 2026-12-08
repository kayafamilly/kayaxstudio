import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import { NextRequest } from "next/server";
import { searchGmail, selectGmailByDate } from "@/app_store/gmailvibe/gmail-server";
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
    const requestedLimit = Number(params.get("limit") || 20);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) throw new Error("INVALID_LIMIT");
    const limit = requestedLimit;
    const order = params.get("order");
    const offset = Number(params.get("offset") || 0);
    if (order && order !== "oldest" && order !== "newest" || !Number.isInteger(offset) || offset < 0 || offset > 99) throw new Error("INVALID_SEARCH_ORDER");
    const search = {
      query: params.get("q") || undefined,
      area: area as MailArea | undefined,
      category: category as MailCategory | undefined,
      labelId: params.get("labelId") || undefined,
      unread: params.get("unread") === "true",
      hasAttachment: params.get("hasAttachment") === "true",
      pageToken: params.get("pageToken") || undefined,
    };
    const result = order ? await selectGmailByDate(session, search, order as "oldest" | "newest", limit, offset) : await searchGmail(session, search, limit);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "GMAIL_UNAVAILABLE";
    const invalid = code.startsWith("INVALID_");
    const disconnected = code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED";
    const apiError = error as { code?: number; response?: { status?: number; data?: { error?: { errors?: { reason?: string }[] } } } };
    console.warn("gmailvibe_search_failure", { type: error instanceof Error ? error.name : "unknown", code: invalid || disconnected ? code : apiError.code, status: apiError.response?.status, reason: apiError.response?.data?.error?.errors?.[0]?.reason });
    return Response.json({ error: invalid || disconnected ? code : "GMAIL_UNAVAILABLE" }, { status: invalid ? 400 : disconnected ? 401 : 503, headers: { "Cache-Control": "private, no-store" } });
  }
}

export const GET = withGmailRequest(handleGET);

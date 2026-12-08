import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import { NextRequest } from "next/server";
import { listGmailLabels } from "@/app_store/gmailvibe/gmail-server";
import { mailAreas, mailCategories } from "@/app_store/gmailvibe/mail-search";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  const session = request.cookies.get("gmailvibe_session")?.value;
  if (!session) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  try {
    const name = (request.nextUrl.searchParams.get("name") || "").trim().toLocaleLowerCase();
    const matching = (await listGmailLabels(session)).filter((label) => label.name.toLocaleLowerCase().includes(name));
    return Response.json({ areas: mailAreas, categories: mailCategories, labels: matching.slice(0, 100), moreLabels: matching.length > 100 }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "GMAIL_UNAVAILABLE";
    const disconnected = code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED";
    return Response.json({ error: disconnected ? code : "GMAIL_UNAVAILABLE" }, { status: disconnected ? 401 : 503, headers: { "Cache-Control": "private, no-store" } });
  }
}

export const GET = withGmailRequest(handleGET);

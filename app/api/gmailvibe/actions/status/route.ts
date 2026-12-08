import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { getGmailActionStatus } from "@/app_store/gmailvibe/actions-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  try {
    const result = getGmailActionStatus(request.cookies.get("gmailvibe_session")?.value, request.nextUrl.searchParams.get("id") || "", request.nextUrl.searchParams.get("version") || "");
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "ACTION_UNAVAILABLE" }, { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
}

export const GET = withGmailRequest(handleGET);

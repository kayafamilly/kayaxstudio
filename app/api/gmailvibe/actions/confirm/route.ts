import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { confirmGmailAction } from "@/app_store/gmailvibe/actions-server";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 1_024); }
  catch { return Response.json({ error: "INVALID_ACTION" }, { status: 400 }); }
  const parsed = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{32}$/), version: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).safeParse(input);
  if (!parsed.success) return Response.json({ error: "INVALID_ACTION" }, { status: 400 });
  try {
    const result = await confirmGmailAction(request.cookies.get("gmailvibe_session")?.value, parsed.data.id, parsed.data.version);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "ACTION_UNAVAILABLE" }, { status: 409 }); }
}

export const POST = withGmailRequest(handlePOST);

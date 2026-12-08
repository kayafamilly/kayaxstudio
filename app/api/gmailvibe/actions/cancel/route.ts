import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { cancelGmailAction } from "@/app_store/gmailvibe/actions-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 1_024); }
  catch { return Response.json({ error: "INVALID_ACTION" }, { status: 400 }); }
  const parsed = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{32}$/) }).safeParse(input);
  if (!parsed.success) return Response.json({ error: "INVALID_ACTION" }, { status: 400 });
  try {
    const status = cancelGmailAction(request.cookies.get("gmailvibe_session")?.value, parsed.data.id);
    return Response.json({ status }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "ACTION_UNAVAILABLE" }, { status: 409 }); }
}

export const POST = withGmailRequest(handlePOST);

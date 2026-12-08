import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";
import { keyForGmailVibeTicket } from "@/app_store/gmailvibe/live-server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 2_048); }
  catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  const parsed = z.object({ ticket: z.string().min(20).max(1_500) }).safeParse(input);
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    const keys = await keyForGmailVibeTicket(parsed.data.ticket, request);
    return Response.json({ keys }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "INVALID_TICKET" }, { status: 401 });
  }
}

import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";
import { commitGmailVibeTrial } from "@/app_store/gmailvibe/live-server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 2_048); }
  catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  const parsed = z.object({ ticket: z.string().min(20).max(1_500) }).safeParse(input);
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    commitGmailVibeTrial(parsed.data.ticket, request.cookies.get("gmailvibe_session")?.value || "");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "TRIAL_UNAVAILABLE" }, { status: 409 });
  }
}

import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { issueGmailVibeLiveTicket } from "@/app_store/gmailvibe/live-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

const inputSchema = z.object({ locale: z.enum(["fr", "en"]) });

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 1_024); }
  catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    const ticket = await issueGmailVibeLiveTicket(request, parsed.data.locale);
    return Response.json({ ticket, model: "gemini-3.8-live", durationSeconds: 480 }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/429|quota|RESOURCE_EXHAUSTED/i.test(message)) return Response.json({ error: "PROVIDER_QUOTA" }, { status: 429 });
    if (/ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED/.test(message)) return Response.json({ error: message }, { status: 403 });
    if (/GMAIL_NOT_CONNECTED|GMAIL_RECONNECT_REQUIRED/.test(message)) return Response.json({ error: message }, { status: 401 });
    console.error("GmailVibe Live session failed", error instanceof Error ? `${error.name}: ${message.slice(0, 160)}` : "Unknown error");
    return Response.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
}

export const POST = trackedRoute(handlePOST, "session_authorized", "GmailVibe");

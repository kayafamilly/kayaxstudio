import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { beginIndexSession, endIndexSession } from "@/app_store/gmailvibe/mail-index-server";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

const inputSchema = z.object({ event: z.enum(["begin", "end"]), nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/) });

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    const session = request.cookies.get("gmailvibe_session")?.value;
    const result = parsed.data.event === "begin" ? beginIndexSession(session, parsed.data.nonce) : endIndexSession(session, parsed.data.nonce);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INDEX_UNAVAILABLE";
    return Response.json({ error: code }, { status: code === "GMAIL_NOT_CONNECTED" ? 401 : 503 });
  }
}

export const POST = withGmailRequest(handlePOST);

import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, removeGeminiKey, storeGeminiKey } from "@/lib/labs-account";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  let parsed: z.infer<typeof inputSchema>;
  try { parsed = inputSchema.parse(await boundedJson(request, 1_024)); }
  catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash", {
      headers: { "x-goog-api-key": parsed.key }, cache: "no-store", signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 400 || response.status === 401 || response.status === 403) return Response.json({ error: "INVALID_API_KEY" }, { status: 422 });
    if (!response.ok) return Response.json({ error: "KEY_CHECK_UNAVAILABLE" }, { status: 503 });
    storeGeminiKey(user.id, parsed.key);
    return Response.json({ keyHint: parsed.key.slice(-4) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "KEY_CHECK_UNAVAILABLE" }, { status: 503 });
  }
}

const inputSchema = z.object({ key: z.string().trim().min(20).max(512) });

async function handleDELETE(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  removeGeminiKey(user.id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}

export const POST = trackedRoute(handlePOST, "key_saved", "");

export const DELETE = trackedRoute(handleDELETE, "key_removed", "");

import type { NextRequest } from "next/server";
import { versionGuard } from "@/app_store/vibetest/flags";
import { z } from "zod";
import { boundedJson, sameOrigin, errorResponse } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { MAX_RECOVERY_TOKEN_LENGTH, liveDescriptor, recoverPrepared, reconnectLive } from "@/app_store/vibetest/server";
import { LIVE_MODELS, STANDARD_LIVE_MODEL } from "@/app_store/vibetest/live-models";
import { liveCredentials } from "@/lib/vibetest-access";

export const runtime = "nodejs";

const inputSchema = z.object({
  id: z.string().uuid(),
  recovery: z.string().max(MAX_RECOVERY_TOKEN_LENGTH).optional(),
  resume: z.boolean(),
  model: z.enum(LIVE_MODELS).default(STANDARD_LIVE_MODEL),
  transcript: z.array(z.object({ speaker: z.enum(["candidate", "recruiter"]), text: z.string().trim().min(1).max(2000) })).max(120),
});

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  try {
    const input = inputSchema.safeParse(await boundedJson(request, 300_000));
    if (!input.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    const identity = visitor(request);
    const prepared = recoverPrepared(input.data.id, identity.id, input.data.recovery || "");
    if (!prepared) return Response.json({ error: "INVALID_SESSION" }, { status: 409 });
    const { key, backupKey } = await liveCredentials(request, prepared);
    const sessionKey = prepared.liveUsesBackup ? backupKey || key : key;
    const token = await reconnectLive(prepared, sessionKey, input.data.transcript, input.data.resume, input.data.model);
    return Response.json({ token, ...liveDescriptor(prepared, input.data.model) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

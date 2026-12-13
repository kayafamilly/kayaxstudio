import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { appVersion, versionGuard } from "@/app_store/vibetest/flags";
import { recordTestMe } from "@/app_store/vibetest/telemetry";
import { z } from "zod";
import { boundedJson, sameOrigin, errorResponse } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { consumeTrial, currentUser, trialAvailable } from "@/lib/labs-account";
import { liveCredentials } from "@/lib/vibetest-access";
import { getPrepared, issueInitialLiveToken, sealPrepared } from "@/app_store/vibetest/server";

export const runtime = "nodejs";
const inputSchema = z.object({ id: z.string().uuid(), extendedThinking: z.boolean().optional() });

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  try {
    const input = inputSchema.safeParse(await boundedJson(request, 1_024));
    if (!input.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    const identity = visitor(request);
    const prepared = getPrepared(input.data.id, identity.id);
    if (!prepared || prepared.startedAt || prepared.starting) return Response.json({ error: "INVALID_SESSION" }, { status: 409 });
    prepared.starting = true;
    try {
      const user = await currentUser(request);
      const { key, backupKey } = await liveCredentials(request, prepared);
      const trial = !user && !prepared.providerUserId;
      if (trial && !trialAvailable(request, identity.id, null)) return Response.json({ error: "ACCOUNT_REQUIRED" }, { status: 403 });
      const startedAt = Date.now();
      const { token, model, liveUsesBackup } = await issueInitialLiveToken(prepared, key, backupKey, input.data.extendedThinking);
      const recovery = sealPrepared({ ...prepared, startedAt, liveUsesBackup }, input.data.id);
      if (trial && !consumeTrial(request, identity.id, null)) return Response.json({ error: "ACCOUNT_REQUIRED" }, { status: 403 });
      prepared.startedAt = startedAt;
      prepared.liveUsesBackup = liveUsesBackup;
      recordTestMe("session_authorized", { category: prepared.practice?.category || "job-interview", appVersion: appVersion(request.headers),
        requestedModel: input.data.extendedThinking ? "gemini-3.8-live-extended-thinking" : "gemini-3.8-live", obtainedModel: model });
      return Response.json({ token, recovery, model, remaining: trial ? 0 : null }, { headers: { "Cache-Control": "no-store" } });
    } finally {
      prepared.starting = false;
    }
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = trackedRoute(handlePOST, "session_authorized", "VibeTest");

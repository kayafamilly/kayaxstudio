import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { versionGuard } from "@/app_store/vibetest/flags";
import { z } from "zod";
import { boundedJson, sameOrigin, errorResponse } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { MAX_RECOVERY_TOKEN_LENGTH, recoverPrepared, makeFeedback } from "@/app_store/vibetest/server";
import { feedbackCredentials } from "@/lib/vibetest-access";
import { MAX_FEEDBACK_TURN_LENGTH, MAX_FEEDBACK_TURNS } from "@/app_store/vibetest/feedback-transcript";

export const runtime = "nodejs";

const inputSchema = z.object({
  id: z.string().uuid(),
  recovery: z.string().max(MAX_RECOVERY_TOKEN_LENGTH).optional(),
  transcript: z.array(z.object({
    speaker: z.enum(["candidate", "recruiter"]),
    text: z.string().trim().min(1).max(MAX_FEEDBACK_TURN_LENGTH),
  })).min(1).max(MAX_FEEDBACK_TURNS),
  // Corrections noted by the TestMyLanguage teacher with record_mistake.
  mistakes: z.array(z.object({
    said: z.string().trim().min(1).max(300),
    better: z.string().trim().min(1).max(300),
    type: z.enum(["grammar", "vocabulary", "pronunciation", "register"]),
    note: z.string().trim().max(300).optional(),
  })).max(30).optional(),
});

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  try {
    const parsed = inputSchema.safeParse(await boundedJson(request, 1_000_000));
    if (!parsed.success || !parsed.data.transcript.some((turn) => turn.speaker === "candidate")) {
      return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    const identity = visitor(request);
    const prepared = recoverPrepared(parsed.data.id, identity.id, parsed.data.recovery || "");
    if (!prepared) return Response.json({ error: "INVALID_SESSION" }, { status: 409 });
    const { key, backupKey } = await feedbackCredentials(request, prepared);
    const result = await makeFeedback(prepared, key, parsed.data.transcript, backupKey, parsed.data.mistakes);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = trackedRoute(handlePOST, "report_created", "VibeTest");

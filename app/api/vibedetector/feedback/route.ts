import type { NextRequest } from "next/server";
import { requireTester, detectorError } from "@/app_store/VibeDetector/access";
import { feedbackSchema } from "@/app_store/VibeDetector/contracts";
import { saveFeedback } from "@/app_store/VibeDetector/store";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request) || !request.headers.get("origin")) throw new Error("FORBIDDEN");
    const user = await requireTester(request.headers);
    const input = feedbackSchema.safeParse(await boundedJson(request, 4096));
    if (!input.success) throw new Error("INVALID_INPUT");
    saveFeedback(user.id, input.data.id, input.data.truth, input.data.note);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return detectorError(error); }
}

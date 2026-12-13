import type { NextRequest } from "next/server";
import { versionGuard } from "@/app_store/vibetest/flags";
import { z } from "zod";
import { boundedJson, errorResponse, sameOrigin } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { MAX_RECOVERY_TOKEN_LENGTH, recoverPrepared, sendExperienceComment } from "@/app_store/vibetest/server";
import { publishReview } from "@/app_store/reviews/server";
import { currentUser } from "@/lib/labs-account";

export const runtime = "nodejs";

const inputSchema = z.object({ id: z.string().uuid(), recovery: z.string().max(MAX_RECOVERY_TOKEN_LENGTH).optional(), comment: z.string().trim().min(1).max(2000), publish: z.boolean().default(false), author: z.string().trim().max(60).optional() });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const outdated = versionGuard(request);
  if (outdated) return outdated;
  try {
    const parsed = inputSchema.safeParse(await boundedJson(request, 70_000));
    if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
    if (parsed.data.publish && parsed.data.comment.length > 600) return Response.json({ error: "INVALID_REVIEW" }, { status: 400 });
    const identity = visitor(request);
    const prepared = recoverPrepared(parsed.data.id, identity.id, parsed.data.recovery || "");
    if (!prepared) return Response.json({ error: "INVALID_SESSION" }, { status: 409 });
    await sendExperienceComment(prepared, parsed.data.comment);
    if (parsed.data.publish) {
      const user = await currentUser(request);
      publishReview({ id: parsed.data.id, app: "VibeTest", locale: prepared.locale, author: parsed.data.author || "", quote: parsed.data.comment, userId: user?.id, visitorId: user ? undefined : identity.id });
    }
    return Response.json({ ok: true, published: parsed.data.publish }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { currentUser } from "@/lib/labs-account";
import { reportRating } from "@/app_store/reviews/ratings";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  const parsed = z.object({ id: z.string().uuid() }).safeParse(await boundedJson(request, 256).catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  reportRating(parsed.data.id, user.id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

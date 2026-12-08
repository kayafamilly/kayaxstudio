import type { NextRequest } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/app_store/vibetest/http";
import { administrator } from "@/lib/management/auth";
import { moderateRating, moderationQueue } from "@/app_store/reviews/ratings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const change = z.object({ id: z.string().uuid(), status: z.enum(["visible", "hidden"]).optional(), reply: z.string().max(600).nullable().optional() });

export async function GET(request: Request) {
  if (!(await administrator(request.headers))) return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
  return Response.json({ ratings: moderationQueue() }, { headers });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403, headers });
  if (!(await administrator(request.headers))) return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400, headers });
  const { id, ...rest } = parsed.data;
  return Response.json({ ok: moderateRating(id, rest) }, { headers });
}

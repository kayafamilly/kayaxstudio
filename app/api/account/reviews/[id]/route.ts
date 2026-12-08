import { recordOperation } from "@/lib/management/analytics";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/labs-account";
import { sameOrigin } from "@/app_store/vibetest/http";
import { deleteOwnReview } from "@/app_store/reviews/server";

export const runtime = "nodejs";

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  if (!deleteOwnReview(id, user.id)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  recordOperation("review_removed", "", user.id, id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}

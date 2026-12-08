import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { accountStatus, currentUser, likedProjects, mergeGuest } from "@/lib/labs-account";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { listOwnReviews } from "@/app_store/reviews/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  const guest = visitor(request);
  mergeGuest(guest.id, user.id);
  const response = Response.json({
    user: { name: user.name, email: user.email, acquisitionSource: user.acquisitionSource, newsletterConsent: user.newsletterConsent },
    ...accountStatus(user.id),
    likedProjects: likedProjects(user.id),
    reviews: listOwnReviews(user.id),
  }, { headers: { "Cache-Control": "private, no-store" } });
  setVisitorCookie(response, guest.cookie);
  return response;
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401 });
  const parsed = z.object({ newsletterConsent: z.boolean() }).safeParse(await boundedJson(request, 512));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    await auth.api.updateUser({ body: parsed.data, headers: request.headers });
    return Response.json({ newsletterConsent: parsed.data.newsletterConsent }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "NEWSLETTER_UNAVAILABLE" }, { status: 503 });
  }
}

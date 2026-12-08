import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { currentUser } from "@/lib/labs-account";
import { appRatings, deleteOwnRating, isRatedApp, ownRatings, ratingSummaries, saveRating } from "@/app_store/reviews/ratings";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const input = z.object({
  appId: z.string(), stars: z.number().int().min(1).max(5),
  text: z.string().max(600).nullable().optional(), locale: z.enum(["fr", "en"]),
});

// GET: summaries for every app; ?app=<id>: one app's reviews; ?mine=1: the signed-in user's ratings.
export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    const app = params.get("app");
    if (params.get("mine")) {
      const user = await currentUser(request);
      if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401, headers });
      return Response.json({ ratings: ownRatings(user.id) }, { headers });
    }
    if (app === null) return Response.json({ summaries: ratingSummaries() }, { headers });
    if (!isRatedApp(app)) return Response.json({ error: "INVALID_INPUT" }, { status: 400, headers });
    const user = await currentUser(request);
    return Response.json(appRatings(app, user?.id ?? null), { headers });
  } catch {
    return Response.json({ error: "REVIEWS_UNAVAILABLE" }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403, headers });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401, headers });
  const parsed = input.safeParse(await boundedJson(request, 4096).catch(() => null));
  if (!parsed.success || !isRatedApp(parsed.data.appId)) return Response.json({ error: "INVALID_INPUT" }, { status: 400, headers });
  try {
    saveRating({ ...parsed.data, appId: parsed.data.appId, userId: user.id, name: user.name, text: parsed.data.text ?? null });
    return Response.json(appRatings(parsed.data.appId, user.id), { headers });
  } catch (error) {
    const code = error instanceof Error && error.message === "INVALID_RATING" ? "INVALID_INPUT" : "REVIEWS_UNAVAILABLE";
    return Response.json({ error: code }, { status: code === "INVALID_INPUT" ? 400 : 503, headers });
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403, headers });
  const user = await currentUser(request);
  if (!user) return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401, headers });
  const app = new URL(request.url).searchParams.get("app");
  if (!isRatedApp(app)) return Response.json({ error: "INVALID_INPUT" }, { status: 400, headers });
  deleteOwnRating(app, user.id);
  return Response.json({ ok: true }, { headers });
}

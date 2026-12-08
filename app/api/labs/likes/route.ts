import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, labApps, likeCounts, mergeGuest, toggleLike } from "@/lib/labs-account";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const guest = visitor(request);
  const user = await currentUser(request);
  if (user) mergeGuest(guest.id, user.id);
  const response = Response.json({ likes: likeCounts(guest.id, user?.id || null) }, { headers: { "Cache-Control": "private, no-store" } });
  setVisitorCookie(response, guest.cookie);
  return response;
}

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let parsed: { app: typeof labApps[number] };
  try { parsed = z.object({ app: z.enum(labApps) }).parse(await boundedJson(request, 256)); }
  catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  const guest = visitor(request);
  const user = await currentUser(request);
  if (user) mergeGuest(guest.id, user.id);
  const response = Response.json({ app: parsed.app, ...toggleLike(parsed.app, guest.id, user?.id || null) }, { headers: { "Cache-Control": "private, no-store" } });
  setVisitorCookie(response, guest.cookie);
  return response;
}

export const POST = trackedRoute(handlePOST, "like_changed", "");

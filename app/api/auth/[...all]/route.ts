import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { trackedRoute } from "@/lib/management/route-tracking";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
const handlers = toNextJsHandler(auth);
export const GET = handlers.GET;
export async function POST(request: NextRequest) {
  const endpoint = new URL(request.url).pathname;
  if (endpoint.endsWith("/sign-up/email")) return trackedRoute(handlers.POST, "account_created")(request);
  if (endpoint.endsWith("/sign-in/email")) return trackedRoute(handlers.POST, "login")(request);
  return handlers.POST(request);
}

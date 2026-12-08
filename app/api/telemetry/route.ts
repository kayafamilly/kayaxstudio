import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apps,
  audienceIdentity,
  recordAudience,
  recordOperation,
} from "@/lib/management/analytics";
import { sameOrigin, boundedJson } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { getPrepared } from "@/app_store/vibetest/server";

export const runtime = "nodejs";
const schema = z.object({
  id: z.string().uuid(),
  kind: z.enum([
    "page_view",
    "app_open",
    "reviews_open",
    "external_click",
    "session_connected",
    "session_ended",
    "app_error",
    "quota_blocked",
  ]),
  app: z.enum(["", ...apps]).default(""),
  path: z.string().max(200),
  source: z.string().max(200).default(""),
  sessionId: z.string().uuid().optional(),
});
const limits = new Map<string, { at: number; count: number }>();
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  if (process.env.KAYAX_ANALYTICS_ENABLED !== "true")
    return new Response(null, { status: 204 });
  const agent = request.headers.get("user-agent") || "";
  if (
    /bot|crawler|spider|headless|preview|curl|wget/i.test(agent) ||
    request.headers.get("dnt") === "1" ||
    request.headers.get("sec-gpc") === "1" ||
    request.headers.has("next-router-prefetch")
  )
    return new Response(null, { status: 204 });
  try {
    const input = schema.parse(await boundedJson(request, 1024));
    if (
      !/^\/(fr|en)(\/(labs(\/gmailvibe)?(\/privacy)?|account(\/(onboarding|settings))?|founder))?$/.test(
        input.path,
      )
    )
      return new Response(null, { status: 204 });
    // Private founder and account screens are not included in anonymous page statistics.
    if (
      /\/(founder|account)(\/|$)/.test(input.path) &&
      input.kind === "page_view"
    )
      return new Response(null, { status: 204 });
    const identity = audienceIdentity(
      request.cookies.get("kayax_audience")?.value,
    );
    const now = Date.now(),
      limit = limits.get(identity.id);
    if (limits.size > 10000) limits.clear();
    if (limit && now - limit.at < 60000) {
      if (++limit.count > 60) return new Response(null, { status: 429 });
    } else limits.set(identity.id, { at: now, count: 1 });
    if (
      [
        "session_connected",
        "session_ended",
        "app_error",
        "quota_blocked",
      ].includes(input.kind)
    ) {
      if (input.app !== "VibeTest" || !input.sessionId)
        return new Response(null, { status: 400 });
      const prepared = getPrepared(input.sessionId, visitor(request).id);
      if (!prepared?.startedAt) return new Response(null, { status: 403 });
      recordOperation(
        input.kind as
          | "session_connected"
          | "session_ended"
          | "app_error"
          | "quota_blocked",
        "VibeTest",
        prepared.providerUserId || null,
        input.sessionId,
      );
    } else {
      if (input.kind !== "page_view" && !input.app)
        return new Response(null, { status: 400 });
      const source =
        /^[a-z0-9.-]+$/i.test(input.source) &&
        !/kayaxstudio\.com$/i.test(input.source)
          ? input.source.toLowerCase()
          : "Direct / interne";
      recordAudience({
        id: input.id,
        kind: input.kind as
          | "page_view"
          | "app_open"
          | "reviews_open"
          | "external_click",
        dimension: input.kind === "page_view" ? input.path : input.app,
        visitor: identity.id,
        device: /iPad|Tablet/i.test(agent)
          ? "Tablette"
          : /Mobile|Android|iPhone/i.test(agent)
            ? "Mobile"
            : "Ordinateur",
        source,
      });
    }
    const response = new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
    if (request.cookies.get("kayax_audience")?.value !== identity.cookie)
      response.cookies.set("kayax_audience", identity.cookie, {
        httpOnly: true,
        secure:
          process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") || false,
        sameSite: "lax",
        path: "/",
        expires: new Date(identity.expiry),
      });
    return response;
  } catch {
    return new Response(null, { status: 204 });
  }
}

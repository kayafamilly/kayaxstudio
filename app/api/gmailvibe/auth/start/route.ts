import { NextRequest, NextResponse } from "next/server";
import { createAuthorization, redirectOrigin } from "@/app_store/gmailvibe/oauth-server";
import { requestOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    if (requestOrigin(request) !== redirectOrigin()) return Response.json({ error: "OAUTH_ORIGIN_MISMATCH" }, { status: 409 });
    const locale = request.nextUrl.searchParams.get("locale") === "en" ? "en" : "fr";
    const { url, state } = createAuthorization(locale);
    const response = NextResponse.redirect(url);
    response.cookies.set("gmailvibe_oauth_state", state, { httpOnly: true, secure: requestOrigin(request).startsWith("https:"), sameSite: "lax", path: "/api/gmailvibe/auth", maxAge: 600 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return Response.json({ error: "OAUTH_NOT_CONFIGURED" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

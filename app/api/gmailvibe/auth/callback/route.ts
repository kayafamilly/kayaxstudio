import { NextRequest, NextResponse } from "next/server";
import { consumeFlow, exchangeCode, redirectOrigin, sessionMaxAge } from "@/app_store/gmailvibe/oauth-server";
import { requestOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  let origin: string;
  try { origin = redirectOrigin(); } catch { return Response.json({ error: "OAUTH_NOT_CONFIGURED" }, { status: 503 }); }
  if (requestOrigin(request) !== origin) return Response.json({ error: "OAUTH_ORIGIN_MISMATCH" }, { status: 409 });
  const state = request.nextUrl.searchParams.get("state") || "";
  const flow = consumeFlow(state, request.cookies.get("gmailvibe_oauth_state")?.value);
  const locale = flow?.locale || "fr";
  const destination = new URL(`/${locale}/labs/gmailvibe`, origin);
  function finish(status: string, session?: string) {
    destination.searchParams.set("auth", status);
    const response = NextResponse.redirect(destination);
    response.cookies.set("gmailvibe_oauth_state", "", { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/gmailvibe/auth", maxAge: 0 });
    if (session) response.cookies.set("gmailvibe_session", session, { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/", maxAge: sessionMaxAge });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  if (!flow) return finish("invalid_state");
  if (request.nextUrl.searchParams.has("error")) return finish("denied");
  const code = request.nextUrl.searchParams.get("code");
  if (!code || code.length > 4096) return finish("invalid_code");
  try {
    const { session } = await exchangeCode(code, flow.verifier);
    return finish("connected", session);
  } catch {
    return finish("failed");
  }
}

import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/app_store/gmailvibe/oauth-server";
import { diagnosticEmail } from "@/app_store/gmailvibe/diagnostics";

export const runtime = "nodejs";

/** Temporary, authenticated pilot affinity. Disabled in ordinary releases. */
export async function GET(request: NextRequest) {
  if (process.env.GMAILVIBE_CONTROL_ENABLED !== "true") return new Response(null, { status: 404 });
  const response = NextResponse.redirect(new URL("/fr/labs/gmailvibe", process.env.GMAILVIBE_PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  if (request.nextUrl.searchParams.get("exit") === "1") {
    response.cookies.set("gmailvibe_control_v11", "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  }
  const account = currentAccount(request.cookies.get("gmailvibe_session")?.value);
  if (!account?.gmailAccessGranted || account.email.toLowerCase() !== diagnosticEmail) {
    return NextResponse.json({ error: "CONTROL_TEST_ACCOUNT_REQUIRED" }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const secret = process.env.VIBETEST_SIGNING_SECRET || "";
  if (secret.length < 32) return new Response(null, { status: 503 });
  const affinity = createHmac("sha256", secret).update("gmailvibe-control-v11").digest("hex");
  response.cookies.set("gmailvibe_control_v11", affinity, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 1800 });
  return response;
}

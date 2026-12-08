import type { NextRequest } from "next/server";
import { currentAccount } from "@/app_store/gmailvibe/oauth-server";
import { diagnosticEmail, readDiagnostics } from "@/app_store/gmailvibe/diagnostics";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const account = currentAccount(request.cookies.get("gmailvibe_session")?.value);
  if (!account || account.email.toLowerCase() !== diagnosticEmail) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const id = request.nextUrl.searchParams.get("session") || undefined;
  const after = Number(request.nextUrl.searchParams.get("after") || 0);
  const limit = Number(request.nextUrl.searchParams.get("limit") || 500);
  if (id && !/^[a-f0-9-]{36}$/i.test(id) || !Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 1000) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    const result = readDiagnostics(account.subject, id, after, limit);
    return Response.json(result || { error: "NOT_FOUND" }, { status: result ? 200 : 404, headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "DIAGNOSTICS_UNAVAILABLE" }, { status: 503 }); }
}

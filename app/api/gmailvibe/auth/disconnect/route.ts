import { NextRequest, NextResponse } from "next/server";
import { disconnect, pendingIndexDeletions } from "@/app_store/gmailvibe/oauth-server";
import { drainIndexDeletions } from "@/app_store/gmailvibe/mail-index-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "ORIGIN_REQUIRED" }, { status: 403 });
  let result: { connected: boolean; googleRevoked: boolean };
  try { result = await disconnect(request.cookies.get("gmailvibe_session")?.value); }
  catch { return Response.json({ error: "DISCONNECT_FAILED" }, { status: 500 }); }
  try { drainIndexDeletions(); } catch { console.warn("gmailvibe_index_delete", { status: "queued" }); }
  const response = NextResponse.json({ ...result, indexDeletionPending: pendingIndexDeletions().length > 0 });
  response.cookies.delete("gmailvibe_session");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

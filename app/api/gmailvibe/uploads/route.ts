import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { listGmailUploads, saveGmailUpload } from "@/app_store/gmailvibe/uploads-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handleGET(request: NextRequest) {
  try { return Response.json({ uploads: listGmailUploads(request.cookies.get("gmailvibe_session")?.value) }, { headers: { "Cache-Control": "private, no-store" } }); }
  catch { return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 }); }
}

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 11_000_000) return Response.json({ error: "UPLOAD_LIMIT" }, { status: 413 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "INVALID_UPLOAD" }, { status: 400 });
    if (file.size > 10_000_000) return Response.json({ error: "UPLOAD_LIMIT" }, { status: 413 });
    const upload = saveGmailUpload(request.cookies.get("gmailvibe_session")?.value, file.name, file.type, Buffer.from(await file.arrayBuffer()));
    return Response.json({ upload }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "UPLOAD_UNAVAILABLE";
    return Response.json({ error: code }, { status: code === "UPLOAD_LIMIT" ? 413 : code === "INVALID_UPLOAD" ? 400 : 503 });
  }
}

export const GET = withGmailRequest(handleGET);

export const POST = withGmailRequest(handlePOST);

import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import type { NextRequest } from "next/server";
import { downloadGmailAttachment } from "@/app_store/gmailvibe/gmail-server";

export const runtime = "nodejs";

async function handleGET(request: NextRequest, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  const session = request.cookies.get("gmailvibe_session")?.value;
  if (!session) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  const { id, attachmentId } = await context.params;
  try {
    const attachment = await downloadGmailAttachment(session, id, attachmentId);
    const filename = attachment.filename.replace(/[\r\n"\\]/g, "_");
    return new Response(new Uint8Array(attachment.data), { headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ATTACHMENT_UNAVAILABLE";
    return Response.json({ error: code }, { status: code.startsWith("INVALID_") ? 400 : code === "ATTACHMENT_NOT_FOUND" ? 404 : 503 });
  }
}

export const GET = withGmailRequest(handleGET);

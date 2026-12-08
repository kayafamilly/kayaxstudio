import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { proposeGmailAction, proposeGmailPlan } from "@/app_store/gmailvibe/actions-server";
import { internalGmailVibeRequest, strictSameOrigin } from "@/app_store/gmailvibe/http";

export const runtime = "nodejs";

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request) || !internalGmailVibeRequest(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: unknown;
  try { input = await boundedJson(request, 2_500_000); }
  catch { return Response.json({ error: "INVALID_ACTION" }, { status: 400 }); }
  try {
    const proposal = typeof input === "object" && input !== null && "action" in input && input.action === "plan"
      ? await proposeGmailPlan(request.cookies.get("gmailvibe_session")?.value, input)
      : await proposeGmailAction(request.cookies.get("gmailvibe_session")?.value, input);
    return Response.json({ proposal }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (error instanceof ZodError) {
      const fields = [...new Set(error.issues.map((issue) => String(issue.path[0] || "action")))];
      console.warn("gmailvibe_action_prepare", { code: "INVALID_ACTION_FIELDS", fields });
      return Response.json({ error: "INVALID_ACTION_FIELDS", fields }, { status: 400 });
    }
    const code = message === "GMAIL_NOT_CONNECTED" || message === "GMAIL_RECONNECT_REQUIRED" || message === "AMBIGUOUS_RECIPIENT" || message === "REPLY_UNAVAILABLE" || message === "LABEL_UNAVAILABLE" || message === "LABEL_ALREADY_EXISTS" || message === "TOO_MANY_TARGETS"
      ? message : message === "GMAIL_API_404" ? "MESSAGE_NOT_FOUND" : "ACTION_PREPARATION_FAILED";
    console.warn("gmailvibe_action_prepare", { code });
    return Response.json({ error: code }, { status: code === "GMAIL_NOT_CONNECTED" || code === "GMAIL_RECONNECT_REQUIRED" ? 401 : code === "MESSAGE_NOT_FOUND" ? 404 : 400 });
  }
}

export const POST = withGmailRequest(handlePOST);

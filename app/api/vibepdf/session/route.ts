import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { accountStatus, desktopTrialDevice, trialAvailable } from "@/lib/labs-account";
import { freeRemaining } from "@/app_store/vibepdf/free-quota";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { createPdfSession, closePdfSession } from "@/app_store/vibepdf/sessions";
import { pdfError } from "@/app_store/vibepdf/http-server";
import { trackedRoute } from "@/lib/management/route-tracking";
import { localPdfAccess } from "@/app_store/vibepdf/local-access";

export const runtime = "nodejs";
const input = z.object({ documentId: z.string().regex(/^[a-f0-9]{64}$/) });

export async function GET(request: NextRequest) {
  try {
    const guest = visitor(request);
    if (localPdfAccess(request)) {
      const response = Response.json({ localMode: true, signedIn: false, verificationRequired: false, keyConnected: true, trialAvailable: false }, { headers: { "Cache-Control": "private, no-store" } });
      setVisitorCookie(response, guest.cookie);
      return response;
    }
    const session = await auth.api.getSession({ headers: request.headers });
    const user = session?.user.emailVerified ? session.user : null;
    const device = desktopTrialDevice(request);
    const available = device ? !session?.user && trialAvailable(request, guest.id, null) : true;
    let remaining = available ? freeRemaining(request, guest.id) : 0;
    if (device) remaining = Math.min(1, remaining);
    const response = Response.json({ signedIn: Boolean(session?.user), verificationRequired: Boolean(session?.user && !user), keyConnected: Boolean(user && accountStatus(user.id).keyHint), trialAvailable: available, freeRemaining: remaining }, { headers: { "Cache-Control": "private, no-store" } });
    setVisitorCookie(response, guest.cookie);
    return response;
  } catch (error) { return pdfError(error); }
}

async function handlePOST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    const parsed = input.safeParse(await boundedJson(request, 1024));
    if (!parsed.success) throw new Error("INVALID_INPUT");
    const guest = visitor(request);
    const localMode = localPdfAccess(request);
    const device = localMode ? null : desktopTrialDevice(request);
    const account = localMode ? null : await auth.api.getSession({headers:request.headers});
    const personal = Boolean(account?.user.emailVerified && accountStatus(account.user.id).keyHint);
    if (device && account?.user && !account.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
    if (device && account?.user && !personal) throw new Error("API_KEY_REQUIRED");
    const access = { userId: personal ? account!.user.id : null, trial: Boolean(device && !personal) };
    const session = createPdfSession(request, guest.id, access.userId, parsed.data.documentId, localMode, device);
    const response = Response.json({ sessionId: session.id, expires: session.expires, trial: access.trial, personal }, { headers: { "Cache-Control": "private, no-store" } });
    setVisitorCookie(response, guest.cookie);
    return response;
  } catch (error) { return pdfError(error); }
}

export const POST = trackedRoute(handlePOST, "session_authorized", "VibePDF");

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    const parsed = z.object({ sessionId: z.string().uuid() }).safeParse(await boundedJson(request, 1024));
    if (!parsed.success) throw new Error("INVALID_INPUT");
    closePdfSession(parsed.data.sessionId, visitor(request).id);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return pdfError(error); }
}

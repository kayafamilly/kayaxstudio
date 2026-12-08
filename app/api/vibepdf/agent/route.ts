import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { accountStatus, desktopTrialDevice, getGeminiKey, trialAvailable } from "@/lib/labs-account";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { agentInputSchema } from "@/app_store/vibepdf/contracts";
import { claimPdfSession, grantPdfDesktopTrial, releasePdfSession } from "@/app_store/vibepdf/sessions";
import { proposeChanges } from "@/app_store/vibepdf/agent-server";
import { pdfError } from "@/app_store/vibepdf/http-server";
import { localPdfAccess } from "@/app_store/vibepdf/local-access";
import { vibepdfStudioKeys } from "@/app_store/vibepdf/provider-routing";
import { randomUUID } from "node:crypto";
import { startFreeJob, reserveStudioTokens, finishFreeJob } from "@/app_store/vibepdf/free-quota";

export const runtime = "nodejs";
export const maxDuration = 240;
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let claim: { id: string; lease: number; expires: number } | undefined;
  try {
    const parsed = agentInputSchema.safeParse(await boundedJson(request, 3_200_000));
    if (!parsed.success) throw new Error("INVALID_INPUT");
    const input = parsed.data;
    const localMode = localPdfAccess(request);
    const device = localMode ? null : desktopTrialDevice(request);
    const guest = visitor(request).id;
    const session = localMode ? null : await auth.api.getSession({ headers: request.headers });
    if (device && session?.user) {
      if (!session.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
      if (!accountStatus(session.user.id).keyHint) throw new Error("API_KEY_REQUIRED");
    }
    const authorization = claimPdfSession(input.sessionId, guest, session?.user.emailVerified ? session.user.id : null, input.document.id, localMode, device);
    claim = { id: input.sessionId, lease: authorization.lease, expires: authorization.expires };
    const desktopTrial = Boolean(device && !authorization.userId);
    if (desktopTrial && !input.jobId) throw new Error("INVALID_INPUT");
    const jobId = input.jobId || randomUUID();
    if (desktopTrial && (authorization.desktopJob
      ? authorization.desktopJob !== jobId : !trialAvailable(request, guest, null))) throw new Error("ACCOUNT_REQUIRED");
    // Personal sessions always re-read the key: removing it revokes subsequent calls.
    const [key, fallbackKey] = authorization.userId ? [getGeminiKey(authorization.userId, "vibepdf"), undefined] as const : vibepdfStudioKeys();
    if (!key) throw new Error(authorization.userId ? "API_KEY_REQUIRED" : "SERVICE_UNAVAILABLE");
    const free = !localMode && !authorization.userId;
    if (free) startFreeJob(request, guest, input.sessionId, jobId);
    try {
      const result = await proposeChanges(key, input.prompt, input.locale, input.document, authorization.expires, input.conversation, input.reference, fallbackKey, free ? reserveStudioTokens : undefined, request.signal);
      request.signal.throwIfAborted();
      const grant = desktopTrial && grantPdfDesktopTrial(request, guest, input.sessionId, authorization.lease, jobId);
      return Response.json(result, { headers: { "Cache-Control": "private, no-store", ...(grant ? { "X-Kayax-PDF-Trial": "granted" } : {}) } });
    } catch (error) {
      if (free) finishFreeJob(guest, input.sessionId, jobId, false);
      throw error;
    }
  } catch (error) { return pdfError(claim && Date.now() >= claim.expires ? new Error("INVALID_SESSION") : error); }
  finally { if (claim) releasePdfSession(claim.id, claim.lease); }
}

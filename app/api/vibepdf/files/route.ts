import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { accountStatus, desktopTrialDevice, getGeminiKey, trialAvailable } from "@/lib/labs-account";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { filePlannerInput, proposeFileWork } from "@/app_store/vibepdf/file-planner";
import { claimPdfSession, grantPdfDesktopTrial, releasePdfSession } from "@/app_store/vibepdf/sessions";
import { pdfError } from "@/app_store/vibepdf/http-server";
import { localPdfAccess } from "@/app_store/vibepdf/local-access";
import { vibepdfStudioKeys } from "@/app_store/vibepdf/provider-routing";
import { startFreeJob, reserveStudioTokens, finishFreeJob } from "@/app_store/vibepdf/free-quota";
import { MAX_FILE_PLAN_BYTES } from "../../../../desktop/engine/anythingpdf/operations.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let claim: { id: string; lease: number } | undefined;
  try {
    const parsed = filePlannerInput.safeParse(await boundedJson(request, MAX_FILE_PLAN_BYTES));
    if (!parsed.success) throw new Error("INVALID_INPUT");
    const input = parsed.data;
    const localMode = localPdfAccess(request);
    const device = localMode ? null : desktopTrialDevice(request);
    // The desktop IPC executor is required for this endpoint.
    if (!localMode && !device) throw new Error("FORBIDDEN");
    const guest = visitor(request).id;
    const account = localMode ? null : await auth.api.getSession({ headers: request.headers });
    if (account?.user && !account.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
    if (account?.user && !accountStatus(account.user.id).keyHint) throw new Error("API_KEY_REQUIRED");
    const authorization = claimPdfSession(input.sessionId, guest, account?.user.id ?? null, input.documentId, localMode, device);
    claim = { id: input.sessionId, lease: authorization.lease };
    const desktopTrial = Boolean(device && !authorization.userId);
    if (desktopTrial && (authorization.desktopJob
      ? authorization.desktopJob !== input.jobId : !trialAvailable(request, guest, null))) throw new Error("ACCOUNT_REQUIRED");
    const keys = authorization.userId ? [getGeminiKey(authorization.userId, "vibepdf")].filter((key): key is string => Boolean(key)) : vibepdfStudioKeys();
    if (!keys.length) throw new Error(authorization.userId ? "API_KEY_REQUIRED" : "SERVICE_UNAVAILABLE");
    if (desktopTrial) startFreeJob(request, guest, input.sessionId, input.jobId);
    let granted = false;
    try {
      const proposal = await proposeFileWork(input, keys, authorization.expires, desktopTrial ? reserveStudioTokens : undefined, request.signal);
      request.signal.throwIfAborted();
      if (desktopTrial && proposal.action === "execute") {
        granted = grantPdfDesktopTrial(request, guest, input.sessionId, authorization.lease, input.jobId);
      }
      return Response.json(proposal, { headers: {
        "Cache-Control": "private, no-store",
        ...(granted ? { "X-Kayax-PDF-Trial": "granted", "X-Kayax-PDF-Job": input.jobId } : {}),
      } });
    } finally {
      if (desktopTrial) finishFreeJob(guest, input.sessionId, input.jobId, granted || authorization.desktopJob === input.jobId);
    }
  } catch (error) {
    return pdfError(error);
  } finally {
    if (claim) releasePdfSession(claim.id, claim.lease);
  }
}

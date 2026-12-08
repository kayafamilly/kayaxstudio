import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { accountStatus, desktopTrialDevice, getGeminiKey } from "@/lib/labs-account";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { designRequestSchema, designReviewRequestSchema } from "@/app_store/vibepdf/design-contracts";
import { proposeDesign, reviewRenderedDesign } from "@/app_store/vibepdf/design-server";
import { claimPdfSession, releasePdfSession } from "@/app_store/vibepdf/sessions";
import { localPdfAccess } from "@/app_store/vibepdf/local-access";
import { vibepdfStudioKeys } from "@/app_store/vibepdf/provider-routing";
import { pdfError } from "@/app_store/vibepdf/http-server";
import { startFreeJob, reserveStudioTokens, finishFreeJob } from "@/app_store/vibepdf/free-quota";

export const runtime = "nodejs";
export const maxDuration = 240;
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({error:"FORBIDDEN"},{status:403});
  let lease: number | undefined, id: string | undefined;
  try {
    const body: unknown = await boundedJson(request,2_000_000);
    const parsed = body && typeof body === "object" && "stage" in body
      ? designReviewRequestSchema.safeParse(body) : designRequestSchema.safeParse(body);
    if (!parsed.success) throw new Error("INVALID_INPUT");
    const input = parsed.data, local = localPdfAccess(request);
    const device = local ? null : desktopTrialDevice(request);
    const session = local ? null : await auth.api.getSession({headers:request.headers});
    if (device && session?.user) {
      if (!session.user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
      if (!accountStatus(session.user.id).keyHint) throw new Error("API_KEY_REQUIRED");
    }
    const claim = claimPdfSession(input.sessionId,visitor(request).id,session?.user.emailVerified?session.user.id:null,input.documentId,local,device);
    id=input.sessionId; lease=claim.lease;
    if (device && !claim.userId && claim.desktopJob !== input.jobId) throw new Error("ACCOUNT_REQUIRED");
    const [key, fallbackKey] = claim.userId ? [getGeminiKey(claim.userId, "vibepdf")] : vibepdfStudioKeys();
    if (!key) throw new Error(claim.userId?"API_KEY_REQUIRED":"SERVICE_UNAVAILABLE");
    const free = !local && !claim.userId;
    if (free) startFreeJob(request,visitor(request).id,input.sessionId,input.jobId,true);
    let result;
    const keys = fallbackKey ? [key, fallbackKey] : [key];
    const reserve = free ? reserveStudioTokens : undefined;
    try {
      result = "stage" in input
        ? { review: await reviewRenderedDesign(keys,input,claim.expires,reserve,request.signal) }
        : await proposeDesign(keys,input.manifest,input.prompt,input.locale,claim.expires,input.previous,input.diagnostics,reserve,request.signal,input.reference,input.reviewed);
    }
    catch(error) { if(free && !("stage" in input)) finishFreeJob(visitor(request).id,input.sessionId,input.jobId,false); throw error; }
    return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
  } catch(error) {return pdfError(error);}
  finally {if(id&&lease) releasePdfSession(id,lease);}
}

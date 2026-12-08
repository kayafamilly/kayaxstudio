import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor } from "@/app_store/vibetest/quota";
import { finishFreeJob } from "@/app_store/vibepdf/free-quota";
import { pdfError } from "@/app_store/vibepdf/http-server";
export async function POST(request:NextRequest) {
  if(!sameOrigin(request)) return Response.json({error:"FORBIDDEN"},{status:403});
  try {
    const input=z.object({sessionId:z.string().uuid(),jobId:z.string().uuid(),candidate:z.boolean()}).strict().parse(await boundedJson(request,1024));
    finishFreeJob(visitor(request).id,input.sessionId,input.jobId,input.candidate);
    return Response.json({ok:true},{headers:{"Cache-Control":"private, no-store"}});
  } catch(error) {return pdfError(error);}
}

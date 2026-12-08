import type { NextRequest } from "next/server";
import { currentAccount } from "@/app_store/gmailvibe/oauth-server";
import { strictSameOrigin, internalGmailVibeRequest } from "@/app_store/gmailvibe/http";
import { registerResearchSession,endResearchSession,touchResearchSession } from "@/app_store/gmailvibe/research-jobs";
export const runtime="nodejs";
function owner(request:NextRequest){
  if(!strictSameOrigin(request)||!internalGmailVibeRequest(request))throw new Error("FORBIDDEN");
  const session=request.cookies.get("gmailvibe_session")?.value,account=currentAccount(session),nonce=request.headers.get("x-gmailvibe-scope")||"";
  // The trusted relay must be able to purge an ended session even after its
  // OAuth cookie has expired or the disconnect route removed that cookie.
  const cleanupOwner=request.method==="DELETE"?request.headers.get("x-gmailvibe-owner"):null;
  const subject=account?.gmailAccessGranted?account.subject:cleanupOwner;
  if(!subject||!/^[A-Za-z0-9_-]{1,200}$/.test(subject)||!/^[A-Za-z0-9_-]{22}$/.test(nonce)||request.method!=="DELETE"&&!session)throw new Error("FORBIDDEN");
  if(account&&cleanupOwner&&account.subject!==cleanupOwner)throw new Error("FORBIDDEN");
  return {subject,scope:`${subject}:${nonce}`,session:session||""};
}
const respond=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
// Keep session heartbeat/cleanup compatible with existing relays, but never
// create a background mailbox scan, including calls from a stale client.
export async function POST(request:NextRequest){try{owner(request);return respond({error:"BACKGROUND_RESEARCH_DISABLED"},410);}catch{return respond({error:"FORBIDDEN"},403);}}
export async function GET(request:NextRequest){try{const o=owner(request);if(request.nextUrl.searchParams.has("id"))return respond({error:"BACKGROUND_RESEARCH_DISABLED"},410);registerResearchSession(o.scope);touchResearchSession(o.scope);return respond({status:"active"});}catch{return respond({error:"FORBIDDEN"},403);}}
export async function DELETE(request:NextRequest){try{const o=owner(request);if(request.nextUrl.searchParams.has("id"))return respond({status:"cancelled"});endResearchSession(o.scope);return respond({status:"cancelled"});}catch{return respond({error:"FORBIDDEN"},403);}}

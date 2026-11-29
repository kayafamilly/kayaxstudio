import "server-only";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { accountDb } from "@/lib/account-db";
const cleaned = new WeakMap<object,string>();

function db() {
  const value=accountDb();
  value.exec(`CREATE TABLE IF NOT EXISTS vibepdf_free_job (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, ip TEXT NOT NULL, day TEXT NOT NULL, session TEXT NOT NULL, started INTEGER NOT NULL, calls INTEGER NOT NULL DEFAULT 0, design_calls INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0, refunded INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS vibepdf_free_budget (day TEXT PRIMARY KEY, reserved INTEGER NOT NULL DEFAULT 0);`);
  const today=day();
  if(cleaned.get(value)!==today){
    const cutoff=Date.now()-30*86400000;
    value.prepare("DELETE FROM vibepdf_free_job WHERE started < ?").run(cutoff);
    value.prepare("DELETE FROM vibepdf_free_budget WHERE day < ?").run(new Date(cutoff).toISOString().slice(0,10));
    cleaned.set(value,today);
  }
  return value;
}
const day = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function identity(request: NextRequest) {
  const secret=process.env.VIBETEST_SIGNING_SECRET;
  if(!secret||secret.length<32) throw new Error("SERVICE_UNAVAILABLE");
  const ip=request.headers.get("x-real-ip")||request.headers.get("x-forwarded-for")?.split(",")[0].trim()||"unknown";
  return createHmac("sha256",secret).update(`vibepdf:${ip}`).digest("hex");
}
type Job={visitor:string;session:string;started:number;calls:number;design_calls:number;finished:number};
export function freeRemaining(request:NextRequest, visitor:string) {
  const database=db(), today=day();
  const used=(database.prepare("SELECT COUNT(*) AS n FROM vibepdf_free_job WHERE day=? AND visitor=? AND refunded=0").get(today,visitor) as {n:number}).n;
  const ip=(database.prepare("SELECT COUNT(*) AS n FROM vibepdf_free_job WHERE day=? AND ip=?").get(today,identity(request)) as {n:number}).n;
  return Math.max(0,Math.min(3-used,10-ip));
}
/** IMMEDIATE transactions prevent concurrent workers overspending shared counters. */
export function startFreeJob(request:NextRequest, visitor:string, session:string, id:string, design=false) {
  const database=db();
  database.transaction(()=>{
    const job=database.prepare("SELECT * FROM vibepdf_free_job WHERE id=?").get(id) as Job|undefined;
    if(job) {
      if(job.visitor!==visitor||job.session!==session||job.finished||Date.now()-job.started>360000) throw new Error("DESIGN_JOB_EXPIRED");
      if(job.calls>=8 || (design&&job.design_calls>=3)) throw new Error("AGENT_STEP_LIMIT");
      database.prepare("UPDATE vibepdf_free_job SET calls=calls+1, design_calls=design_calls+? WHERE id=?").run(Number(design),id);
      return;
    }
    if(!freeRemaining(request,visitor)) throw new Error("FREE_QUOTA");
    database.prepare("INSERT INTO vibepdf_free_job (id,visitor,ip,day,session,started,calls,design_calls) VALUES (?,?,?,?,?,?,1,?)").run(id,visitor,identity(request),day(),session,Date.now(),Number(design));
  }).immediate();
}
/** Reserve before EVERY provider attempt, including failovers. Failures stay in studio cost. */
export function reserveStudioTokens(tokens:number) {
  const database=db(), today=day(), amount=Math.ceil(tokens);
  if(!Number.isFinite(amount)||amount<1||amount>500000) throw new Error("FREE_BUDGET");
  database.transaction(()=>{
    database.prepare("INSERT OR IGNORE INTO vibepdf_free_budget (day) VALUES (?)").run(today);
    const changed=database.prepare("UPDATE vibepdf_free_budget SET reserved=reserved+? WHERE day=? AND reserved+?<=500000").run(amount,today,amount);
    if(!changed.changes) throw new Error("FREE_BUDGET");
  }).immediate();
}
export function finishFreeJob(visitor:string, session:string, id:string, candidate:boolean) {
  db().prepare("UPDATE vibepdf_free_job SET finished=1,refunded=? WHERE id=? AND visitor=? AND session=? AND finished=0").run(Number(!candidate),id,visitor,session);
}

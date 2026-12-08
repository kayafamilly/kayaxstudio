import assert from 'node:assert/strict';
import {recognizeLocalImage,waitForOcrSignal} from '../app_store/vibepdf/ocr-worker-client';
async function main(){
 const previous=globalThis.Worker,instances:FakeWorker[]=[];
 class FakeWorker{
  onmessage?: (event:{data:unknown})=>void;onerror?:(event:{preventDefault:()=>void})=>void;onmessageerror?:()=>void;closed=0;sent=0;
  constructor(){instances.push(this);}postMessage(){this.sent++;}terminate(){this.closed++;}
 }
 Object.assign(globalThis,{Worker:FakeWorker});
 try{
  const png=new Uint8Array([1,2,3]),cancelled=new AbortController();cancelled.abort();await assert.rejects(recognizeLocalImage(png,true,cancelled.signal),/DESIGN_CANCELLED/);assert.equal(instances.length,0);
  const controller=new AbortController(),pending=recognizeLocalImage(png,true,controller.signal),worker=instances.at(-1)!;controller.abort();await assert.rejects(pending,/DESIGN_CANCELLED/);assert.equal(worker.closed,1,'Initialization is disposable before any OCR result');
  worker.onmessage?.({data:{result:{text:'late'}}});assert.equal(worker.closed,1,'Late results cannot reactivate a cancelled operation');assert.deepEqual(png,new Uint8Array([1,2,3]));
  const failed=recognizeLocalImage(png,false);let prevented=false;instances.at(-1)!.onerror?.({preventDefault:()=>{prevented=true;}});await assert.rejects(failed,/OCR_FAILED/);assert(prevented);assert.equal(instances.at(-1)!.closed,1);
  const success=recognizeLocalImage(png,false);instances.at(-1)!.onmessage?.({data:{result:{text:'Recovered',blocks:[]}}});assert.equal((await success).text,'Recovered');assert.equal(instances.at(-1)!.closed,1);
  const abortFont=new AbortController();let rejectFont!:(error:Error)=>void;const font=new Promise<never>((_,reject)=>{rejectFont=reject;}),waiting=waitForOcrSignal(font,abortFont.signal);abortFont.abort();await assert.rejects(waiting,/DESIGN_CANCELLED/);rejectFont(new Error('late font error'));await new Promise(resolve=>setTimeout(resolve,0));
  console.log('PASS: OCR cancellation during initialization, late result isolation, worker error cleanup, recovery, immutable input and cancelled font loading');
 }finally{Object.assign(globalThis,{Worker:previous});}
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

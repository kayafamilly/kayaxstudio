import type {Page} from 'tesseract.js';

export function waitForOcrSignal<T>(work:Promise<T>,signal?:AbortSignal):Promise<T>{
  if(!signal)return work;
  return new Promise((resolve,reject)=>{
    const cancel=()=>{signal.removeEventListener('abort',cancel);reject(new Error('DESIGN_CANCELLED'));};
    signal.addEventListener('abort',cancel,{once:true});
    work.then(value=>{signal.removeEventListener('abort',cancel);resolve(value);},error=>{signal.removeEventListener('abort',cancel);reject(error);});
    if(signal.aborted)cancel();
  });
}

/** Own initialization and recognition in one disposable worker tree. */
export function recognizeLocalImage(png:Uint8Array,fr:boolean,signal?:AbortSignal,sparse?:boolean):Promise<Page>{
  if(signal?.aborted)return Promise.reject(new Error('DESIGN_CANCELLED'));
  return new Promise((resolve,reject)=>{
    let worker:Worker;
    try{worker=new Worker(new URL('./ocr.worker.ts',import.meta.url));}catch{reject(new Error('OCR_FAILED'));return;}
    let settled=false;
    const finish=(error?:string,result?:Page)=>{
      if(settled)return;settled=true;
      clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker.terminate();
      if(error)reject(new Error(error));else resolve(result!);
    };
    const cancel=()=>finish('DESIGN_CANCELLED');
    const timer=setTimeout(()=>finish('OCR_TIMEOUT'),120000);
    worker.onmessage=event=>{if(event.data?.result)finish(undefined,event.data.result);else finish('OCR_FAILED');};
    worker.onerror=event=>{event.preventDefault();finish('OCR_FAILED');};worker.onmessageerror=()=>finish('OCR_FAILED');
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted){cancel();return;}
    const copy=new Uint8Array(png);
    try{worker.postMessage({png:copy,fr,sparse},[copy.buffer]);}catch{finish('OCR_FAILED');}
  });
}

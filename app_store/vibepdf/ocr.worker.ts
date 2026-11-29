import {createWorker,OEM,PSM} from 'tesseract.js';

let started=false;
self.onmessage=async(event:MessageEvent<{png:Uint8Array;fr:boolean;sparse?:boolean}>)=>{
  if(started)return;started=true;
  let worker:Awaited<ReturnType<typeof createWorker>>|undefined;
  try{
    const local=(path:string)=>new URL(path,self.location.href).href;
    worker=await createWorker(event.data.fr?'fra+eng':'eng',OEM.LSTM_ONLY,{
      workerPath:local('/vibepdf/vendor/ocr-worker.min.js'),corePath:local(self.location.protocol === 'kayax:' ? '/vibepdf/vendor/ocr-core/tesseract-core-lstm.wasm.js' : '/vibepdf/vendor/ocr-core'),
      langPath:local('/vibepdf/vendor/resources'),gzip:false,cacheMethod:'none',workerBlobURL:false,
      errorHandler:()=>self.postMessage({error:'OCR_FAILED'}),
    });
    await worker.setParameters({tessedit_pageseg_mode:event.data.sparse?PSM.SPARSE_TEXT:PSM.AUTO});
    const image=new Blob([new Uint8Array(event.data.png).buffer],{type:'image/png'});
    const result=await worker.recognize(image,{}, {text:true,blocks:true});
    self.postMessage({result:result.data});
  }catch{self.postMessage({error:'OCR_FAILED'});}
  finally{await worker?.terminate();}
};

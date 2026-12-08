import { createWorker, OEM, PSM } from 'tesseract.js';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir=mkdtempSync(path.join(os.tmpdir(),'vibepdf-ocr-probe-'));
execFileSync(process.env.VIBEPDF_PDFTOPPM,['-singlefile','-scale-to','2400','-png',process.argv[2],path.join(dir,'page')]);
const worker=await createWorker('fra+eng',OEM.LSTM_ONLY,{langPath:path.resolve('scripts/vibepdf-resources'),gzip:false,cacheMethod:'none'});
try {
 for(const mode of [PSM.AUTO,PSM.SPARSE_TEXT,PSM.SINGLE_BLOCK]) {
  await worker.setParameters({tessedit_pageseg_mode:mode});
  const r=await worker.recognize(readFileSync(path.join(dir,'page.png')),{}, {text:true,blocks:true});
  const words=r.data.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))||[];
  console.log(JSON.stringify({mode,words:words.length,title:words.filter(w=>w.text.toLowerCase().includes((process.argv[3] || "").toLowerCase())).map(w=>({text:w.text,confidence:w.confidence,bbox:w.bbox}))}));
 }
}finally{await worker.terminate();}

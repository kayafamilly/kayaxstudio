import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
const require=createRequire(import.meta.url),{chromium}=require(process.env.KAYAX_PLAYWRIGHT_MODULE||'playwright'),{PDFDocument}=require('pdf-lib'),{createCanvas}=require('@napi-rs/canvas'),native=require('../app_store/vibepdf/native-engine.ts');
const directory=mkdtempSync(path.join(os.tmpdir(),'vibepdf-review-browser-')),hash=bytes=>createHash('sha256').update(bytes).digest('hex'),checks=[];
const canvas=createCanvas(1200,800),ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1200,800);ctx.fillStyle='#142e42';ctx.font='bold 50px Arial';ctx.fillText('LOCAL OCR',80,120);ctx.font='32px Arial';ctx.fillText('ORIGINAL PRESERVED 2026',80,220);
ctx.fillStyle='#e64b35';ctx.fillRect(700,300,200,200);
const doc=await PDFDocument.create(),image=await doc.embedPng(canvas.toBuffer('image/png'));doc.addPage([600,400]).drawImage(image,{x:0,y:0,width:600,height:400});const original=Buffer.from(await doc.save()),file=path.join(directory,'original-scan.pdf');writeFileSync(file,original);
await native.nativeModule(new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
const browser=await chromium.launch({headless:true});
let activePage;
console.log('Artifacts',directory);
try{for(const locale of ['fr','en']){
 const context=await browser.newContext({viewport:locale==='fr'?{width:1440,height:1000}:{width:390,height:844}}),page=await context.newPage(),errors=[];let designCalls=0;activePage=page;page.setDefaultTimeout(180000);page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  window.ocrReviewWorkers=[];window.ocrTestMode='stall';window.ocrTestPulses=0;const channel=`vibepdf-review-${crypto.randomUUID()}`,listener=new BroadcastChannel(channel);listener.onmessage=()=>window.ocrTestPulses++;
  const NativeWorker=window.Worker;
  window.Worker=class extends NativeWorker{
   constructor(...args){super(...args);const record={url:String(args[0]),messages:[]};window.ocrReviewWorkers.push(record);this.addEventListener('error',event=>{record.error=event.message;});this.addEventListener('message',event=>{if(event.data?.error)record.messages.push(event.data.error);});}
   postMessage(data,...args){if(data?.png instanceof Uint8Array&&typeof data.fr==='boolean'&&window.ocrTestMode!=='real'){
    const child=`const c=new BroadcastChannel(${JSON.stringify(channel)});setInterval(()=>c.postMessage('tick'),100);`;
    const code=window.ocrTestMode==='error'?"throw new Error('Simulated OCR startup failure');":`new Worker(URL.createObjectURL(new Blob([${JSON.stringify(child)}],{type:'application/javascript'})));`;
    this.reviewBlob=URL.createObjectURL(new Blob([code],{type:'application/javascript'}));
    this.reviewDelegate=new NativeWorker(this.reviewBlob);this.reviewDelegate.addEventListener('error',event=>{event.preventDefault();this.dispatchEvent(new ErrorEvent('error',{message:event.message,cancelable:true}));});return;
   }return super.postMessage(data,...args);}
   terminate(){this.reviewDelegate?.terminate();if(this.reviewBlob)URL.revokeObjectURL(this.reviewBlob);super.terminate();}
  };
 });
 const pulses=()=>page.evaluate(()=>window.ocrTestPulses);
 await context.route('**/api/vibepdf/session',route=>route.fulfill({json:route.request().method()==='GET'?{localMode:true,signedIn:false,keyConnected:true,trialAvailable:false,verificationRequired:false}:{sessionId:'12345678-1234-4234-8234-123456789abc',trial:false,personal:false,expires:Number.MAX_SAFE_INTEGER}}));
 await context.route('**/api/vibepdf/agent',route=>{const body=route.request().postDataJSON();return route.fulfill({json:{message:'Controlled OCR design test',model:'recorded-review',operations:[{type:'design_document',scope:'page',revision:body.document.revision}]}});});
 await context.route('**/api/vibepdf/design',route=>{const {manifest,stage}=route.request().postDataJSON();if(stage==='review')return route.fulfill({json:{review:{issues:[]}}});designCalls++;return route.fulfill({json:{model:'recorded-review',spec:{message:'Editable local OCR result',revision:manifest.revision,font:'sans',background:'#142e42',foreground:'#ffffff',accent:'#aaddff',bodySize:12,headingSize:16,titleSize:24,pages:manifest.pages.map(p=>({number:p.number,frames:[{x:.06,y:.08,width:.88,height:.84,blockIds:manifest.blocks.map(b=>b.id),gap:8,decoration:'none'}],drawings:[]}))}}});});
 await context.route('**/api/vibepdf/design/finish',route=>route.fulfill({json:{ok:true}}));
 context.on('request',request=>{if(request.method()==='POST'&&request.url().includes('/api/vibepdf/'))assert(!/data:image|iVBORw0KGgo|\/9j\//.test(request.postData()||''),'Image bytes remain local');});
 const fr=locale==='fr',labels={open:fr?'Ouvrir un PDF':'Open a PDF',prompt:fr?'Votre demande à VibePDF':'Your request to VibePDF',send:fr?'Envoyer la demande':'Send request',cancel:fr?'Annuler la demande':'Cancel request',apply:fr?'Appliquer':'Apply',export:fr?'Exporter':'Export'};
 await page.goto(`${process.env.VIBEPDF_TEST_URL||'http://127.0.0.1:3029'}/${locale}/labs/vibepdf`);await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"],input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel(labels.open,{exact:true}).setInputFiles(file);await page.getByText('original-scan.pdf',{exact:true}).waitFor();
 const send=async()=>{await page.getByRole("checkbox",{name:/Joindre une capture|Attach a screenshot/}).uncheck();await page.getByLabel(labels.prompt).fill('Recompose this scanned page and preserve every word.');await page.getByRole('button',{name:labels.send,exact:true}).click();};
 for(let attempt=0;attempt<2;attempt++){
  const before=await pulses();await send();const start=Date.now();while(await pulses()<before+2&&Date.now()-start<90000){if(await page.locator('p[role="alert"]').count())throw new Error(await page.locator('p[role="alert"]').innerText());await new Promise(resolve=>setTimeout(resolve,100));}assert(await pulses()>=before+2,'Simulated stalled initialization must own a running child worker');
  const cancelledAt=Date.now();await page.getByRole('button',{name:labels.cancel,exact:true}).click();await page.getByRole('button',{name:labels.send,exact:true}).waitFor({state:'visible'});await page.waitForFunction(label=>!document.querySelector(`[aria-label="${label}"]`)?.disabled,labels.send,{timeout:5000});assert(Date.now()-cancelledAt<5000,'Cancellation cannot wait for OCR initialization');
  await new Promise(resolve=>setTimeout(resolve,300));const stopped=await pulses();await new Promise(resolve=>setTimeout(resolve,400));assert.equal(await pulses(),stopped,'The independent child BroadcastChannel must stop after supervisor termination');
 }
 checks.push(`${locale}: initialization cancellation twice, no orphan child worker, input reusable`);
 const waitDownload=page.waitForEvent('download');await page.getByRole('button',{name:labels.export,exact:true}).click();const unchanged=path.join(directory,`${locale}-cancelled-original.pdf`);await(await waitDownload).saveAs(unchanged);assert.equal(hash(readFileSync(unchanged)),hash(original));
 await page.evaluate(()=>{window.ocrTestMode='error';});await send();await page.locator('p[role="alert"]').filter({hasText:fr?'reconnaissance locale':'Local text recognition'}).waitFor();await page.waitForFunction(label=>!document.querySelector(`[aria-label="${label}"]`)?.disabled,labels.send,{timeout:5000});checks.push(`${locale}: startup failure reports a recoverable error`);
 await page.evaluate(()=>{window.ocrTestMode='real';});
 const editor=page.getByTestId('element-editor');await page.waitForFunction(()=>document.querySelector('[data-testid="element-editor"]')?.dataset.ready==='true');await editor.scrollIntoViewIfNeeded();const bounds=await editor.boundingBox();await page.mouse.move(bounds.x+bounds.width*.04,bounds.y+bounds.height*.04);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.96,bounds.y+bounds.height*.75,{steps:8});await page.mouse.up();await send();await page.locator('p[role="alert"]').filter({hasText:fr?'trop imbriqués':'too intertwined'}).waitFor();assert.equal(designCalls,0,'Unrecognized pixels must be protected before proposing an opaque region');
 await page.waitForFunction(label=>!document.querySelector(`[aria-label="${label}"]`)?.disabled,labels.send,{timeout:5000});const protectedDownload=page.waitForEvent('download');await page.getByRole('button',{name:labels.export,exact:true}).click();const protectedFile=path.join(directory,`${locale}-protected-original.pdf`);await(await protectedDownload).saveAs(protectedFile);assert.equal(hash(readFileSync(protectedFile)),hash(original));checks.push(`${locale}: scanned region with unrecognized artwork refused, original byte-identical`);
 await page.getByRole('button',{name:fr?'Fermer le document':'Close document',exact:true}).click();await page.getByLabel(labels.open,{exact:true}).setInputFiles(file);await page.getByText('original-scan.pdf',{exact:true}).waitFor();
 await send();await page.getByRole('button',{name:labels.apply,exact:true}).waitFor();await page.getByRole('button',{name:labels.apply,exact:true}).click();await page.getByText(fr?/opération\(s\) appliquée/:/operation\(s\) applied/).waitFor();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:labels.export,exact:true}).click();const output=path.join(directory,`${locale}-editable.pdf`);await(await download).saveAs(output);const graph=await native.inspectElements(new Uint8Array(readFileSync(output)),1);assert(graph.elements.some(e=>e.kind==='text'&&e.editable));assert(graph.elements.some(e=>e.kind==='image'),'Whole-page reconstruction keeps source artwork');assert(graph.elements.map(e=>e.text||'').join('').replace(/\s+/g,'').includes('ORIGINALPRESERVED2026'));
 await page.screenshot({path:path.join(directory,`${locale}-verified.png`),fullPage:true});assert.deepEqual(errors,[]);checks.push(`${locale}: real local OCR recovery, editable export, private image bytes absent from API requests`);await context.close();
}}catch(error){if(activePage){await activePage.screenshot({path:path.join(directory,'failure.png'),fullPage:true}).catch(()=>{});writeFileSync(path.join(directory,'failure.txt'),String(error)+'\n'+await activePage.locator('body').innerText()+'\n'+JSON.stringify(await activePage.evaluate(()=>window.ocrReviewWorkers)));}throw error;}finally{await browser.close();}
writeFileSync(path.join(directory,'report.json'),JSON.stringify({status:'PASS',planner:'recorded responses, no real Gemini calls',ocr:'real local Tesseract after simulated initialization failures',checks},null,2));console.log(JSON.stringify({directory,status:'PASS',checks}));

import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.KAYAX_PLAYWRIGHT_MODULE||'playwright');
const native=require('../app_store/vibepdf/native-engine.ts');
const root=JSON.parse(readFileSync('D:/VibePDF/benchmarks/latest-review.json')).directory;
const protocol=JSON.parse(readFileSync(path.join(root,'protocol.json')));
const directory=path.join(root,`vibepdf-${Date.now()}`);mkdirSync(directory);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
await native.nativeModule(new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
const results=[],browser=await chromium.launch({headless:true});
try {for(const task of ['remove','redesign','scan']) {
 const started=Date.now(),context=await browser.newContext({viewport:{width:1440,height:1050}}),page=await context.newPage(),network=[];
 const input=protocol.inputs[task==='scan'?'scan':'native'].file;
 const result={task,status:'FAIL',input,request:protocol.prompts[task],network};
 page.setDefaultTimeout(360000);page.setDefaultNavigationTimeout(180000);
 page.on('response',async response=>{if(response.url().includes('/api/vibepdf/')&&response.request().method()==='POST'){let body;try{body=await response.json();}catch{} network.push({endpoint:new URL(response.url()).pathname,status:response.status(),model:body?.model,message:body?.message,error:body?.error});}});
 context.on('request',request=>{if(request.method()==='POST'&&request.url().includes('/api/vibepdf/'))assert(!/data:image|iVBORw0KGgo|\/9j\//.test(request.postData()||''),'No image bytes sent to agent');});
 try {
  await page.goto('http://127.0.0.1:3029/fr/labs/vibepdf');
  await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"]')?.disabled===false);
  await page.getByLabel('Ouvrir un PDF',{exact:true}).setInputFiles(input);
  await page.getByText(path.basename(input),{exact:true}).waitFor();
  await page.getByRole("checkbox",{name:/Joindre une capture/}).uncheck();
  await page.getByLabel('Votre demande à VibePDF').fill(protocol.prompts[task]);
  await page.getByRole('button',{name:'Envoyer la demande',exact:true}).click();
  await Promise.race([page.getByRole('button',{name:'Appliquer',exact:true}).waitFor(),page.getByRole('alert').filter({hasText:/./}).waitFor().then(async()=>{throw new Error((await page.getByRole('alert').allTextContents()).join('\n'));})]);
  result.previewMs=Date.now()-started;result.previewText=await page.locator('body').innerText();
  await page.screenshot({path:path.join(directory,`${task}-preview.png`),fullPage:true});
  await page.getByRole('button',{name:'Appliquer',exact:true}).click();
  await page.getByText(/opération\(s\) appliquée/).waitFor();
  async function download(name){const waiting=page.waitForEvent('download');await page.getByRole('button',{name:'Exporter',exact:true}).click();const file=path.join(directory,name);await(await waiting).saveAs(file);return new Uint8Array(readFileSync(file));}
  const bytes=await download(`${task}.pdf`),graph=await native.inspectElements(bytes,1);
  result.output=path.join(directory,`${task}.pdf`);result.elements=graph.elements.map(e=>({kind:e.kind,text:e.text,editable:e.editable,x:e.x,y:e.y,width:e.width,height:e.height,fontSize:e.fontSize}));
  const text=graph.elements.map(e=>e.text||'').join(' '),normalize=s=>s.toLowerCase().replace(/\s+/g,'');
  const expected=protocol.facts.filter(f=>task==='redesign'||f.kind!=='registration');
  result.factsPreserved=expected.filter(f=>normalize(text).includes(normalize(f.text))).length;
  result.expectedFacts=expected.length;result.targetRemoved=!/SIRET|12345678900011/i.test(text);
  if(task!=='scan')assert.equal(result.factsPreserved,expected.length,'All expected facts retained');
  if(task!=='redesign')assert(result.targetRemoved,'SIRET absent from text');
  result.nativeEditableText=graph.elements.filter(e=>e.kind==='text'&&e.editable).length;
  if(task!=='scan')assert(result.nativeEditableText>0,'Native document export is editable');
  else assert(/fond.*image|background.*image/i.test(result.previewText),'Scan fallback disclosed');
  await page.getByRole('button',{name:'Annuler',exact:true}).click();
  result.exactUndo=hash(await download(`${task}-undo.pdf`))===hash(readFileSync(input));assert(result.exactUndo);
  await page.getByRole('button',{name:'Rétablir',exact:true}).click();
  assert.equal(hash(readFileSync(input)),protocol.inputs[task==='scan'?'scan':'native'].sha256);
  result.status='PASS_AUTOMATED';
 }catch(error){result.error=error.stack||String(error);await page.screenshot({path:path.join(directory,`${task}-failure.png`),fullPage:true}).catch(()=>{});result.screen=await page.locator('body').innerText().catch(()=>'');}
 result.durationMs=Date.now()-started;results.push(result);writeFileSync(path.join(directory,'report.json'),JSON.stringify({directory,results,visualReview:'Pending independent Poppler inspection; automated success is not benchmark acceptance'},null,2));console.log(JSON.stringify({task,status:result.status,error:result.error,durationMs:result.durationMs,directory}));await context.close();
}}finally{await browser.close();}
if(results.some(r=>r.status!=='PASS_AUTOMATED'))process.exitCode=1;

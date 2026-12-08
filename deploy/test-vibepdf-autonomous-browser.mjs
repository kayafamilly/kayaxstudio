import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import os from "node:os";
import path from "node:path";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.KAYAX_PLAYWRIGHT_MODULE||"playwright");
const {PDFDocument,StandardFonts,rgb}=require("pdf-lib");
const {createCanvas}=require("@napi-rs/canvas");
const native=require("../app_store/vibepdf/native-engine.ts");
const scanOnly=process.argv.includes("--scan-only"),live=process.argv.includes("--live"),directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-autonomous-")),checks=[];
const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
for(let number=1;number<=2;number++){
  const page=source.addPage([600,800]);
  page.drawText(number===1?"Project Atlas":"Quality review",{x:45,y:735,size:24,font});
  page.drawText(number===1?"Research and accessible design":"Verification and delivery",{x:45,y:680,size:14,font});
  for(let row=0;row<5;row++)page.drawText(`Section ${number}.${row+1}: preserve this information and its meaning.`,{x:45,y:640-row*42,size:11,font});
  page.drawRectangle({x:45,y:250,width:110,height:70,color:rgb(.2,.45,.7)});
}
const original=Buffer.from(await source.save()),file=path.join(directory,"native-original.pdf");writeFileSync(file,original);
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
await native.nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
for(const family of ["sans","serif"])native.setNativeFontForTests(family,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${family==="sans"?"Sans":"Serif"}-Regular.ttf`)));
function proposal(body){
  const manifest=body.manifest,styles=[];
  const pages=manifest.pages.map(p=>{
    const blocks=manifest.blocks.filter(b=>b.page===p.number),text=blocks.filter(b=>b.kind==="text"),title=text.find(b=>b.role==="title")||text[0];
    if(title)styles.push({blockId:title.id,role:"title"});
    const rest=blocks.filter(b=>b!==title);
    return {number:p.number,frames:[],drawings:[],flow:{columns:1,lockColumns:false,headerIds:title?[title.id]:[],sections:rest.map(b=>({blockIds:[b.id],column:1,decoration:"none",layout:"auto",figureSize:"small"})),illustrations:[{kind:"book",color:"#25396a",points:[],x:0,y:0,width:1,height:1}]}};
  });
  return {revision:manifest.revision,message:"Composition complète proposée",font:"sans",background:"#ffffff",foreground:"#172030",accent:"#25396a",bodySize:10,headingSize:14,titleSize:24,styles,pages};
}
let activePage;const browser=await chromium.launch({headless:true,channel:process.env.VIBEPDF_BROWSER_CHANNEL});
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[],requests=[],designBodies=[];
  await page.addInitScript(()=>{window.pdfWorkerDiagnostics=[];const NativeWorker=window.Worker;window.Worker=class extends NativeWorker{constructor(...args){super(...args);this.addEventListener("message",event=>{const {result,error}=event.data||{};if(result?.elements||error)window.pdfWorkerDiagnostics.push({error,scanned:result?.scanned,incomplete:result?.incomplete,elements:result?.elements?.length,text:result?.elements?.filter(e=>e.kind==="text").length,invisible:result?.elements?.filter(e=>e.invisible).length});});}};});activePage=page;page.setDefaultTimeout(120000);page.setDefaultNavigationTimeout(180000);
  page.on("console",message=>{if(message.text().includes("vibepdf_raster"))console.log(message.text());});page.on("pageerror",error=>errors.push(error.message));page.on("dialog",dialog=>dialog.accept());
  context.on("request",request=>{if(request.method()==="POST"&&request.url().includes("/api/vibepdf/")){const {reference,before,after,...body}=request.postDataJSON();if(reference)assert.equal(reference.mime,"image/jpeg");if(before||after){assert.equal(body.stage,"review");assert.equal(before.mime,"image/jpeg");assert.equal(after.mime,"image/jpeg");}assert(!/data:image|iVBORw0KGgo|\/9j\//.test(JSON.stringify(body)),"Only the requested captures can leave the editor");requests.push(request.url());}});
  let stageNext=false,hold=false,release,entered,visualReviewCalls=0;
  if(!live){
    await page.route("**/api/vibepdf/session",route=>route.fulfill({json:route.request().method()==="GET"?{localMode:true,signedIn:false,keyConnected:true,trialAvailable:false,verificationRequired:false}:{sessionId:"12345678-1234-4234-8234-123456789abc",trial:false,personal:false,expires:Number.MAX_SAFE_INTEGER}}));
    await page.route("**/api/vibepdf/agent",route=>{const body=route.request().postDataJSON();if(stageNext){stageNext=false;const target=body.document.elements.find(e=>e.text?.includes("Section 1.5"));assert(target);return route.fulfill({json:{message:"Suppression demandée préparée avant la composition",continueDesign:true,model:"recorded-planner",operations:[{type:"edit_elements",page:1,revision:body.document.revision,changes:[{action:"delete",id:target.id}]}]}});}return route.fulfill({json:{message:"Concevoir le document complet",model:"recorded-planner",operations:[{type:"design_document",scope:"document",revision:body.document.revision}]}});});
    await page.route("**/api/vibepdf/design",async route=>{
      const body=route.request().postDataJSON();
      if(body.stage==="review"){visualReviewCalls++;return route.fulfill({json:{review:{issues:[]}}});}
      designBodies.push(body);if(hold){entered?.();await new Promise(resolve=>{release=resolve;});}
      try{await route.fulfill({json:{model:"recorded-designer",spec:proposal(body)}});}catch(error){if(!hold)throw error;}
    });
    await page.route("**/api/vibepdf/design/finish",route=>route.fulfill({json:{ok:true}}));
  }
  const url=process.env.VIBEPDF_TEST_URL||"http://localhost:3029";
  await page.goto(`${url}/fr/labs/vibepdf`);
  await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel("Ouvrir un PDF",{exact:true}).setInputFiles(file);await page.getByText("native-original.pdf",{exact:true}).waitFor();
  assert(await page.getByRole("checkbox",{name:/Joindre une capture/}).isChecked());
  const input=page.getByLabel("Votre demande à VibePDF");
  async function send(text){await input.fill(text);await page.getByRole("button",{name:"Envoyer la demande",exact:true}).click();}
  async function preview(){await page.waitForFunction(()=>!document.querySelector('[aria-label="Envoyer la demande"]')?.closest("form")?.previousElementSibling?.matches('[role="status"]') && ![...document.querySelectorAll("button")].some(b=>b.textContent.includes("Annuler la demande")),undefined,{timeout:360000});await Promise.race([page.getByRole("button",{name:"Appliquer",exact:true}).waitFor({timeout:360000}),page.getByRole("alert").filter({hasText:/./}).waitFor({timeout:360000}).then(async()=>{throw new Error(await page.getByRole("alert").allTextContents());})]);console.log("Preview ready",designBodies.length);}
  async function download(name){const downloading=page.waitForEvent("download");await page.getByRole("button",{name:"Exporter",exact:true}).click();const target=path.join(directory,name);await(await downloading).saveAs(target);return new Uint8Array(readFileSync(target));}
  if(!scanOnly){await send("Redessine ce document entier en composition illustrée cohérente. Conserve toutes les informations et les deux pages.");await preview();checks.push(live?"real agent and designer via HTTP":"complete document preview in real worker");
  await page.getByRole("button",{name:"Voir avant modification",exact:true}).click();await page.getByRole("button",{name:"Voir la proposition",exact:true}).click();checks.push("before/after comparison");
  if(!live){
    const before=designBodies.at(-1).manifest.revision;
    const captures=page.getByRole("checkbox",{name:/Joindre une capture/});
    const previousReviews=visualReviewCalls;
    assert.equal(previousReviews,1,"The default shares one matching rendered comparison");
    await captures.uncheck();
    await send("Garde ce contenu et propose une composition plus sobre.");await preview();assert(designBodies.at(-1).previous);assert.notEqual(designBodies.at(-1).manifest.revision,before,"Refinement uses the visible draft");checks.push("refine before confirmation");
    assert.equal(visualReviewCalls,previousReviews,"A local review still produces an editable preview with screenshots disabled");
    await captures.check();
    const editor=page.getByTestId("element-editor");await page.waitForFunction(()=>document.querySelector('[data-testid="element-editor"]')?.dataset.ready==="true");await editor.scrollIntoViewIfNeeded();const box=await editor.boundingBox();await page.mouse.move(box.x+box.width*.02,box.y+box.height*.02);await page.mouse.down();await page.mouse.move(box.x+box.width*.96,box.y+box.height*.14,{steps:6});await page.mouse.up();await send("Recompose uniquement cette zone sans toucher au reste.");await preview();assert.equal(designBodies.at(-1).manifest.scope,"region");assert(designBodies.at(-1).manifest.blocks.length<designBodies.at(-2).manifest.blocks.length);checks.push("direct whole-header zone refinement without crossing the next paragraph");
    await page.getByRole("button",{name:"Annuler le plan",exact:true}).click();assert.equal(hash(await download("declined-original.pdf")),hash(original));checks.push("decline leaves original byte-identical");
    await send("Refais la composition complète et conserve toutes les informations.");await preview();
  }
  await page.getByRole("button",{name:"Appliquer",exact:true}).click();await page.getByText(/opération\(s\) appliquée/).waitFor();
  const exported=await download("native-editable.pdf");assert.equal((await PDFDocument.load(exported)).getPageCount(),2);
  for(let number=1;number<=2;number++){const graph=await native.inspectElements(exported,number);assert(graph.elements.some(e=>e.kind==="text"&&e.editable&&e.text?.includes(`Section ${number}.5`)));assert(graph.elements.filter(e=>e.kind==="text").every(e=>e.fontSize>=8.99));}
  await page.getByRole("button",{name:"Annuler",exact:true}).click();assert.equal(hash(await download("undo-original.pdf")),hash(original));await page.getByRole("button",{name:"Rétablir",exact:true}).click();checks.push("editable export and exact undo/redo after export");
  if(!live){
    await page.getByRole("button",{name:"Annuler",exact:true}).click();
    stageNext=true;await send("Retire Section 1.5 et redessine le document entier en conservant tout le reste.");await preview();const stagedText=designBodies.at(-1).manifest.blocks.map(b=>b.text).join(" ");assert(!stagedText.includes("Section 1.5"));assert(stagedText.includes("Section 1.4")&&stagedText.includes("Section 2.5"));await page.getByRole("button",{name:"Appliquer",exact:true}).click();const stagedExport=await download("combined-editable.pdf"),stagedGraph=await native.inspectElements(stagedExport,1);assert(!stagedGraph.elements.some(e=>e.text?.includes("Section 1.5")));await page.getByRole("button",{name:"Annuler",exact:true}).click();assert.equal(hash(await download("combined-undo.pdf")),hash(original));checks.push("content deletion and redesign in one reversible transaction");
    hold=true;const pending=new Promise(resolve=>{entered=resolve;});await send("Conçois une nouvelle version complète.");await pending;
    await page.getByRole("button",{name:"Annuler la demande",exact:true}).click();await page.getByRole("alert").filter({hasText:"Conception annulée"}).waitFor();release();await input.waitFor({state:"visible"});assert(await input.isEnabled());assert.equal(hash(await download("cancel-original.pdf")),hash(original));hold=false;checks.push("cancel in-flight design without late mutation");
  }}
  if(!live){
    const canvas=createCanvas(1200,1600),ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,1200,1600);ctx.fillStyle="#171820";ctx.font="bold 38px Arial";ctx.fillText("PROJECT SUMMARY",60,80);ctx.font="26px Arial";
    for(let row=0;row<26;row++)ctx.fillText("alpha beta gamma delta epsilon zeta eta theta iota kappa",60,150+row*46);
    ctx.font="bold 30px Arial";ctx.fillText("Final verification",60,1510);
    const scan=await PDFDocument.create(),png=await scan.embedPng(canvas.toBuffer("image/png"));scan.addPage([600,800]).drawImage(png,{x:0,y:0,width:600,height:800});
    const scanFile=path.join(directory,"scan-original.pdf");writeFileSync(scanFile,await scan.save());
    await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel("Ouvrir un PDF",{exact:true}).setInputFiles(scanFile);await page.getByText("scan-original.pdf",{exact:true}).waitFor();await send("Recompose cette page scannée en conservant tout le texte reconnu.");await preview();
    const scanned=designBodies.at(-1).manifest,text=scanned.blocks.filter(b=>b.kind==="text").map(b=>b.text).join(" ");assert(text.split(/\s+/).length>200,"Complete OCR must not truncate at the old 200-word cap");assert(/finalverification/i.test(text.replace(/\s+/g,"")),"The last OCR line must survive");
    assert(await page.getByText(/Page 1 reconstruite localement/).count());const revision=scanned.revision;
    await send("Ajuste la composition sans supprimer de contenu.");await preview();assert.notEqual(designBodies.at(-1).manifest.revision,revision,"Refinement reads the visible editable draft without repeating OCR");
    await page.getByRole("button",{name:"Appliquer",exact:true}).click();const scanExport=await download("scan-editable.pdf"),graph=await native.inspectElements(scanExport,1);assert(graph.elements.some(e=>e.kind==="text"&&e.editable));assert(/finalverification/i.test(graph.elements.map(e=>e.text||"").join("").replace(/\s+/g,"")));checks.push("real local OCR over 200 words, disclosed reconstruction, reuse and editable export");
    await page.setViewportSize({width:390,height:844});await page.goto(`${url}/en/labs/vibepdf`);await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel("Open a PDF",{exact:true}).setInputFiles(file);await page.getByLabel("Your request to VibePDF").fill("Redesign the entire document and keep every detail.");await page.getByRole("button",{name:"Send request",exact:true}).click();await page.getByRole("button",{name:"Apply",exact:true}).waitFor();assert(await page.getByRole("button",{name:"View before changes",exact:true}).isVisible());checks.push("English mobile flow");
  }
  await page.screenshot({path:path.join(directory,"final.png"),fullPage:true});assert.deepEqual(errors,[]);assert.equal(hash(readFileSync(file)),hash(original));checks.push("image privacy and original preserved");
  writeFileSync(path.join(directory,"report.json"),JSON.stringify({status:"PASS",live,checks,requests:requests.length},null,2));console.log(JSON.stringify({status:"PASS",live,checks,directory}));
}catch(error){if(activePage){await activePage.screenshot({path:path.join(directory,"failure.png"),fullPage:true}).catch(()=>{});writeFileSync(path.join(directory,"failure.txt"),(error.stack||String(error))+"\n"+JSON.stringify(await activePage.evaluate(()=>window.pdfWorkerDiagnostics))+"\n"+await activePage.locator("body").innerText());}console.error("Artifacts",directory);throw error;}finally{await browser.close();}

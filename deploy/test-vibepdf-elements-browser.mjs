import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.KAYAX_PLAYWRIGHT_MODULE||"playwright");
const {PDFDocument,StandardFonts,PDFDict,PDFName}=require("pdf-lib");
const dir=mkdtempSync(path.join(os.tmpdir(),"vibepdf-elements-browser-"));
const source=await PDFDocument.create();const font=await source.embedFont(StandardFonts.Helvetica);const first=source.addPage([420,595]);
first.drawText("Alex Martin CV",{x:40,y:500,size:20,font});first.drawText("Never share this unselected text",{x:40,y:350,size:12,font});source.addPage([420,595]).drawText("Preserved page two",{x:40,y:500,size:20,font});
const buffer=Buffer.from(await source.save());
const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1050},reducedMotion:"reduce"});const page=await context.newPage();
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const requests=[];let unavailable=false,stale=false,byok=true;
await page.route("**/api/vibepdf/session",route=>route.fulfill({json:route.request().method()==="GET"?{signedIn:byok,keyConnected:byok,verificationRequired:false,trialAvailable:true}:route.request().method()==="DELETE"?{ok:true}:{sessionId:"12345678-1234-4234-8234-123456789abc",expires:Date.now()+86400000,trial:false,personal:byok}}));
await page.route("**/api/vibepdf/agent",route=>{
  const body=route.request().postDataJSON();requests.push(body);
  if(unavailable){unavailable=false;return route.fulfill({status:503,json:{error:"AGENT_UNAVAILABLE"}});}
  const target=body.document.elements?.find(e=>e.kind==="text");
  return route.fulfill({json:{message:"Je propose une composition illustrée éditable.",model:"gemini-test",operations:[{type:"edit_elements",page:1,revision:stale?"0".repeat(64):body.document.revision,changes:[{action:"update",id:target.id,text:"Alex Martin Designer",fontSize:20,x:40,y:40,width:250,height:35,fill:"#6457db"},{action:"add",kind:"ellipse",x:310,y:40,width:60,height:60,fill:"#6457db"}]}]}});
});
const button=name=>page.getByRole("button",{name,exact:true});
async function loaded(){await page.getByText("Outils manuels (facultatifs)",{exact:true}).waitFor();if(!await button("Toute la page").isVisible())await page.getByText("Outils manuels (facultatifs)",{exact:true}).click();await button("Toute la page").waitFor();await page.waitForFunction(()=>document.querySelector("canvas")?.width>10);await page.waitForFunction(()=>Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Toute la page"&&!b.disabled));}
async function open(name="cv.pdf",data=buffer){await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel("Ouvrir un PDF",{exact:true}).setInputFiles({name,mimeType:"application/pdf",buffer:data});await loaded();}
async function clickPoint(x,y){await page.getByTestId("element-editor").evaluate(el=>el.scrollIntoView({block:"start",inline:"nearest"}));const r=await page.getByTestId("element-editor").boundingBox();await page.mouse.click(r.x+x/420*r.width,r.y+y/595*r.height);}
async function approve(){await button("Appliquer").click();await page.waitForFunction(()=>!document.querySelector('[role="status"]'));await loaded();}
async function exportPdf(name){const pending=page.waitForEvent("download");await button("Exporter").click();const d=await pending;const target=path.join(dir,name);await d.saveAs(target);return PDFDocument.load(readFileSync(target));}
try{
  await page.goto(`${process.env.VIBEPDF_TEST_URL||"http://localhost:3029"}/fr/labs/vibepdf`);await open();
  const canvasBox=await page.locator("canvas").boundingBox(),overlayBox=await page.getByTestId("element-editor").boundingBox();assert(Math.abs(canvasBox.width-overlayBox.width)<1,"Overlay must exactly match rendered PDF width");
  await clickPoint(90,85);await page.getByText(/1 élément\(s\) ciblé/).waitFor();assert.equal(await page.getByLabel("Texte de l’élément").inputValue(),"Alex Martin CV");
  assert(await button("Modifier").isDisabled(),"Unchanged properties must not trigger a hidden font replacement");
  await page.getByLabel("Couleur",{exact:true}).fill("#334455");await button("Modifier").click();await approve();
  const styled=await exportPdf("color-only.pdf"),fonts=styled.getPage(0).node.Resources().lookup(PDFName.of("Font"),PDFDict);
  assert(!fonts.entries().some(([,ref])=>styled.context.lookup(ref,PDFDict).get(PDFName.of("BaseFont"))?.toString().includes("Noto")),"Color-only edits preserve original fonts");
  await button("Annuler").click();await loaded();await clickPoint(90,85);
  await page.getByLabel("Texte de l’élément").fill("Alex Martin Designer");await button("Modifier").click();await button("Appliquer").waitFor();assert(await button("Exporter").isDisabled(),"Export must wait for preview confirmation");
  await button("Annuler le plan").click();await loaded();assert.equal((await exportPdf("original.pdf")).getPageCount(),2);
  await clickPoint(90,85);unavailable=true;const prompt=page.getByLabel("Votre demande à VibePDF");await prompt.fill("Transforme ce CV en dessin vectoriel éditable");await button("Envoyer la demande").click();await page.locator('p[role="alert"]').waitFor();assert.equal(await prompt.inputValue(),"Transforme ce CV en dessin vectoriel éditable");
  assert.equal(requests[0].document.elements.length,1);assert(!JSON.stringify(requests[0]).includes("Never share this"));assert.equal(requests[0].reference?.mime,"image/jpeg");assert(requests[0].reference.region.width<requests[0].document.pages[0].width);assert(!requests[0].document.pages.some(p=>p.text));
  await button("Envoyer la demande").click();await button("Appliquer").waitFor();await approve();
  await page.screenshot({path:path.join(dir,"editor-desktop.png"),fullPage:true});
  const changed=await exportPdf("editable.pdf");assert.equal(changed.getPageCount(),2);
  await button("Annuler").click();await button("Rétablir").click();await loaded();
  await clickPoint(100,50);assert.equal(await page.getByLabel("Texte de l’élément").inputValue(),"Alex Martin Designer","Exported composition remains selectable text");
  await page.getByLabel("Zoom",{exact:true}).selectOption("1.3");
  async function drag(x,y,dx,dy){await page.getByTestId("element-editor").evaluate(el=>el.scrollIntoView({block:"start",inline:"nearest"}));const r=await page.getByTestId("element-editor").boundingBox();await page.mouse.move(r.x+x/420*r.width,r.y+y/595*r.height);await page.mouse.down();await page.mouse.move(r.x+(x+dx)/420*r.width,r.y+(y+dy)/595*r.height,{steps:10});await page.mouse.up();}
  await clickPoint(100,50);await drag(100,50,20,40);await approve();await button("Annuler").click();await loaded();
  await clickPoint(340,70);await drag(368,98,20,20);await approve();await clickPoint(340,70);const outline=await page.getByTestId("element-editor").locator("div").first().boundingBox();assert(Math.abs(outline.width-outline.height)<2,"Resize preserves proportions at zoom");await button("Annuler").click();await loaded();
  await page.getByLabel("Outil d’édition").selectOption("zone");await drag(30,30,250,90);await page.getByText(/1 élément\(s\) ciblé/).waitFor();
  stale=true;await prompt.fill("Change le titre");await button("Envoyer la demande").click();await page.locator('p[role="alert"]').waitFor();assert.equal(await prompt.inputValue(),"Change le titre");assert(await button("Annuler le plan").count()===0);stale=false;
  const image=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=40;c.height=40;const x=c.getContext("2d");x.fillStyle="red";x.fillRect(0,0,40,40);return c.toDataURL().split(",")[1];});
  await page.getByLabel("Insérer une image locale",{exact:true}).setInputFiles({name:"private-image.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});await button("Appliquer").waitFor();await approve();assert(await page.getByText(/Capture désactivée/).isVisible());
  await button("Toute la page").click();await prompt.fill("Ajuste la composition en conservant les images locales");await button("Envoyer la demande").click();await button("Appliquer").waitFor();
  assert.equal(requests.at(-1).document.assets.length,1);assert(!requests.at(-1).reference);assert(!Object.keys(requests.at(-1).document.assets[0]).some(k=>["png","rgba","data"].includes(k)));assert(await page.getByRole("checkbox").isDisabled());await button("Annuler le plan").click();await loaded();
  await clickPoint(30,30);await button("Supprimer").click();await approve();
  assert(!requests.some(r=>JSON.stringify(r).includes(image)),"Imported image bytes never enter agent requests");
  await page.getByLabel("Outil d’édition").selectOption("rectangle");await page.getByTestId("element-editor").evaluate(el=>el.scrollIntoView({block:"start",inline:"nearest"}));let r=await page.getByTestId("element-editor").boundingBox();await page.mouse.move(r.x+r.width*.5,r.y+r.height*.4);await page.mouse.down();await page.mouse.move(r.x+r.width*.8,r.y+r.height*.5,{steps:10});await page.mouse.up();await approve();
  await page.getByLabel("Outil d’édition").selectOption("path");await page.getByTestId("element-editor").evaluate(el=>el.scrollIntoView({block:"start",inline:"nearest"}));r=await page.getByTestId("element-editor").boundingBox();await page.mouse.move(r.x+r.width*.4,r.y+r.height*.6);await page.mouse.down();await page.mouse.move(r.x+r.width*.5,r.y+r.height*.7,{steps:10});await page.mouse.move(r.x+r.width*.6,r.y+r.height*.65,{steps:10});await page.mouse.up();await approve();
  await button("Reconstruire la page").click();await button("Appliquer").waitFor();await page.getByText(/son fond devient une image/).first().waitFor();await button("Annuler le plan").click();await loaded();
  const scanData=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=840;c.height=1190;const x=c.getContext("2d");x.fillStyle="white";x.fillRect(0,0,c.width,c.height);x.fillStyle="black";x.font="42px Arial";x.fillText("Alex Martin Designer",80,140);return c.toDataURL().split(",")[1];});
  const scanned=await PDFDocument.create();const scanPage=scanned.addPage([420,595]);scanPage.drawImage(await scanned.embedPng(Buffer.from(scanData,"base64")),{x:0,y:0,width:420,height:595});
  page.once("dialog",d=>d.accept());await button("Fermer le document").click();await open("scan.pdf",Buffer.from(await scanned.save()));
  await button("OCR local").click();await button("Appliquer").waitFor({timeout:120000});await approve();await button("Toute la page").click();await page.getByLabel("Votre demande à VibePDF").fill("Décris la sélection");await button("Envoyer la demande").click();await button("Appliquer").waitFor();assert(requests.at(-1).document.elements.some(e=>e.text?.includes("Alex"))&&requests.at(-1).document.elements.some(e=>e.text?.includes("Martin")),"OCR supplies recognized text without changing the original background");await button("Annuler le plan").click();
  assert.deepEqual(errors,[]);console.log(`PASS: selection privacy, manual edits, preview/cancel/confirm, Gemini retry/stale plan, vector redesign, export/undo/redo, local image, shapes/ink, disclosed rebuild, real local OCR (${dir})`);

  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const phone=await mobile.newPage();let phoneByok=false;
  await phone.clock.install();
  await phone.route("**/api/vibepdf/session",async route=>route.fulfill({json:route.request().method()==="GET"?{signedIn:phoneByok,keyConnected:phoneByok,trialAvailable:true,verificationRequired:false}:{sessionId:"12345678-1234-4234-8234-123456789abc",expires:await phone.evaluate(()=>Date.now()+86400000),trial:false,personal:phoneByok}}));
  await phone.goto((process.env.VIBEPDF_TEST_URL||"http://localhost:3029")+"/en/labs/vibepdf");await phone.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await phone.getByLabel("Open a PDF",{exact:true}).setInputFiles({name:"cv.pdf",mimeType:"application/pdf",buffer});if(!await phone.getByRole("button",{name:"Whole page",exact:true}).isVisible())await phone.getByText("Manual tools (optional)",{exact:true}).click();await phone.getByRole("button",{name:"Whole page",exact:true}).waitFor();await phone.waitForFunction(()=>Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Whole page"&&!b.disabled));
  assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await phone.screenshot({path:path.join(dir,"editor-mobile.png"),fullPage:true});
  async function ink(kind){
    await phone.getByLabel("Editing tool").selectOption("path");const overlay=phone.getByTestId("element-editor");await overlay.scrollIntoViewIfNeeded();const r=await overlay.boundingBox();
    const points=[{x:r.x+r.width*.2,y:r.y+r.height*.3},{x:r.x+r.width*.3,y:r.y+r.height*.4},{x:r.x+r.width*.4,y:r.y+r.height*.35}];const cdp=await mobile.newCDPSession(phone);
    if(kind==="touch"){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...points[0],id:1,radiusX:3,radiusY:3,force:.6}]});
      for(const p of points.slice(1))await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...p,id:1,radiusX:3,radiusY:3,force:.6}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else{
      await cdp.send("Input.dispatchMouseEvent",{type:"mousePressed",...points[0],button:"left",buttons:1,clickCount:1,pointerType:"pen",force:.6});
      for(const p of points.slice(1))await cdp.send("Input.dispatchMouseEvent",{type:"mouseMoved",...p,button:"left",buttons:1,pointerType:"pen",force:.6});
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseReleased",...points.at(-1),button:"left",buttons:0,clickCount:1,pointerType:"pen"});
    }
    await cdp.detach();await phone.getByRole("button",{name:"Apply",exact:true}).waitFor();
  }
  await ink("touch");await phone.getByRole("button",{name:"Apply",exact:true}).click();if(!await phone.getByRole("button",{name:"Whole page",exact:true}).isVisible())await phone.getByText("Manual tools (optional)",{exact:true}).click();await phone.getByRole("button",{name:"Whole page",exact:true}).waitFor();await phone.waitForFunction(()=>Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Whole page"&&!b.disabled));
  await ink("pen");await phone.clock.fastForward(601000);assert(await phone.getByRole("button",{name:"Apply",exact:true}).isVisible(),"Local drawing preview has no obsolete trial timer");assert.equal(await phone.getByRole("link",{name:"Sign in to continue",exact:true}).count(),0);await phone.getByRole("button",{name:"Cancel plan",exact:true}).click();assert(await phone.getByRole("button",{name:"Export",exact:true}).isEnabled());phoneByok=true;await phone.evaluate(()=>window.dispatchEvent(new Event("focus")));assert(await phone.getByText("cv.pdf",{exact:true}).isVisible());
  await mobile.close();console.log("PASS: English mobile UI, touch and pen drawing, preserved local preview after ten minutes and optional BYOK");
}finally{await browser.close();}

import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,mkdtempSync} from "node:fs";
import path from "node:path";
import os from "node:os";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.KAYAX_PLAYWRIGHT_MODULE||"playwright");
const {PDFDocument}=require("pdf-lib");
const [file,specFile]=process.argv.slice(2);assert(file&&specFile);
const proposal=JSON.parse(readFileSync(specFile,"utf8"));
const directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-design-browser-"));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.setDefaultTimeout(90000);page.setDefaultNavigationTimeout(180000);
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/api/vibepdf/session",route=>route.fulfill({json:route.request().method()==="GET"?{localMode:true,keyConnected:true,trialAvailable:true,signedIn:false,verificationRequired:false}:{sessionId:"12345678-1234-4234-8234-123456789abc",expires:Number.MAX_SAFE_INTEGER,trial:false}}));
  await page.route("**/api/vibepdf/agent",route=>{const body=route.request().postDataJSON();return route.fulfill({json:{message:"Nouvelle composition complète proposée",model:"gemini-recorded",operations:[{type:"design_document",scope:"document",revision:body.document.revision}]}});});
  let designCalls=0, reviewCalls=0;
  await page.route("**/api/vibepdf/design",route=>{
    const body=route.request().postDataJSON();
    if(body.stage==="review"){
      reviewCalls++;
      assert.equal(body.before.mime,"image/jpeg");assert.equal(body.after.mime,"image/jpeg");
      assert.equal(body.scope,"page");assert.equal(body.before.region.page,body.after.region.page);
      assert.equal(body.manifest,undefined);
      return route.fulfill({json:{review:{issues:[]}}});
    }
    designCalls++;
    assert(body.manifest.blocks.every(b=>b.kind!=="text"||!/\x02/.test(b.text)),"Malformed native glyph must be reconciled locally before sharing");
    assert(!/data:image|iVBOR|<svg|\/9j\//.test(JSON.stringify(body)),"No image bytes enter design requests");
    return route.fulfill({json:{spec:{...proposal,revision:body.manifest.revision},model:"gemini-recorded"}});
  });
  await page.route("**/api/vibepdf/design/finish",route=>route.fulfill({json:{ok:true}}));
  await page.goto(`${process.env.VIBEPDF_TEST_URL||"http://localhost:3029"}/fr/labs/vibepdf`);
  await page.getByLabel("Ouvrir un PDF",{exact:true}).setInputFiles(file);
  const input=page.getByLabel("Votre demande à VibePDF");
  await input.fill("Transforme ce CV entier en composition illustrée, en conservant toutes les informations.");
  await page.getByRole("button",{name:"Envoyer la demande",exact:true}).click();
  await page.getByRole("button",{name:"Appliquer",exact:true}).waitFor();
  assert.equal(designCalls,1);assert.equal(reviewCalls,1);assert(await input.isEnabled(),"Preview can be refined before confirmation");
  await page.getByRole("button",{name:"Appliquer",exact:true}).click();
  await page.getByText(/opération\(s\) appliquée/).waitFor();
  await page.getByRole("button",{name:"Annuler",exact:true}).click();
  await page.getByRole("button",{name:"Rétablir",exact:true}).click();
  const downloading=page.waitForEvent("download");await page.getByRole("button",{name:"Exporter",exact:true}).click();
  const output=path.join(directory,"editable.pdf");await(await downloading).saveAs(output);
  assert.equal((await PDFDocument.load(readFileSync(output))).getPageCount(),1);
  assert(await page.getByRole("button",{name:"Annuler",exact:true}).isEnabled(),"Export retains undo history");
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:"PASS",checks:["real CV in browser worker","independent glyph reconciliation","image privacy","preview before confirmation","editable export","undo/redo after export"],directory}));
} finally {await browser.close();}

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
const { createCanvas } = require("@napi-rs/canvas");
const live = process.argv.includes("--live");
const table = process.argv.includes("--table");
const cancel = process.argv.includes("--cancel");
const browser = await chromium.launch({ channel: process.env.VIBEPDF_BROWSER_CHANNEL || "msedge" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  const pageErrors = [];
  page.on("pageerror",error=>{ pageErrors.push(error.message); console.error(error.message); });
  page.on("request", request => {
    if (live && request.method()==="POST" && request.url().endsWith("/api/vibepdf/design")) {
      const { manifest, diagnostics }=request.postDataJSON();
      if (!manifest) return;
      console.log("Gemini design:", manifest.blocks.length, "blocks;", JSON.stringify(manifest.output),
        (diagnostics || []).map(issue=>issue.code).join(","));
    }
  });
  page.on("response", response => {
    if (response.url().includes("/api/vibepdf/") && response.status() >= 400) console.error(response.status(),new URL(response.url()).pathname);
  });
  const text = await PDFDocument.create();
  const font = await text.embedFont(StandardFonts.Helvetica);
  for (const label of ["Research budget 1280 EUR", "Delivery scheduled for 2027"]) {
    const sourcePage = text.addPage([500,700]);
    sourcePage.drawText(label,{x:50,y:600,size:18,font});
    if (live || cancel) sourcePage.drawText(label.startsWith("Research") ? "Following review" : "Confirmed by the team",
      {x:50,y:490,size:14,font});

  }
  const scan = createCanvas(1000,1400);
  const context = scan.getContext("2d");
  context.fillStyle = "white"; context.fillRect(0,0,1000,1400);
  context.fillStyle = "black"; context.font = "42px Arial";
  context.fillText("Rapport 2026", 80, 150);
  if (table) {
    context.lineWidth = 4;
    for (const x of [80,400,720]) { context.beginPath(); context.moveTo(x,240); context.lineTo(x,540); context.stroke(); }
    for (const y of [240,390,540]) { context.beginPath(); context.moveTo(80,y); context.lineTo(720,y); context.stroke(); }
    context.fillText("April",110,320);
    context.fillText("1280",430,320);
    context.fillText("May",110,470);
    context.fillText("1400",430,470);
  } else context.fillText("Budget 1280 euros", 80, 245);
  const mixed = await PDFDocument.load(await text.save());
  const raster = await mixed.embedPng(scan.toBuffer("image/png"));
  // Keep the scan page image-only and put native content on the remaining page.
  mixed.removePage(0);
  mixed.insertPage(0,[500,700]).drawImage(raster,{x:0,y:0,width:500,height:700});
  const input = Buffer.from(await (live||cancel?text:mixed).save());
  if (!live) {
    await page.route("**/api/vibepdf/session",route=>route.fulfill({json:route.request().method()==="GET"?{localMode:true,keyConnected:true}:{sessionId:"12345678-1234-4234-8234-123456789abc",expires:Number.MAX_SAFE_INTEGER}}));
    await page.route("**/api/vibepdf/agent",route=>route.fulfill({json:{message:"Refonte intégrale",model:"fixture",operations:[{type:"design_document",scope:"document",revision:route.request().postDataJSON().document.revision}]}}));
    await page.route("**/api/vibepdf/design/finish",route=>route.fulfill({json:{ok:true}}));
    await page.route("**/api/vibepdf/design",route=>{
      const {manifest,diagnostics,stage}=route.request().postDataJSON();
      if(stage==="review")return route.fulfill({json:{review:{issues:[]}}});
      if(diagnostics?.length) console.log(JSON.stringify(diagnostics));
      assert.equal(manifest.output.count,cancel?4:2);
      assert.ok(!/data:image|iVBOR/.test(route.request().postData()));
      if (cancel) {
        assert.equal(manifest.blocks.length,4);
      } else if (table) {
        assert.deepEqual(manifest.blocks.find(block=>block.cells)?.cells.map(cell=>cell.text),["April","1290","May","1400"]);
      } else assert.ok(manifest.blocks.some(block => block.text.includes("1290")));
      const groups = cancel ? manifest.blocks.map(block=>[block.id]) :
        [2,1].map(source=>manifest.blocks.filter(block=>block.page===source).map(block=>block.id));
      const pages = groups.map((blockIds, index)=>({number:index+1,drawings:[],frames:[{
        x:.08,y:.08,width:.84,height:.84,gap:8,decoration:"none",blockIds, ...(table ? {figureHeight:200} : {}),
      }]}));
      return route.fulfill({json:{model:"fixture",spec:{revision:manifest.revision,message:"Vérifier la refonte",font:"sans",background:"#ffffff",foreground:"#171717",accent:"#102060",bodySize:12,headingSize:18,titleSize:26,pages}}});
    });
  }
  const host = process.env.VIBEPDF_TEST_URL || "http://127.0.0.1:3031";
  const bundled = process.env.VIBEPDF_DESKTOP_QA === "1";
  if (bundled) {
    await page.route(/tesseract-core-(?:relaxedsimd|simd)-lstm\.wasm\.js$/, route =>
      route.continue({ url: route.request().url().replace(/core-(?:relaxedsimd|simd)-lstm/, "core-lstm") }));
    await page.addInitScript(() => {
      window.vibePdf = { save: async (filename, bytes) => {
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return true;
      } };
    });
  }
  await page.goto(host + (bundled ? "/?lang=fr&private-chat=1" : "/fr/labs/vibepdf"));
  await page.getByRole("button",{name:"Ouvrir",exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('input[aria-label="Ouvrir un PDF"]')?.disabled);
  await page.getByLabel("Ouvrir un PDF",{exact:true}).setInputFiles({name:"audit.pdf",mimeType:"application/pdf",buffer:input});
  await page.getByText("audit.pdf",{exact:true}).waitFor({timeout:15000});
  await page.getByLabel("Votre demande à VibePDF").fill(live||cancel
    ? "Recompose tout ce PDF en quatre pages A5 paysage. Garde exactement le texte. Place les deux blocs de chaque page source sur des pages séparées et commence par la livraison."
    : "Redistribue tout le contenu en deux pages A5 paysage.");
  await page.getByRole("button",{name:"Envoyer la demande",exact:true}).click();
  if (!live && !cancel) {
    const review=page.getByRole("dialog",{name:"Vérifier le scan"});
    await review.waitFor({timeout:45000});
    console.log("Scan review opened");
    const fields=await review.locator("input").all();
    const choices = await Promise.all(fields.map(async field=>[field,await field.inputValue()]));
    const budget = choices.find(([,value])=>value==="1280")?.[0];
    assert.ok(budget,"Recognized scan budget requires review. OCR values: "+choices.map(([,value])=>value).join(", "));
    await budget.fill("1290");
    await review.getByRole("button",{name:"Valider la lecture"}).click();
    console.log("Scan review confirmed");
  }
  const alert=page.getByRole("alert").filter({hasText:/./});
  const apply=page.getByRole("button",{name:"Appliquer",exact:true});
  await Promise.race([apply.waitFor({timeout:240000}),alert.waitFor({timeout:240000}).then(async()=>{throw new Error(await alert.innerText());})]);
  console.log("Composition preview available");
  if (process.env.VIBEPDF_CHECK_MOVEMENTS) {
    await page.getByText("Emplacement des éléments",{exact:true}).click();
    const entry = page.getByRole("button",{name:/^Page proposée/}).first();
    await entry.click();
    assert.ok(await page.getByRole("button",{name:/^Page d’origine/}).first().isVisible());
  }
  await page.getByRole("button",{name:"Voir avant modification"}).click();
  await page.getByRole("button",{name:"Voir la proposition"}).click();
  if (cancel) {
    if (bundled) {
      await page.getByLabel("Numéro de page").fill("2.5");
      assert.equal(await page.getByLabel("Numéro de page").inputValue(),"2");
    }
    await page.getByLabel("Numéro de page").fill("4");
    await page.getByRole("button",{name:"Annuler le plan",exact:true}).click();
    assert.equal(await page.getByLabel("Numéro de page").inputValue(),"2");
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Exporter",exact:true}).click();
    assert.deepEqual(await readFile(await(await download).path()),input);
    assert.deepEqual(pageErrors,[]);
    console.log("PASS: cancelling from added page 4 safely returns to original page 2");
  } else {
  await apply.click();
  console.log("Composition applied");
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Exporter",exact:true}).click();
  const bytes=await readFile(await (await download).path());
  const output=await PDFDocument.load(bytes);
  assert.equal(output.getPageCount(),live?4:2);
  assert.ok(output.getPages().every(p=>p.getWidth()>p.getHeight()));
  await page.getByRole("button",{name:"Annuler",exact:true}).click();
  const undo=page.waitForEvent("download");
  await page.getByRole("button",{name:"Exporter",exact:true}).click();
  assert.deepEqual(await readFile(await(await undo).path()),input);
  console.log(live?"PASS: real Gemini repagination and exact undo":"PASS: real OCR scan review, mixed PDF reflow with recorded plan, export and exact undo");
  }
} finally { await browser.close(); }

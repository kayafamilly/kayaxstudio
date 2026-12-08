import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString, StandardFonts, degrees, rgb, pushGraphicsState,popGraphicsState,rectangle,clip,endPath } from "pdf-lib";
import { nativeModule, setNativeFontForTests, inspectElements, inspectDesignElements, composeDesign, editElements, designMetrics } from "../app_store/vibepdf/native-engine";
import { inspectPdf } from "../app_store/vibepdf/engine";
import { buildDesignManifest } from "../app_store/vibepdf/design-manifest";
import { designDiagnostics, type DesignSpec } from "../app_store/vibepdf/design-contracts";
import { compactText, layoutDesign } from "../app_store/vibepdf/design-layout";
import { compileDesignFlow, recoverDesignFlow } from "../app_store/vibepdf/design-flow";
import { rasterComponents,rasterRegionIsClear } from "../app_store/vibepdf/design-raster";
import { readingLineText } from "../app_store/vibepdf/text-extraction";
import { canReduceType, inspectDesignQuality, resolveMeasuredReviewFinding } from "../app_store/vibepdf/design-quality";
import { AgentWorkspace } from "../app_store/vibepdf/agent-workspace";
import type { PdfWorker } from "../app_store/vibepdf/worker-client";

async function main() {
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  for(const family of ["sans","serif"]) setNativeFontForTests(family,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${family==="sans"?"Sans":"Serif"}-Regular.ttf`)));
  const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
  for(const angle of [0,90,180,270]) {
    const p=source.addPage([595,842]);p.setCropBox(20,30,550,770);p.setRotation(degrees(angle));
    p.drawText("Alex Martin - Product Designer",{x:60,y:730,size:20,font});
    p.drawText("Experience professionnelle",{x:60,y:660,size:14,font});
    p.drawText("2020-2026 : conception de produits accessibles.",{x:60,y:630,size:11,font});
    p.drawText("Contact : alex@example.test - 0600000000",{x:60,y:600,size:11,font});
    p.drawRectangle({x:60,y:510,width:90,height:50,color:rgb(.2,.4,.6)});
  }
  const bytes=await source.save(),copy=bytes.slice(),info=await inspectPdf(bytes),graphs=[];
  for(let p=1;p<=info.pageCount;p++) graphs.push(await inspectDesignElements(bytes,p));
  const manifest=buildDesignManifest(info,graphs,"document");
  const spec:DesignSpec={message:"Composition illustrée",revision:manifest.revision,font:"sans",background:"#ffffff",foreground:"#172030",accent:"#25396a",bodySize:11,headingSize:14,titleSize:20,pages:manifest.pages.map(p=>({number:p.number,frames:[{x:.08,y:.1,width:.75,height:.8,blockIds:manifest.blocks.filter(b=>b.page===p.number).map(b=>b.id),gap:8,decoration:"timeline"}],drawings:[{x:.87,y:.1,width:.05,height:.05,kind:"leaf",color:"#25396a",points:[]}]}))};
  assert.deepEqual(designDiagnostics(manifest,spec),[]);
  const result=await composeDesign(bytes,manifest,spec);
  assert.deepEqual(result.diagnostics,[]);assert(result.bytes&&result.info);
  assert.deepEqual(bytes,copy);assert.equal(result.info.pageCount,4);
  const linked=await PDFDocument.create();
  const linkedPage=linked.addPage([595,842]);
  const linkedFont=await linked.embedFont(StandardFonts.Helvetica);
  const uri="https://example.invalid/portfolio";
  const originalRect=[55,688,160,710];
  linkedPage.drawText("Portfolio",{x:60,y:692,size:14,font:linkedFont});
  linkedPage.node.addAnnot(linked.context.register(linked.context.obj({
    Type:"Annot",Subtype:"Link",Rect:originalRect,Border:[0,0,0],A:{S:"URI",URI:PDFString.of(uri)},
  })));
  const linkedBytes=await linked.save();
  const linkedInfo=await inspectPdf(linkedBytes);
  const linkedManifest=buildDesignManifest(linkedInfo,[await inspectDesignElements(linkedBytes,1)],"page");
  const inspection=new AgentWorkspace(linkedBytes,linkedInfo,1,{elements:inspectElements} as PdfWorker,false);
  await assert.rejects(()=>inspection.inspect({type:"inspect_document",page:1,ocr:true}),/DESIGN_ANNOTATIONS_UNSUPPORTED/);
  const linkedSpec:DesignSpec={...spec,revision:linkedManifest.revision,pages:[{number:1,drawings:[],
    frames:[{x:.4,y:.5,width:.5,height:.2,blockIds:linkedManifest.blocks.map(block=>block.id),gap:4,decoration:"none"}],
  }]};
  const linkedResult=await composeDesign(linkedBytes,linkedManifest,linkedSpec);
  assert(linkedResult.bytes);
  const savedLink=(await PDFDocument.load(linkedResult.bytes)).getPage(0).node.Annots()!.lookup(0,PDFDict);
  const savedUri=savedLink.lookup(PDFName.of("A"),PDFDict).lookup(PDFName.of("URI"),PDFString).decodeText();
  assert.equal(savedUri,uri);
  const rect=savedLink.lookup(PDFName.of("Rect"),PDFArray).asArray().map(item=>(item as PDFNumber).asNumber());
  const label=(await inspectElements(linkedResult.bytes,1)).elements.find(element=>element.text==="Portfolio")!;
  assert(Math.abs(rect[0]-label.x)<.1 && Math.abs(rect[3]-(842-label.y))<.1,"The clickable area follows the rendered text");
  linkedPage.node.addAnnot(linked.context.register(linked.context.obj({Type:"Annot",Subtype:"Text",Rect:[30,50,52,72]})));
  const annotated=await linked.save();
  const annotatedManifest=buildDesignManifest(await inspectPdf(annotated),[await inspectDesignElements(annotated,1)],"page");
  await assert.rejects(()=>composeDesign(annotated,annotatedManifest,{...linkedSpec,revision:annotatedManifest.revision}),/DESIGN_ANNOTATIONS_UNSUPPORTED/);

  const artworkSpec:DesignSpec={...linkedSpec,pages:[{...linkedSpec.pages[0],
    drawings:[{kind:"rectangle",layer:"background",x:.04,y:.04,width:.5,height:.3,color:"#dddddd",points:[]}],
    artwork:[{x:.08,y:.08,width:.3,height:.2,concept:"An illustration on its own panel",sourceBlockIds:[linkedManifest.blocks[0].id],
      nodes:[{id:"book",kind:"book",x:.1,y:.1,width:.6,height:.6}],links:[]}],
  }]};
  assert.deepEqual(inspectDesignQuality(linkedManifest,artworkSpec,artworkSpec.pages[0],[],false),[],"An illustrated panel is not empty");
  assert(!canReduceType("Ne réduis pas la taille du texte. Resserre les marges."));
  assert(!canReduceType("Do not reduce the body text or font size."));
  assert(canReduceType("Réduis la taille du texte courant."));
  const portfolio = linkedManifest.blocks.find(block => block.text === "Portfolio")!;
  const reviewManifest = { ...linkedManifest, blocks: [{ ...portfolio, role: "heading" as const }] };
  const heading = { ...label, group: `vibepdf-design:${portfolio.id}`, fill: "#1A4314", x: 60, y: 220, width: 100 };
  const reviewRegion = { x: 0, y: 0, width: 595, height: 842 };
  const hueFinding = { reason: "MISSED_DIRECTION" as const, area: { x: .08, y: .25, width: .4, height: .08 },
    note: "Les titres ne sont pas en vert foncé (#1a4314) comme demandé." };
  assert.equal(resolveMeasuredReviewFinding(hueFinding,reviewManifest,reviewRegion,[heading]),true);
  assert.equal(resolveMeasuredReviewFinding(hueFinding,reviewManifest,reviewRegion,[{...heading,fill:"#222222"}]),false);
  assert.equal(resolveMeasuredReviewFinding({...hueFinding,note:hueFinding.note+" Le titre est trop petit."},reviewManifest,reviewRegion,[heading]),undefined);
  const gapFinding = { ...hueFinding, note: "La section Portfolio est repoussée avec un grand espace vide au-dessus." };
  const paragraph = { ...heading, y: 102, height: 13, group:"vibepdf-design:paragraph", text:"Paragraphe précédent" };
  assert.equal(resolveMeasuredReviewFinding(gapFinding,reviewManifest,reviewRegion,[heading,paragraph]),false);
  assert.equal(resolveMeasuredReviewFinding(gapFinding,reviewManifest,reviewRegion,[heading,{...paragraph,y:194}]),true);
  const mark={...linkedManifest.blocks[0], id:"mark", kind:"graphic" as const, role:"graphic" as const, text:"", x:36,y:28,width:35,height:35};
  const brand={...linkedManifest.blocks[0], id:"brand", text:"Portfolio", x:82,y:30};
  const tag={...brand,id:"label",text:"Other label",x:420,y:30};
  const marked={...linkedManifest,alignInlineMarks:true as const,blocks:[mark,brand,tag]};
  const unaligned:DesignSpec={...linkedSpec,pages:[{number:1,frames:[],drawings:[],
    measuredBands:[{height:1,cells:[{weight:1,blockIds:[mark.id,brand.id,tag.id]}]}],
  }]};
  const aligned=compileDesignFlow(marked,unaligned,Object.fromEntries([..."PortfolioOther lab"].map(char=>[char,.5])));
  const identity=aligned.spec.pages[0].frames;
  assert.deepEqual(identity.map(frame=>frame.blockIds),[["mark"],["brand"],["label"]]);
  assert.equal(new Set(identity.map(frame=>frame.y)).size,1,"A distant label must not prevent the mark and its name from sharing a row");
  for(const p of manifest.pages) {
    const g=await inspectElements(result.bytes,p.number);
    for(const block of manifest.blocks.filter(b=>b.page===p.number&&b.kind==="text")) assert.equal(compactText(g.elements.filter(e=>e.group===`vibepdf-design:${block.id}`).sort((a,b)=>a.y-b.y||a.x-b.x).map(e=>e.text||"").join("")),compactText(block.text));
    assert(g.elements.filter(e=>e.kind==="text").every(e=>e.editable&&e.fontSize!>=9));
    const text=g.elements.find(e=>e.kind==="text")!;
    const changed=await editElements(result.bytes,{type:"edit_elements",revision:g.revision,page:p.number,changes:[{action:"update",id:text.id,text:"Reeditable",fontSize:12,width:120,height:25}]});
    assert((await inspectElements(changed.bytes,p.number)).elements.some(e=>e.text==="Reeditable"));
  }
  const reopened=[];for(let p=1;p<=4;p++) reopened.push(await inspectElements(result.bytes,p));
  const again=buildDesignManifest(result.info,reopened,"document");
  assert.equal(again.blocks.filter(b=>b.kind==="text").length,manifest.blocks.filter(b=>b.kind==="text").length,"Stable semantic blocks survive export/reimport");
  const broken=structuredClone(spec);broken.pages[0].frames[0].blockIds.pop();assert(designDiagnostics(manifest,broken).some(d=>d.code==="COVERAGE"));
  broken.pages[0].frames[0].height=.01;
  const recovered=recoverDesignFlow(manifest,broken,"fr");
  assert(recovered?.message.startsWith("Proposition alternative"));
  assert(recovered);
  const recoveredPdf=await composeDesign(bytes,manifest,recovered);
  assert.deepEqual(recoveredPdf.diagnostics,[]);
  assert.equal(recoveredPdf.info?.pageCount,manifest.pages.length);
  assert(recoveredPdf.spec);
  assert.deepEqual(recoveredPdf.spec.pages.flatMap(p=>p.frames.flatMap(f=>f.blockIds)).sort(),manifest.blocks.map(b=>b.id).sort());
  assert.equal(recoverDesignFlow({...manifest,requirements:{asymmetric:false,largeIllustration:true}},broken,"fr"),undefined);
  const measured:DesignSpec={...spec,pages:manifest.pages.map(page=>{
    const ids=manifest.blocks.filter(b=>b.page===page.number).map(b=>b.id);
    return {number:page.number,frames:[],drawings:[],measuredBands:[
      {height:1,cells:[{weight:3,blockIds:ids.slice(0,2),background:"#ffffff"},{weight:2,blockIds:[ids[0]]}]},
    ]};
  })};
  const firstRender=await composeDesign(bytes,manifest,measured);
  assert.deepEqual(firstRender.diagnostics,[],"The first render allocates space and recovers all omitted and duplicated source assignments");
  assert(firstRender.spec&&firstRender.bytes);
  assert.deepEqual(firstRender.spec.pages.flatMap(p=>p.frames.flatMap(f=>f.blockIds)).sort(),manifest.blocks.map(b=>b.id).sort());
  const missingPage=await composeDesign(bytes,manifest,{...measured,pages:measured.pages.slice(0,1)});
  assert.deepEqual(missingPage.diagnostics,[]);
  assert.equal(missingPage.info?.pageCount,manifest.pages.length);
  const tableSource = await PDFDocument.create();
  const tableFont = await tableSource.embedFont(StandardFonts.Helvetica);
  const tableBold = await tableSource.embedFont(StandardFonts.HelveticaBold);
  const tablePage = tableSource.addPage([500, 500]);
  const sourceRows = [["Service", "Units", "Price"], ["Engineering", "1", "420"], ["Field survey", "2", "650"], ["Installation", "12", "1200"]];
  for (const [row, values] of sourceRows.entries()) {
    const y = 420 - row * 26;
    for (const [column, text] of values.entries()) tablePage.drawText(text, { x: [40, 270, 370][column], y, size: 11, font: tableFont });
    tablePage.drawLine({ start: { x: 36, y: y - 8 }, end: { x: 465, y: y - 8 }, thickness: .6 });
  }
  const totals = [["Subtotal", "2 270 €"], ["Tax", "454 €"], ["Total", "2 724 €"]];
  for (const [row, [label, value]] of totals.entries()) {
    const y = 300 - row * 24;
    tablePage.drawText(label, { x: 270, y, size: 11, font: tableFont });
    tablePage.drawText(value, { x: 370, y, size: 11, font: tableFont });
  }
  tablePage.drawText("Installation", { x: 40, y: 200, size: 11, font: tableBold });
  tablePage.drawText(" after 12 days", { x: 40 + tableBold.widthOfTextAtSize("Installation", 11), y: 200, size: 11, font: tableFont });
  const tableBytes = await tableSource.save();
  const tableManifest = buildDesignManifest(await inspectPdf(tableBytes), [await inspectDesignElements(tableBytes, 1)], "page");
  assert(tableManifest.blocks.some(block => block.text === "Installation after 12 days"), "An inline label stays with its value");
  const tableResult = await composeDesign(tableBytes, tableManifest, { ...spec, revision: tableManifest.revision, pages: [{
    number: 1, frames: [], drawings: [], measuredBands: [{ height: 1, cells: [{ weight: 1, blockIds: tableManifest.blocks.map(block => block.id) }] }],
  }] });
  assert.deepEqual(tableResult.diagnostics, []);
  assert(tableResult.spec && tableResult.bytes);
  const tableFrames = tableResult.spec.pages[0].frames;
  for (const row of [...sourceRows, ...totals]) {
    const ids = row.map(value => tableManifest.blocks.find(block => block.text === value)!.id);
    const cells = ids.map(id => tableFrames.find(frame => frame.blockIds.includes(id))!);
    assert.equal(new Set(cells.map(cell => cell.y)).size, 1, "Each price and quantity stays on its source row");
    assert(cells.every((cell, index) => index === 0 || cells[index-1].x < cell.x), "Table columns cannot be stacked");
  }
  const dense=structuredClone(spec);dense.pages[0].frames[0].height=.01;
  assert(layoutDesign(manifest,dense,await designMetrics(bytes,manifest,"sans")).diagnostics.some(d=>d.code==="OVERFLOW"));
  const badLedger=structuredClone(manifest);badLedger.blocks[0].text="Forged content";
  await assert.rejects(()=>composeDesign(bytes,badLedger,spec),/DESIGN_INVENTORY_INCOMPLETE/);
  await assert.rejects(()=>composeDesign(result.bytes,manifest,spec),/STALE_DOCUMENT/);
  const flow:DesignSpec={...spec,styles:manifest.blocks.filter(b=>b.kind==="text").map((b,index)=>({blockId:b.id,role:index%4===0?"title":index%4===1?"heading":"body"})),pages:manifest.pages.map(p=>{
    const text=manifest.blocks.filter(b=>b.page===p.number&&b.kind==="text"),graphic=manifest.blocks.filter(b=>b.page===p.number&&b.kind==="graphic");
    return {number:p.number,frames:[],drawings:[],flow:{columns:2,headerIds:[text[0].id],sections:[{blockIds:[text[1].id,text[2].id],column:1,group:text[1].id,decoration:"timeline"},{blockIds:[text[3].id],column:2,decoration:"cards"},...graphic.map(b=>({blockIds:[b.id],column:2,decoration:"none" as const,figureSize:"small" as const}))],illustrations:[{kind:"leaf",color:spec.accent,points:[],x:0,y:0,width:1,height:1}]}};
  })};
  const designed=await composeDesign(bytes,manifest,flow);assert.deepEqual(designed.diagnostics,[]);assert(designed.bytes&&designed.spec);
  for(const p of designed.spec.pages){const ids=p.frames.flatMap(f=>f.blockIds);assert.equal(new Set(ids).size,ids.length);assert(p.frames.some(f=>f.decoration==="cards"));}
  const grouped=structuredClone(flow);for(const p of grouped.pages){const section=p.flow!.sections[0],anchor=section.blockIds[0],child=section.blockIds.pop()!;section.group=anchor;p.flow!.sections.push({blockIds:[child],column:2,group:anchor,decoration:"none"});}
  const bound=compileDesignFlow(manifest,grouped,await designMetrics(bytes,manifest,"sans"));assert.deepEqual(bound.diagnostics,[]);for(const p of bound.spec.pages){const sections=p.flow!.sections,group=sections[0].group,children=sections.filter(s=>s.group===group);assert.equal(children.length,2);assert.equal(new Set(children.map(s=>s.column)).size,1);assert.equal(sections.indexOf(children[1]),sections.indexOf(children[0])+1,"Semantic children stay contiguous");}
  const croppedSource=await PDFDocument.create(),croppedPage=croppedSource.addPage([400,400]);croppedPage.setCropBox(100,100,200,200);croppedPage.drawText("Outside crop",{x:10,y:350,size:14});croppedPage.drawText("Visible",{x:130,y:230,size:14});const croppedBytes=await croppedSource.save(),croppedGraph=await inspectDesignElements(croppedBytes,1),croppedInfo=await inspectPdf(croppedBytes);assert(croppedGraph.incomplete);assert(croppedGraph.elements.some(e=>e.text==="Outside crop"&&e.clipped&&!e.editable));assert.throws(()=>buildDesignManifest(croppedInfo,[croppedGraph],"page"),/DESIGN_INVENTORY_INCOMPLETE/);
  const shortLabels=structuredClone(manifest);shortLabels.blocks=shortLabels.blocks.map(b=>b.kind==="text"?{...b,text:"AI",role:"body" as const}:b);const shortFlow=structuredClone(flow);shortFlow.styles=[];shortFlow.pages.forEach(p=>{p.flow!.headerIds=[];p.flow!.sections=[{blockIds:shortLabels.blocks.filter(b=>b.page===p.number).map(b=>b.id),column:1,decoration:"timeline",layout:"inline"}];});const shortLayout=compileDesignFlow(shortLabels,shortFlow,{A:.6,I:.3," ":.3});assert.deepEqual(shortLayout.diagnostics,[],"Short inline timeline labels reserve their indent before measuring text");assert.deepEqual(layoutDesign(shortLabels,shortLayout.spec,{A:.6,I:.3," ":.3}).diagnostics,[]);
  const forgedStyle=structuredClone(flow);forgedStyle.styles![0].text="Deleted information";assert(designDiagnostics(manifest,forgedStyle).some(d=>d.code==="COVERAGE"));
  const tiny=structuredClone(manifest);tiny.pages=tiny.pages.map(p=>({...p,width:90,height:80}));const locked=structuredClone(flow);locked.pages.forEach(p=>{p.flow!.lockColumns=true;p.flow!.columns=2;});
  const rejected=compileDesignFlow(tiny,locked,await designMetrics(bytes,manifest,"sans"));assert(rejected.diagnostics.some(d=>d.code==="OVERFLOW"));assert(rejected.spec.pages.every(p=>p.flow!.columns===2));
  const tracked=[..."HELLOWORLD"].map((text,index)=>({id:`letter${index}`,kind:"text" as const,text,x:index*8+(index>=5?5:0),y:0,width:5,height:10,fontSize:10,order:index,editable:true}));
  assert.equal(readingLineText(tracked,"H E L L O W O R L D"),"HELLO WORLD");
  const pixels=new Uint8ClampedArray(64*64*4).fill(255);for(const [x,y]of [[2,3],[40,46],[60,60]]){const i=(y*64+x)*4;pixels[i]=0;pixels[i+1]=0;pixels[i+2]=0;}
  const crops=rasterComponents(pixels,64,64,[255,255,255],8);for(const [x,y]of [[2,3],[40,46],[60,60]])assert.equal(crops.filter(b=>x>=b.x&&x<b.x+b.width&&y>=b.y&&y<b.y+b.height).length,1,"Every residual source pixel is retained once");
  assert(!rasterRegionIsClear(pixels,64,64,{x:0,y:0,width:16,height:16},[255,255,255]),'An unrecognized source pixel cannot be hidden under a new region background');assert(rasterRegionIsClear(pixels,64,64,{x:16,y:0,width:16,height:16},[255,255,255]),'A clean reconstructed region may receive a new background');
  let nested:Uint8Array=bytes;for(let i=0;i<10;i++){const document=await PDFDocument.create(),[embedded]=await document.embedPdf(nested,[0]);document.addPage([595,842]).drawPage(embedded);nested=await document.save();}
  const deep=await inspectDesignElements(nested,1);assert(deep.incomplete);assert.throws(()=>buildDesignManifest({...info,pageCount:1,pages:[info.pages[0]]},[deep],"page"),/DESIGN_INVENTORY_INCOMPLETE/);
  const clippedPdf=await PDFDocument.create(),clippedPage=clippedPdf.addPage([400,400]);clippedPage.pushOperators(pushGraphicsState(),rectangle(30,30,80,80),clip(),endPath());clippedPage.drawRectangle({x:0,y:0,width:300,height:300,color:rgb(1,0,0)});clippedPage.pushOperators(popGraphicsState());const clippedBytes=await clippedPdf.save(),clippedInventory=await inspectDesignElements(clippedBytes,1);assert(clippedInventory.incomplete,"Internal clipping requires a disclosed local reconstruction, never naked leaf copying");
  const late=await PDFDocument.create();for(let p=0;p<13;p++)late.addPage([595,842]);late.getPage(12).drawText("Later page",{x:40,y:700,size:20});const later=await late.save(),laterInfo=await inspectPdf(later),laterGraph=await inspectDesignElements(later,13);assert.equal(buildDesignManifest(laterInfo,[laterGraph],"page").pages[0].number,13);
  const dir=mkdtempSync(path.join(os.tmpdir(),"vibepdf-design-"));writeFileSync(path.join(dir,"original.pdf"),bytes);writeFileSync(path.join(dir,"editable.pdf"),result.bytes);
  writeFileSync(path.join(dir,"flow-editable.pdf"),designed.bytes);
  console.log(JSON.stringify({status:"PASS",checks:["complete ledger","native vector conservation","native editable text","font floor","four rotations and crop","reimport semantic IDs","no omissions","dense refusal","stale refusal","original intact","semantic flow","cards and timeline","locked columns","forged style refusal","tracked headings","raster ink conservation","deep inventory refusal","page 13 scope","semantic group continuity","cropped content protection","internal clip detection","inline timeline inset"],artifacts:dir}));
}
void main();

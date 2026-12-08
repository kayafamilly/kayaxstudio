import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { nativeModule, inspectElements, editElements, setNativeFontForTests } from "../app_store/vibepdf/native-engine";
import { editElementsSchema } from "../app_store/vibepdf/elements";
import type { ElementChange, LocalAsset } from "../app_store/vibepdf/elements";

async function main() {
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  setNativeFontForTests("sans",new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSans-Regular.ttf")));
  setNativeFontForTests("serif",new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSerif-Regular.ttf")));
  const source=await PDFDocument.create();const font=await source.embedFont(StandardFonts.Helvetica);
  const first=source.addPage([420,595]);first.drawText("Alex Martin CV",{x:40,y:520,size:18,font});first.drawRectangle({x:40,y:400,width:120,height:40,color:rgb(1,0,0)});
  first.drawText("Private unselected text",{x:40,y:350,size:12,font});
  for(const angle of [90,180,270]){const p=source.addPage([500,600]);p.setCropBox(30,40,420,500);p.setRotation(degrees(angle));p.drawText("Rotated",{x:100,y:350,font,size:16});}
  const nested=source.addPage([420,595]);const form=await source.embedPage(first);nested.drawPage(form,{x:20,y:20,width:350,height:500});
  const original=await source.save();const originalCopy=original.slice();let bytes=original;
  async function apply(changes:ElementChange[],page=1,assets:LocalAsset[]=[]){const graph=await inspectElements(bytes,page);const result=await editElements(bytes,{type:"edit_elements",revision:graph.revision,page,changes},assets);bytes=result.bytes;assert.equal(result.info.pageCount,5);return inspectElements(bytes,page);}
  let graph=await inspectElements(bytes,1);assert.equal(graph.elements.filter(e=>e.kind==="text").length,2);
  const text=graph.elements.find(e=>e.text==="Alex Martin CV")!;
  graph=await apply([{action:"update",id:text.id,text:"Alex Martin — designer",fontSize:16,x:30,y:30,width:350,height:40,fill:"#112233"}]);
  assert(graph.elements.some(e=>e.text==="Alex Martin — designer"&&e.fill==="#112233"));
  const rect=graph.elements.find(e=>e.kind==="path")!;
  graph=await apply([{action:"update",id:rect.id,x:80,y:150,width:180,height:60}]);
  const moved=graph.elements.find(e=>e.kind==="path")!;assert(Math.abs(moved.x-80)<0.05);assert(Math.abs(moved.height-60)<0.05);
  graph=await apply([{action:"duplicate",id:moved.id,x:100,y:250}]);assert.equal(graph.elements.filter(e=>e.kind==="path").length,2);
  const paths=graph.elements.filter(e=>e.kind==="path");graph=await apply(paths.map(e=>({action:"group",id:e.id,group:"test-group"})));assert.equal(graph.elements.filter(e=>e.group==="test-group").length,2);
  graph=await apply([{action:"add",kind:"ellipse",x:220,y:200,width:100,height:80,fill:"#6543aa"},{action:"add",kind:"path",x:10,y:300,width:100,height:60,points:[{x:0,y:0},{x:20,y:60},{x:100,y:20}],stroke:"#123456",strokeWidth:2}]);
  assert.equal(graph.elements.filter(e=>e.kind==="path").length,4);
  const toBack=graph.elements.filter(e=>e.group==="test-group");graph=await apply(toBack.map(e=>({action:"reorder",id:e.id,order:"back"})));assert.deepEqual(graph.elements.slice(0,2).map(e=>Math.round(e.x)),toBack.map(e=>Math.round(e.x)),"Group stacking order survives send backward");
  const rgba=new Uint8Array([255,0,0,255,0,255,0,255,0,0,255,255,255,255,0,255]);
  graph=await apply([{action:"add",kind:"image",assetId:"local-test",x:300,y:40,width:50,height:50} ],1,[{id:"local-test",name:"test",width:2,height:2,rgba,png:new Uint8Array()}]);assert(graph.elements.some(e=>e.kind==="image"));
  const doomed=graph.elements.find(e=>e.text==="Private unselected text")!;graph=await apply([{action:"delete",id:doomed.id}]);assert(!graph.elements.some(e=>e.text==="Private unselected text"));
  await assert.rejects(()=>editElements(bytes,{type:"edit_elements",revision:"0".repeat(64),page:1,changes:[{action:"delete",id:doomed.id}]}),/STALE_DOCUMENT/);
  for(let page=2;page<=4;page++){graph=await inspectElements(bytes,page);graph=await apply([{action:"update",id:graph.elements.find(e=>e.kind==="text")!.id,x:40,y:50}],page);const e=graph.elements.find(e=>e.kind==="text")!;assert(Math.abs(e.x-40)<0.05&&Math.abs(e.y-50)<0.05,`crop/rotation page ${page}`);}
  graph=await inspectElements(bytes,5);const child=graph.elements.find(e=>e.kind==="text")!;
  await assert.rejects(()=>apply([{action:"update",id:child.id,x:60,y:60}],5),/RECONSTRUCTION_REQUIRED/,"nested mutation must never silently disappear");
  graph=await apply([{action:"duplicate",id:graph.elements.find(e=>e.kind==="text")!.id,x:60,y:200}],5);assert(graph.elements.filter(e=>e.kind==="text").length>=3);
  assert(!editElementsSchema.safeParse({type:"edit_elements",revision:graph.revision,page:1,changes:[{action:"update",id:"p1:0"}]}).success,"No silent empty updates");
  await apply([{action:"add",kind:"line",x:200,y:300,width:0,height:50,stroke:"#000000",strokeWidth:1}]);
  graph=await inspectElements(bytes,1);const grouped=graph.elements.find(e=>e.group==="test-group")!;
  graph=await apply([{action:"duplicate",id:grouped.id,group:"copy-group",x:200,y:200}]);assert.equal(graph.elements.filter(e=>e.group==="test-group").length,2);assert.equal(graph.elements.filter(e=>e.group==="copy-group").length,1);
  const {getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
  for(const angle of [0,90,180,270]){
    const cropped=await PDFDocument.create();const p=cropped.addPage([420,500]);p.setMediaBox(10,20,420,500);p.setCropBox(-20,-30,500,600);p.setRotation(degrees(angle));p.drawText("Cropped media",{x:50,y:400,size:16});
    const data=await cropped.save(),g=await inspectElements(data,1);const edited=await editElements(data,{type:"edit_elements",revision:g.revision,page:1,changes:[{action:"update",id:g.elements[0].id,x:40,y:50}]});
    const pdf=await getDocument({data:edited.bytes.slice(),useSystemFonts:true}).promise;try{const viewport=(await pdf.getPage(1)).getViewport({scale:1});assert.equal(edited.info.pages[0].width,viewport.width);assert.equal(edited.info.pages[0].height,viewport.height);}finally{await pdf.destroy();}
  }
  const dense=await PDFDocument.create();dense.addPage([420,595]);const denseBytes=await dense.save(),denseGraph=await inspectElements(denseBytes,1);
  const denseResult=await editElements(denseBytes,{type:"edit_elements",revision:denseGraph.revision,page:1,changes:Array.from({length:200},(_,i)=>({action:"add",kind:"text",text:"Cell "+i,fontSize:5,x:10+i%10*39,y:20+Math.floor(i/10)*20,width:38,height:10}))});
  assert(denseResult.bytes.length<3*1024*1024,"Reuse embedded fonts within a 200-element composition");assert.equal((await inspectElements(denseResult.bytes,1)).elements.length,200);
  assert.deepEqual(original,originalCopy,"original stays unchanged");
  for(const angle of [0,90,180,270]){
    const fitted=await PDFDocument.create(),p=fitted.addPage([420,595]);p.setCropBox(20,30,350,500);p.setRotation(degrees(angle));
    const input=await fitted.save(),g=await inspectElements(input,1);
    const out=await editElements(input,{type:"edit_elements",revision:g.revision,page:1,changes:[{action:"add",kind:"text",text:"A much longer replacement title\nSecond line",fontSize:40,x:30,y:40,width:120,height:35}]});
    const texts=(await inspectElements(out.bytes,1)).elements.filter(e=>e.kind==="text");
    assert.equal(texts.length,2);assert(texts.every(e=>e.x>=29.9&&e.y>=39.9&&e.x+e.width<=150.1&&e.y+e.height<=75.1),`Text fits its declared box at rotation ${angle}`);
    assert(texts.every(e=>e.fontSize!>=3&&e.fontSize!<40));assert(Math.abs(texts[0].fontSize!-texts[1].fontSize!)<.01,"Multiline text preserves a common proportional font size");
  }
  writeFileSync(path.join(os.tmpdir(),"vibepdf-elements-fixture.pdf"),bytes);
  console.log("VibePDF native objects: text/fonts, paths, images, duplicate, group, delete, stale revision, crop/rotation, nested objects, original: PASS");
}
void main();

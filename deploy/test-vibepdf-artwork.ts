import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import path from "node:path";
import os from "node:os";
import {PDFDocument,StandardFonts,degrees} from "pdf-lib";
import {nativeModule,setNativeFontForTests,inspectElements,inspectDesignElements,composeDesign,editElements} from "../app_store/vibepdf/native-engine";
import {inspectPdf} from "../app_store/vibepdf/engine";
import {buildDesignManifest} from "../app_store/vibepdf/design-manifest";
import {designSpecSchema,designDiagnostics,contrast,type DesignSpec} from "../app_store/vibepdf/design-contracts";
import {artworkDrawings} from "../app_store/vibepdf/design-artwork";
import {compileContour} from "../app_store/vibepdf/design-contours";

async function main(){
  const curved=compileContour({d:'M100 500 C100 100 900 100 900 500 C900 900 100 900 100 500 Z',color:'#172030',fill:'#176057'});
  assert(curved.points.length>30&&curved.points.length<=100);assert(curved.points.every(p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1));
  assert.throws(()=>compileContour({d:'<svg onload="alert(1)">',color:'#172030'}),/INVALID_VECTOR_CONTOUR/);
  assert.throws(()=>compileContour({d:'M0 0 L1001 300',color:'#172030'}),/INVALID_VECTOR_CONTOUR/);
  assert.throws(()=>compileContour({d:'M0 0 M100 200 L300 400',color:'#172030'}),/INVALID_VECTOR_CONTOUR/);
  assert.throws(()=>compileContour({d:'M0 0 L100 200',color:'#172030',fill:'#176057'}),/INVALID_VECTOR_CONTOUR/);
  assert(compileContour({d:'m10 20 h100 v200 l-100 0 z',color:'#172030'}).points.length>=4,'Relative geometric commands are compiled without evaluation');
  assert.equal(compileContour({d:'M10 20 L100 200',color:'#172030',fill:'none'}).fill,undefined,'Unfilled contours do not create invalid PDF fill colors');
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  setNativeFontForTests("sans",new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSans-Regular.ttf")));
  const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
  for(const rotation of [0,90,180,270]){const p=source.addPage([600,840]);p.setCropBox(20,30,550,770);p.setRotation(degrees(rotation));p.drawText("Science festival",{x:50,y:740,size:20,font});p.drawText("Research, reading and conversation - 2026",{x:50,y:700,size:11,font});}
  const bytes=await source.save(),original=bytes.slice(),info=await inspectPdf(bytes),graphs=[];
  for(let number=1;number<=4;number++)graphs.push(await inspectDesignElements(bytes,number));
  const manifest={...buildDesignManifest(info,graphs,"document"),requirements:{asymmetric:false,largeIllustration:true}};
  const kinds=["window","paper","profile","pencil","cursor","magnifier","bulb","book","microphone","orbit"] as const;
  const spec:DesignSpec={revision:manifest.revision,message:"Programme illustré de recherche et culture",font:"sans",background:"#ffffff",foreground:"#172030",accent:"#176057",bodySize:11,headingSize:14,titleSize:24,pages:manifest.pages.map(p=>({number:p.number,frames:[{x:.05,y:.04,width:.9,height:.17,blockIds:manifest.blocks.filter(b=>b.page===p.number).map(b=>b.id),gap:4,decoration:"none"}],drawings:[],artwork:[{x:.06,y:.3,width:.88,height:.58,concept:"Research, reading and discussion represented as connected editable objects",sourceBlockIds:manifest.blocks.filter(b=>b.page===p.number).map(b=>b.id),nodes:kinds.map((kind,i)=>({id:`n${i}`,kind,x:(i%5)*.2+.01,y:Math.floor(i/5)*.53+.01,width:.17,height:.4})),links:kinds.slice(1).map((_,i)=>({from:`n${i}`,to:`n${i+1}`}))}]}))};
  assert(designSpecSchema.safeParse(spec).success);assert.deepEqual(designDiagnostics(manifest,spec),[]);
  for(const palette of [{background:"#ffffff",foreground:"#172030",accent:"#176057"},{background:"#0b0f13",foreground:"#e3edf2",accent:"#ff6b6b"}])for(const drawing of artworkDrawings(spec.pages[0],{...spec,...palette}))assert(contrast(drawing.color,palette.background)>=3,"Locally generated connectors and details remain readable on light and dark pages");
  for(const p of spec.pages){const shapes=artworkDrawings(p,spec);assert(shapes.length>60);for(const shape of shapes){assert(shape.x>=.06-1e-8&&shape.y>=.3-1e-8);assert(shape.x+shape.width<=.94+1e-8&&shape.y+shape.height<=.88+1e-8);assert(shape.points.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.x>=-1e-8&&v.x<=1+1e-8&&v.y>=-1e-8&&v.y<=1+1e-8));}}
  const output=await composeDesign(bytes,manifest,spec);assert.deepEqual(output.diagnostics,[]);assert(output.bytes);assert.deepEqual(bytes,original);
  const multiPage=structuredClone(spec);multiPage.pages.forEach(page=>{page.adaptiveTypography=true;});
  const peerOutput=await composeDesign(bytes,manifest,multiPage);assert(peerOutput.bytes);assert.deepEqual(peerOutput.diagnostics,[]);
  assert((await inspectElements(peerOutput.bytes,1)).elements.some(e=>e.text==='Research, reading and conversation - 2026'&&Math.abs((e.fontSize||0)-11)<.1),'Multi-page peer paragraphs retain their common type scale');
  for(let page=1;page<=4;page++){const g=await inspectElements(output.bytes,page);assert(g.elements.some(e=>e.text==="Science festival"&&e.editable));assert(g.elements.filter(e=>e.kind==="path").length>60);assert.equal(g.elements.filter(e=>e.kind==="image").length,0);}
  const first=await inspectElements(output.bytes,1),vector=first.elements.find(e=>e.kind==="path"&&e.editable)!;assert(vector);const edited=await editElements(output.bytes,{type:"edit_elements",revision:first.revision,page:1,changes:[{action:"update",id:vector.id,fill:"#e64b35"}]});assert((await inspectElements(edited.bytes,1)).elements.some(e=>e.kind==="path"&&e.fill==="#e64b35"));
  const wrongSource=structuredClone(spec);wrongSource.pages[0].artwork![0].sourceBlockIds=[manifest.blocks.find(b=>b.page===2)!.id];assert(designDiagnostics(manifest,wrongSource).some(d=>d.code==="COVERAGE"));
  const crossing=structuredClone(spec);crossing.pages[0].artwork![0].y=.1;assert(designDiagnostics(manifest,crossing).some(d=>d.code==="COLLISION"));
  const unknownLink=structuredClone(spec);unknownLink.pages[0].artwork![0].links[0].to="absent";assert(!designSpecSchema.safeParse(unknownLink).success);
  const outside=structuredClone(spec);outside.pages[0].artwork![0].nodes[0].width=1;assert(!designSpecSchema.safeParse(outside).success);
  const generic=structuredClone(spec);generic.pages.forEach(p=>{p.artwork=[];p.drawings=["rectangle","ellipse","spark"].map((kind,i)=>({kind:kind as "rectangle"|"ellipse"|"spark",x:.1+i*.25,y:.4,width:.2,height:.3,color:"#176057",points:[]}));});assert(designDiagnostics(manifest,generic).some(d=>d.reason==="GENERIC_ARTWORK"));
  const bespoke=structuredClone(spec);bespoke.pages.forEach(p=>{p.artwork![0].nodes=[];p.artwork![0].links=[];});
  assert(designDiagnostics(manifest,bespoke).some(d=>d.reason==='GENERIC_ARTWORK'),'An empty custom-art reservation alone cannot pass an illustration requirement');
  bespoke.pages.forEach(p=>{p.drawings=Array.from({length:4},(_,i)=>({kind:'path' as const,x:.15+i*.025,y:.35+i*.025,width:.55,height:.35,color:'#176057',points:Array.from({length:13},(_,j)=>({x:.5+Math.cos(j*Math.PI/6)*.5,y:.5+Math.sin(j*Math.PI/6)*.5}))}));});
  assert.deepEqual(designDiagnostics(manifest,bespoke),[],'Custom contours are supported without any stock motif');
  const tiny=structuredClone(bespoke);tiny.pages.forEach(p=>p.drawings.forEach(d=>{d.height=.01;}));
  assert(designDiagnostics(manifest,tiny).some(d=>d.reason==='SMALL_ARTWORK'),'A large empty reservation cannot disguise a tiny thin drawing');
  const bespokePdf=await composeDesign(bytes,manifest,bespoke);assert(bespokePdf.bytes);assert.deepEqual(bespokePdf.diagnostics,[]);
  assert((await inspectElements(bespokePdf.bytes,1)).elements.filter(e=>e.kind==='path'&&e.editable).length>=4,'Bespoke contours remain native editable objects');
  const directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-artwork-"));writeFileSync(path.join(directory,"original.pdf"),bytes);writeFileSync(path.join(directory,"semantic.pdf"),output.bytes);writeFileSync(path.join(directory,"reedited.pdf"),edited.bytes);writeFileSync(path.join(directory,"report.json"),JSON.stringify({status:"PASS",checks:["all ten vector objects rendered natively","four rotations and cropped pages","exact source text retained","zero raster images","paths reeditable after export","source unchanged","cross-page references refused","scene/text overlap refused","unknown links and out-of-bounds nodes refused","three generic shapes refused"]},null,2));console.log(JSON.stringify({status:"PASS",directory}));
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

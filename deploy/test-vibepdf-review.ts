import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {PDFDocument,StandardFonts,degrees,rgb,PDFName,PDFString} from 'pdf-lib';
import * as currentNative from '../app_store/vibepdf/native-engine';
import {inspectPdf} from '../app_store/vibepdf/engine';
import {buildDesignManifest} from '../app_store/vibepdf/design-manifest';
import type {DesignManifest,DesignSpec} from '../app_store/vibepdf/design-contracts';
import {wrapDesignText} from '../app_store/vibepdf/design-layout';
const {nativeModule,setNativeFontForTests,inspectDesignElements,inspectElements,composeDesign}:typeof currentNative=process.env.VIBEPDF_REVIEW_ENGINE?createRequire(import.meta.url)(process.env.VIBEPDF_REVIEW_ENGINE):currentNative;

async function main(){
 const baseline=process.argv.includes('--baseline'),directory=mkdtempSync(path.join(os.tmpdir(),baseline?'vibepdf-review-before-':'vibepdf-review-after-'));
 await nativeModule(new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
 setNativeFontForTests('sans',new Uint8Array(readFileSync('scripts/vibepdf-resources/NotoSans-Regular.ttf')));
 const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
 for(const angle of [0,90,180,270]){const page=source.addPage([595,842]);page.setCropBox(20,30,550,770);page.setRotation(degrees(angle));page.drawText('REGION CONTENT',{x:70,y:650,size:16,font});page.drawText('OUTSIDE CONTENT',{x:330,y:140,size:11,font});}
 const original=new Uint8Array(await source.save());let working:Uint8Array=original;
 const checks:{name:string;pass:boolean}[]=[];
 function spec(manifest:DesignManifest):DesignSpec{return {revision:manifest.revision,message:'Dark selected region',font:'sans',background:'#142e42',foreground:'#ffffff',accent:'#ffffff',bodySize:12,headingSize:16,titleSize:22,styles:manifest.blocks.filter(b=>b.kind==='text').map(b=>({blockId:b.id,role:'body',fontSize:12,color:'#ffffff'})),pages:manifest.pages.map(p=>({number:p.number,frames:[{x:.04,y:.04,width:.92,height:.92,blockIds:manifest.blocks.map(b=>b.id),gap:2,decoration:'none'}],drawings:[]}))};}
 const regions=[];
 for(let page=1;page<=4;page++){
  const info=await inspectPdf(working),graph=await inspectDesignElements(working,page),target=graph.elements.find(e=>e.text==='REGION CONTENT')!,outside=graph.elements.find(e=>e.text==='OUTSIDE CONTENT')!;
  const width=Math.max(150,target.width+30),height=Math.max(60,target.height+30),dimensions=info.pages[page-1];
  const region={page,x:Math.max(0,Math.min(target.x-15,dimensions.width-width)),y:Math.max(0,Math.min(target.y-15,dimensions.height-height)),width,height};regions.push(region);
  const manifest=buildDesignManifest(info,[graph],'region',region),result=await composeDesign(working,manifest,spec(manifest));assert.deepEqual(result.diagnostics,[]);assert(result.bytes);
  const after=await inspectElements(result.bytes,page),backdrop=after.elements.find(e=>e.kind==='path'&&e.fill==='#142e42'&&Math.abs(e.x-region.x)<.1&&Math.abs(e.y-region.y)<.1&&Math.abs(e.width-region.width)<.1&&Math.abs(e.height-region.height)<.1);
  if(!baseline)assert(after.elements.some(e=>e.text?.includes('REGION'))&&after.elements.some(e=>e.text?.includes('CONTENT')),'Shrink type before breaking ordinary words in narrow regions');
  checks.push({name:`Visible region background on cropped page rotated ${(page-1)*90} degrees`,pass:Boolean(backdrop)});
  const kept=after.elements.find(e=>e.text==='OUTSIDE CONTENT')!;assert(kept);assert(Math.abs(kept.x-outside.x)<.01&&Math.abs(kept.y-outside.y)<.01);
  working=result.bytes;
 }
 async function constrained(crossing:boolean,link:boolean,angle=0,cropped=false){
  const pdf=await PDFDocument.create(),page=pdf.addPage([400,300]),font=await pdf.embedFont(StandardFonts.Helvetica);
  if(cropped)page.setCropBox(20,20,360,260);page.setRotation(degrees(angle));
  if(!cropped)page.drawRectangle({x:0,y:0,width:400,height:300,color:rgb(1,1,1)});
  page.drawText('REGION CONTENT',{x:60,y:220,size:12,font});
  if(crossing)page.drawText('CROSSING CONTENT MUST STAY',{x:10,y:180,size:10,font});
  if(link){const annotation=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[60,215,180,240],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of('https://example.invalid')}}));page.node.set(PDFName.of('Annots'),pdf.context.obj([annotation]));}
  const bytes=new Uint8Array(await pdf.save()),info=await inspectPdf(bytes),graph=await inspectDesignElements(bytes,1),target=graph.elements.find(e=>e.text==='REGION CONTENT')!;
  const width=Math.max(150,target.width+30),height=Math.max(60,target.height+30),dimensions=info.pages[0];
  const region=cropped?{page:1,x:Math.max(0,Math.min(target.x-15,dimensions.width-width)),y:Math.max(0,Math.min(target.y-15,dimensions.height-height)),width,height}:{page:1,x:40,y:40,width:230,height:100},manifest=buildDesignManifest(info,[graph],'region',region);
  let error='';try{const result=await composeDesign(bytes,manifest,spec(manifest));assert.deepEqual(result.diagnostics,[]);if(!crossing&&!link){assert(result.bytes);writeFileSync(path.join(directory,'underlay-after.pdf'),result.bytes);}}catch(cause){error=cause instanceof Error?cause.message:String(cause);}
  return error;
 }
 checks.push({name:'Cross-boundary unselected content cannot be covered',pass:await constrained(true,false)==='DESIGN_REGION_OVERLAP'});
 checks.push({name:'A link targeting moved region content cannot silently stay active',pass:await constrained(false,true)==='DESIGN_ANNOTATIONS_UNSUPPORTED'});
 for(const angle of [0,90,180,270])checks.push({name:`Overlapping link on cropped page rotated ${angle} degrees is refused`,pass:await constrained(false,true,angle,true)==='DESIGN_ANNOTATIONS_UNSUPPORTED'});
 assert.equal(await constrained(false,false),'','A source underlay may be replaced inside the region');
 if(!baseline){const info=await inspectPdf(original),graph=await inspectDesignElements(original,2),target=graph.elements.find(e=>e.text==='REGION CONTENT')!,region={page:2,x:target.x-15,y:target.y-15,width:50,height:target.height+30},manifest=buildDesignManifest(info,[graph],'region',region),result=await composeDesign(original,manifest,spec(manifest));assert.deepEqual(result.diagnostics,[]);assert(result.bytes);const text=(await inspectElements(result.bytes,2)).elements.filter(e=>e.kind==='text'&&e.text!=='OUTSIDE CONTENT');checks.push({name:'Narrow region shrinks type before breaking an ordinary word',pass:text.some(e=>e.text==='CONTENT'&&e.fontSize!<12&&e.fontSize!>=8.99)});}
 const letters=Object.fromEntries([...'REGIONhttps://example.test/long-path'].map(letter=>[letter,.6]));assert.throws(()=>wrapDesignText('REGION',15,12,letters,false),/DESIGN_UNFIT/);assert.equal(wrapDesignText('https://example.test/long-path',40,9,letters,false).join(''),'https://example.test/long-path','A long URL remains fully preserved');
 assert.deepEqual(new Uint8Array(await source.save()),original,'Source remains unchanged');
 writeFileSync(path.join(directory,'region-original.pdf'),original);writeFileSync(path.join(directory,'region-after.pdf'),working);
 writeFileSync(path.join(directory,'report.json'),JSON.stringify({mode:baseline?'before fix':'after fix',engineSnapshot:process.env.VIBEPDF_REVIEW_ENGINE,checks,regions,originalUnchanged:true},null,2));
 console.log(JSON.stringify({directory,checks}));
 if(!baseline)assert(checks.every(check=>check.pass),'Every reproduced review finding must be fixed');
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

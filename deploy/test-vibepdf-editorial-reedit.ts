import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
import {nativeModule,inspectElements,editElements,setNativeFontForTests} from "../app_store/vibepdf/native-engine";

async function main(){
 const directory=process.argv[2],plans=JSON.parse(readFileSync(process.argv[3],"utf8"));assert(directory);
 await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
 for(const font of ["sans","serif"])setNativeFontForTests(font,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${font==="sans"?"Sans":"Serif"}-Regular.ttf`)));
 const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
 for(const [name,expected,replacement] of [["cv","Alex Martin","Alex Martin II"],["report","1.1 - Recherche","1.1 - Recherche OK"],["event","LE PROGRAMME","PROGRAMME 2"]]){
  const file=path.join(directory,`${name}-editable.pdf`),bytes=new Uint8Array(readFileSync(file)),originalHash=hash(bytes);
  const graph=await inspectElements(bytes,1),title=graph.elements.find(e=>e.text===expected);assert(title?.editable);
  const request=JSON.parse(readFileSync(path.join(directory,`${name}-request-0.json`),"utf8")),area=request.manifest.pages.find((p:{number:number})=>p.number===1);
  const art=plans.results.find((r:{name:string})=>r.name===name).plans.at(-1).pages.find((p:{number:number})=>p.number===1).artwork[0];assert(art);
  const target=graph.elements.find(e=>e.kind==="path"&&e.editable&&e.fill&&e.group==="vibepdf-design:decoration"&&e.x>=area.x+art.x*area.width-.1&&e.y>=area.y+art.y*area.height-.1&&e.x+e.width<=area.x+(art.x+art.width)*area.width+.1&&e.y+e.height<=area.y+(art.y+art.height)*area.height+.1&&e.width<art.width*area.width*.9&&e.height<art.height*area.height*.9&&e.width>3&&e.height>3);assert(target,"An actual filled artwork contour must be editable, not just the page background");
  const fill=["#d24e79","#23a455","#9e42b7"].find(color=>!graph.elements.some(e=>e.fill===color))!;
  const changed=await editElements(bytes,{type:"edit_elements",revision:graph.revision,page:1,changes:[{action:"update",id:title.id,text:replacement},{action:"update",id:target.id,fill}]});
  const after=await inspectElements(changed.bytes,1);
  assert(after.elements.some(e=>e.kind==="path"&&e.editable&&e.fill===fill));
  const beforeText=graph.elements.filter(e=>e.kind==="text").map(e=>e.text===expected?replacement:e.text).sort();
  assert.deepEqual(after.elements.filter(e=>e.kind==="text").map(e=>e.text).sort(),beforeText,"No other text changes during native re-edit");
  assert.equal(hash(new Uint8Array(readFileSync(file))),originalHash,"The original export remains intact");
  const output=path.join(directory,`${name}-editable-reedited.pdf`);writeFileSync(output,changed.bytes);
  writeFileSync(path.join(directory,`${name}-editable-reedit.json`),JSON.stringify({status:"PASS",source:file,output,operation:"Native text and actual artwork contour replacement after reopening exported PDF",sourceUnchanged:true,sourceSha256:originalHash,text:{before:expected,after:replacement},artwork:{id:target.id,fill},otherTextUnchanged:true},null,2));
  console.log(JSON.stringify({case:name,status:"PASS",output}));
 }
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

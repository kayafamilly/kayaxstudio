import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { nativeModule, setNativeFontForTests, inspectElements, inspectDesignElements, composeDesign } from "../app_store/vibepdf/native-engine";
import { inspectPdf } from "../app_store/vibepdf/engine";
import { buildDesignManifest } from "../app_store/vibepdf/design-manifest";
import { proposeDesign } from "../app_store/vibepdf/design-server";
import type { DesignSpec, DesignDiagnostic } from "../app_store/vibepdf/design-contracts";

async function main() {
  const files=process.argv.slice(2);assert(files.length);
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  for(const family of ["sans","serif"]) setNativeFontForTests(family,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${family==="sans"?"Sans":"Serif"}-Regular.ttf`)));
  const directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-design-live-"));
  const reports=[];
  for(const [index,file] of files.entries()) {
    const bytes=new Uint8Array(readFileSync(file)),info=await inspectPdf(bytes),graphs=[];
    for(let p=1;p<=info.pageCount;p++) graphs.push(await inspectDesignElements(bytes,p));
    const manifest=buildDesignManifest(info,graphs,"document");
    console.log(JSON.stringify({index,pages:info.pageCount,blocks:manifest.blocks.length,characters:manifest.blocks.reduce((s,b)=>s+b.text.length,0),graphics:manifest.blocks.filter(b=>b.kind==="graphic").length,roles:manifest.blocks.reduce((acc,b)=>({...acc,[b.role]:(acc[b.role]||0)+1}),{} as Record<string,number>)}));
    let previous:DesignSpec|undefined,diagnostics:DesignDiagnostic[]|undefined;
    let success=false;
    for(let attempt=0;attempt<3;attempt++) {
      const proposal=await proposeDesign([process.env.GEMINI_API_KEY!,process.env.GEMINI_API_KEY_Fallback!],manifest,"Transforme ce document entier en une composition illustrée, claire et cohérente, avec une hiérarchie visuelle soignée et des dessins vectoriels. Conserve absolument toutes les informations et les images. Même nombre de pages, mêmes dimensions.","fr",Date.now()+360000,previous,diagnostics);
      let rejected:Uint8Array|undefined;
      const result=await composeDesign(bytes,manifest,proposal.spec,data=>{rejected=data;});
      if(rejected) {
        for(const d of result.diagnostics.filter(d=>d.code==="COVERAGE")) for(const id of d.blockIds||[]) {
          const g=await inspectElements(rejected,d.page!);
          const expected=manifest.blocks.find(b=>b.id===id)!.text.replace(/\s+/gu,"");
          const actual=g.elements.filter(e=>e.group===`vibepdf-design:${id}`).sort((a,b)=>a.y-b.y||a.x-b.x).map(e=>e.text||"").join("").replace(/\s+/gu,"");
          const at=[...expected].findIndex((c,i)=>c!==[...actual][i]);
          console.log(JSON.stringify({id,lengths:[expected.length,actual.length],mismatch:at,codes:[[...expected][at]?.codePointAt(0),[...actual][at]?.codePointAt(0)]}));
        }
      }
      writeFileSync(path.join(directory,`${index}-${attempt}-spec.json`),JSON.stringify(proposal.spec,null,2));
      diagnostics=result.diagnostics;previous=proposal.spec;
      console.log(JSON.stringify({index,attempt,model:proposal.model,diagnostics}));
      if(result.bytes&&result.info&&!diagnostics.length) {
        writeFileSync(path.join(directory,`${index}-editable.pdf`),result.bytes);
        writeFileSync(path.join(directory,`${index}-spec.json`),JSON.stringify(proposal.spec,null,2));
        reports.push({index,status:"PASS",model:proposal.model,attempts:attempt+1,pages:info.pageCount,blocks:manifest.blocks.length});success=true;break;
      }
    }
    reports.length && writeFileSync(path.join(directory,"report.json"),JSON.stringify(reports,null,2));
    assert(success,`Design failed for case ${index}; artifacts: ${directory}`);
  }
  console.log(JSON.stringify({status:"PASS",directory,reports}));
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Design test failed");process.exitCode=1;});

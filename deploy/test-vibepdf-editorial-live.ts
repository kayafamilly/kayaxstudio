import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
import {loadEnvConfig} from "@next/env";
import {proposeDesign} from "../app_store/vibepdf/design-server";
import {nativeModule,setNativeFontForTests,composeDesign,inspectElements} from "../app_store/vibepdf/native-engine";
import type {DesignSpec,DesignDiagnostic} from "../app_store/vibepdf/design-contracts";

async function main(){
 loadEnvConfig(process.cwd());
 const keys=[process.env.GEMINI_API_KEY,process.env.GEMINI_API_KEY_Fallback].filter((key):key is string=>Boolean(key));assert(keys.length,"Configured Gemini credentials required");
 const source=process.env.VIBEPDF_CREATIVE_SOURCE||"D:/VibePDF/benchmarks/comparison-20261019-hsM3fj";
 const requests="D:/VibePDF/benchmarks/creative-replay-or6dhE";
 const directory=mkdtempSync("D:/VibePDF/benchmarks/editorial-live-");
 const protocol=JSON.parse(readFileSync(path.join(source,"protocol.json"),"utf8"));
 const results:Record<string,unknown>[]=[];console.log("Artifacts",directory);
 await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
 for(const font of ["sans","serif"] as const)setNativeFontForTests(font,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${font==="sans"?"Sans":"Serif"}-Regular.ttf`)));
 const normalized=(s:string)=>s.normalize("NFC").replace(/\s+/gu,"").toLowerCase();
 for(const item of protocol.cases){
  if(process.env.VIBEPDF_CREATIVE_CASES&&!process.env.VIBEPDF_CREATIVE_CASES.split(",").includes(item.name))continue;
  const request=JSON.parse(readFileSync(path.join(requests,item.name+"-request-0.json"),"utf8"));
  const bytes=new Uint8Array(readFileSync(item.file)),hash=createHash("sha256").update(bytes).digest("hex");
  const result:Record<string,unknown>={name:item.name,status:"FAIL",providerMode:"real Gemini with separate editorial critique",input:item.file,inputSha256:hash,prompt:item.prompt,plans:[],attempts:[]};
  const plans:DesignSpec[]=[],attempts:unknown[]=[],deadline=Date.now()+360000;
  let previous:DesignSpec|undefined,diagnostics:DesignDiagnostic[]|undefined;
  try{
   for(let n=0;n<3;n++){
    const proposal=await proposeDesign(keys,request.manifest,item.prompt,"fr",deadline,previous,diagnostics);
    plans.push(proposal.spec);const composed=await composeDesign(bytes,request.manifest,proposal.spec);
    attempts.push({model:proposal.model,editorialHistory:proposal.editorialHistory,diagnostics:composed.diagnostics});
    console.log(JSON.stringify({case:item.name,attempt:n,editorialHistory:proposal.editorialHistory,diagnostics:composed.diagnostics}));
    if(composed.bytes&&!composed.diagnostics.length){
     const output=path.join(directory,item.name+"-editable.pdf");writeFileSync(output,composed.bytes);
     const elements=[];for(const page of request.manifest.pages)elements.push(...(await inspectElements(composed.bytes,page.number)).elements);
     const text=elements.map(e=>e.text||"").join(" "),missing=item.facts.filter((fact:string)=>!normalized(text).includes(normalized(fact)));
     assert.deepEqual(missing,[]);assert.equal(elements.filter(e=>e.kind==="image").length,0);
     Object.assign(result,{status:"PASS_STRUCTURAL_AND_PLAN_REVIEW",output,preservedFacts:item.facts.length,expectedFacts:item.facts.length,paths:elements.filter(e=>e.kind==="path").length,editableText:elements.filter(e=>e.kind==="text"&&e.editable).length,images:0});break;
    }
    previous=composed.spec||proposal.spec;diagnostics=composed.diagnostics;
   }
  }catch(error){result.error=error instanceof Error?error.message:String(error);const details=error as {editorialHistory?:unknown;candidate?:DesignSpec;diagnostics?:unknown};if(details.editorialHistory)result.editorialHistory=details.editorialHistory;if(details.diagnostics)result.diagnostics=details.diagnostics;if(details.candidate){result.rejectedCandidate=details.candidate;writeFileSync(path.join(directory,item.name+"-rejected-candidate.json"),JSON.stringify(details.candidate,null,2));}}
  Object.assign(result,{plans,attempts});results.push(result);writeFileSync(path.join(directory,"report.json"),JSON.stringify({directory,results,visualReview:"Required separately. Editorial scores are AI plan critiques, not render verification or market superiority."},null,2));
  console.log(JSON.stringify({case:item.name,status:result.status,error:result.error}));
 }
 writeFileSync("D:/VibePDF/benchmarks/latest-editorial.json",JSON.stringify({directory},null,2));
 if(results.some(r=>r.status==="FAIL"))process.exitCode=1;
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

import {readFileSync,writeFileSync} from 'node:fs';
import {nativeModule,inspectDesignElements} from '../app_store/vibepdf/native-engine';
import {inspectPdf} from '../app_store/vibepdf/engine';
import {buildDesignManifest} from '../app_store/vibepdf/design-manifest';
import {proposeDesign} from '../app_store/vibepdf/design-server';
async function main(){
 const directory=process.env.VIBEPDF_CREATIVE_DIRECTORY!;
 const protocol=JSON.parse(readFileSync(directory+'/protocol.json','utf8')),item=protocol.cases[0];
 const keys=[process.env.GEMINI_API_KEY,process.env.GEMINI_API_KEY_Fallback].filter((key):key is string=>Boolean(key));
 const fetchOriginal=globalThis.fetch;
 globalThis.fetch=async(...args)=>{const response=await fetchOriginal(...args);if(!response.ok){const payload=await response.clone().text();let redacted=payload;for(const key of keys)redacted=redacted.replaceAll(key,'[REDACTED]');redacted=redacted.replace(/AIza[\w-]{20,}/g,'[REDACTED]');console.log(JSON.stringify({status:response.status,error:redacted.slice(0,1200)}));}return response;};
 try{await nativeModule(new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));const bytes=new Uint8Array(readFileSync(item.file)),info=await inspectPdf(bytes),graph=await inspectDesignElements(bytes,1),manifest=buildDesignManifest(info,[graph],'document');const result=await proposeDesign(keys,manifest,item.prompt,'fr',Date.now()+180000);writeFileSync(directory+'/provider-probe.json',JSON.stringify(result,null,2));console.log(JSON.stringify({status:'PASS',model:result.model,mode:result.spec.pages[0].flow?.mode}));}finally{globalThis.fetch=fetchOriginal;}
}
void main().catch(error=>{console.error(error.name);process.exitCode=1;});

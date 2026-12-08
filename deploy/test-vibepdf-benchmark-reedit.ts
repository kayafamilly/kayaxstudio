import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {nativeModule,inspectElements,editElements,setNativeFontForTests} from '../app_store/vibepdf/native-engine';
async function main(){
 const root=process.env.VIBEPDF_REEDIT_INPUT?undefined:JSON.parse(readFileSync('D:/VibePDF/benchmarks/latest-review.json','utf8')).directory;
 const successful=root?readdirSync(root).filter(name=>name.startsWith('vibepdf-')).map(name=>JSON.parse(readFileSync(path.join(root,name,'report.json'),'utf8'))).filter(run=>run.results.length===3&&run.results.every((result:{status:string})=>result.status==='PASS_AUTOMATED')).at(-1):undefined;
 assert(successful||process.env.VIBEPDF_REEDIT_INPUT,'Complete live benchmark or explicit input required before re-edit verification');
 const file=process.env.VIBEPDF_REEDIT_INPUT||path.join(successful.directory,'redesign.pdf'),directory=path.dirname(file);
 const bytes=new Uint8Array(readFileSync(file));
 await nativeModule(new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
 setNativeFontForTests('sans',new Uint8Array(readFileSync('scripts/vibepdf-resources/NotoSans-Regular.ttf')));
 const expected=process.env.VIBEPDF_REEDIT_TEXT||'Alex Martin',replacement=process.env.VIBEPDF_REEDIT_REPLACEMENT||'Alex Martin II';
 const graph=await inspectElements(bytes,1),title=graph.elements.find(e=>e.text===expected);assert(title?.editable);
 const changed=await editElements(bytes,{type:'edit_elements',revision:graph.revision,page:1,changes:[{action:'update',id:title.id,text:replacement}]});
 const prefix=path.basename(file,'.pdf'),output=path.join(directory,`${prefix}-reedited.pdf`);writeFileSync(output,changed.bytes);
 const after=await inspectElements(changed.bytes,1);assert(after.elements.some(e=>e.editable&&e.text===replacement));
 assert.deepEqual(new Uint8Array(readFileSync(file)),bytes,'Source export unchanged by re-editing');
 writeFileSync(path.join(directory,`${prefix}-reedit.json`),JSON.stringify({status:'PASS',source:file,output,operation:'Native text replacement after reopening exported redesign',sourceUnchanged:true},null,2));
 console.log(JSON.stringify({status:'PASS',output}));
}
void main();

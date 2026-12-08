import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {nativeModule,setNativeFontForTests,inspectDesignElements,composeDesign} from "../app_store/vibepdf/native-engine";
import {inspectPdf} from "../app_store/vibepdf/engine";
import {buildDesignManifest} from "../app_store/vibepdf/design-manifest";
import {designSpecSchema} from "../app_store/vibepdf/design-contracts";

async function main() {
  const [file,proposal]=process.argv.slice(2);assert(file&&proposal);
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  for(const family of ["sans","serif"])setNativeFontForTests(family,new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${family==="sans"?"Sans":"Serif"}-Regular.ttf`)));
  const bytes=new Uint8Array(readFileSync(file)),info=await inspectPdf(bytes),graphs=[];
  for(let page=1;page<=info.pageCount;page++)graphs.push(await inspectDesignElements(bytes,page));
  assert(graphs.every(g=>g.elements.every(e=>!/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(e.text||""))),"Independent parser must resolve malformed glyph mappings");
  const manifest=buildDesignManifest(info,graphs,"document");
  const result=await composeDesign(bytes,manifest,designSpecSchema.parse(JSON.parse(readFileSync(proposal,"utf8"))));
  assert.deepEqual(result.diagnostics,[]);assert(result.bytes);
  const directory=mkdtempSync(path.join(os.tmpdir(),"vibepdf-design-replay-"));
  writeFileSync(path.join(directory,"editable.pdf"),result.bytes);
  console.log(JSON.stringify({status:"PASS",checks:["independent source text mapping","native resource reuse","complete content ledger","editable export"],directory}));
}
void main();

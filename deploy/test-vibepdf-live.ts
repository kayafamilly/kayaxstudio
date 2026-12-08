import assert from "node:assert/strict";
import { proposeChanges } from "../app_store/vibepdf/agent-server";
async function main() {
  if (!process.env.GEMINI_API_KEY) throw new Error("Studio key is not configured");
  if (!process.argv.includes("--composition-only")) {
  const result = await proposeChanges(process.env.GEMINI_API_KEY, "Supprime la page 2 puis ajoute CONFIDENTIEL sur chaque page restante.", "fr", {
    id: "a".repeat(64), pageCount: 3, fields: [], signed: false,
    pages: [1, 2, 3].map(number => ({ number, width: 595, height: 842, rotation: 0 })),
  }, Date.now() + 600000, [], undefined, process.env.GEMINI_API_KEY_Fallback);
  assert.deepEqual(result.operations.map(op => op.type), ["delete_pages", "watermark"], result.message);
  assert.equal(result.operations[0].type === "delete_pages" && result.operations[0].pages[0], 2);
  assert.equal(result.operations[1].type === "watermark" && result.operations[1].text, "CONFIDENTIEL");
  console.log(`PASS: live Gemini structural transaction (${result.model})`);
  }
  const composition = await proposeChanges(process.env.GEMINI_API_KEY, "Transforme ce CV synthétique en composition illustrée éditable : déplace le titre à x=40 y=40, colore-le en violet et ajoute un cercle vectoriel à x=300 y=40 largeur=80 hauteur=80. Conserve son texte.", "fr", {
    id:"a".repeat(64),revision:"b".repeat(64),currentPage:1,pageCount:1,fields:[],signed:false,
    pages:[{number:1,width:420,height:595,rotation:0}],selection:{page:1,x:0,y:0,width:420,height:595},
    elements:[{id:"p1:0",kind:"text",x:40,y:90,width:180,height:20,text:"Alex Martin — designer",fontSize:18,fill:"#171820",order:0,editable:true}],assets:[],
  }, Date.now()+600000, [], undefined, process.env.GEMINI_API_KEY_Fallback);
  assert.equal(composition.operations.length,1);const edit=composition.operations[0];assert.equal(edit.type,"edit_elements");
  if(edit.type==="edit_elements"){assert.equal(edit.revision,"b".repeat(64));assert(edit.changes.some(c=>c.action==="update"&&c.id==="p1:0"));assert(edit.changes.some(c=>c.action==="add"&&c.kind==="ellipse"));assert(!edit.changes.some(c=>c.kind==="image"));}
  console.log(`PASS: live selected-element vector composition (${composition.model})`);

}
main().catch(error => { console.error(error instanceof Error ? error.message : "Live verification failed"); process.exitCode = 1; });

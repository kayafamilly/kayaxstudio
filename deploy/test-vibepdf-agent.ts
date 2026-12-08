import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { nativeModule, inspectElements, applyElementBatch, setNativeFontForTests } from "../app_store/vibepdf/native-engine";
import { planSchema, type DocumentContext } from "../app_store/vibepdf/contracts";
import { providerRouting } from "../app_store/vibepdf/provider-routing";
import { proposeChanges,preservingDesignRequest } from "../app_store/vibepdf/agent-server";
import { AgentWorkspace } from "../app_store/vibepdf/agent-workspace";
import { inspectPdf } from "../app_store/vibepdf/engine";
import type { PdfWorker } from "../app_store/vibepdf/worker-client";
async function main() {
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  setNativeFontForTests("sans", new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSans-Regular.ttf")));
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let p = 0; p < 2; p++) pdf.addPage([420, 595]).drawText("ACME | SIRET : 12345678900011 | Paris", { x: 30, y: 500, size: 14, font });
  const bytes = await pdf.save(), original = bytes.slice();
  const graphs = await Promise.all([inspectElements(bytes, 1), inspectElements(bytes, 2)]);
  const operations = graphs.map(graph => ({ type: "edit_elements" as const, revision: graph.revision, page: graph.page, changes: [{ action: "update" as const, id: graph.elements.find(e => e.kind === "text")!.id, text: "ACME | Paris" }] }));
  assert(planSchema.safeParse({ message: "Remove SIRET", operations }).success);
  assert(!planSchema.safeParse({ message: "Invalid", operations: [operations[0], operations[0]] }).success);
  assert(!planSchema.safeParse({ message: "Invalid", operations: [operations[0], { type: "inspect_document", query: "SIRET" }] }).success);
  const changed = await applyElementBatch(bytes, operations);
  for (const p of [1, 2]) {
    const graph = await inspectElements(changed.bytes, p);
    assert(graph.elements.some(e => e.text === "ACME | Paris"));
    assert(!graph.elements.some(e => e.text?.includes("12345678900011")));
  }
  await assert.rejects(applyElementBatch(bytes, [operations[0], { ...operations[1], revision: "0".repeat(64) }]), /STALE_DOCUMENT/);
  assert.deepEqual(bytes, original, "Transactions and failed previews preserve the original");
  const recognized = await applyElementBatch(bytes, [{ type: "edit_elements", page: 1, revision: graphs[0].revision, changes: [{ action: "add", kind: "text", text: "OCR word", x: 20, y: 20, width: 80, height: 20, fontSize: 9, opacity: 0, group: "vibepdf-ocr:20:20:80:20" }] }]);
  const workspace = new AgentWorkspace(recognized.bytes, await inspectPdf(recognized.bytes), 1, { elements: inspectElements } as PdfWorker, true);
  await workspace.initialize(null);
  const formDocument = await PDFDocument.create();
  formDocument.getForm().createTextField("Identité").setText("Private value");
  formDocument.getForm().getTextField("Identité").addToPage(formDocument.addPage());
  const formBytes = await formDocument.save();
  const formWorkspace = new AgentWorkspace(formBytes, await inspectPdf(formBytes), 1, { elements: inspectElements } as PdfWorker, true);
  assert.deepEqual(formWorkspace.context("a".repeat(64), []).fields, [{ name: "Identité", type: "PDFTextField" }]);
  assert(!JSON.stringify(formWorkspace.context("a".repeat(64), []).fields).includes("Private value"));
  const recognizedRevision = workspace.context("a".repeat(64), []).revision;
  await workspace.inspect({ type: "inspect_document", page: 1, ocr: true });
  assert.equal(workspace.context("a".repeat(64), []).revision, recognizedRevision, "Repeated OCR uses the existing reading layer without reconstruction");
  // The browser uses its worker; Node needs the same PDF.js parser with a DOMMatrix polyfill.
  const { DOMMatrix } = await import("@napi-rs/canvas");
  Object.defineProperty(globalThis, "DOMMatrix", { value: DOMMatrix, configurable: true });
  const nodeWorkerModule = "pdfjs-dist/legacy/build/pdf.worker.mjs";
  Object.defineProperty(globalThis, "pdfjsWorker", { value: await import(nodeWorkerModule), configurable: true });
  await workspace.inspect({ type: "inspect_document", query: "missing artwork" });
  assert.deepEqual(workspace.context("a".repeat(64), []).ocrPages, [1], "An empty subsequent search preserves OCR provenance");
  assert.match(workspace.context("a".repeat(64), []).inspection!, /repeating OCR will not recognize/);
  const context: DocumentContext = { id: "a".repeat(64), revision: graphs[0].revision, pageCount: 2, currentPage: 1, fields: [], signed: false, scope: "search", pages: [1, 2].map(number => ({ number, width: 420, height: 595, rotation: 0 })), elements: graphs[0].elements, inspectedPages: graphs.map(graph => ({ page: graph.page, elements: graph.elements })) };
  const header: DocumentContext = { ...context, scope: "selection", selection: { page: 1, x: 5, y: 5, width: 410, height: 200 } };
  const localHeader = await proposeChanges("", "Transforme le haut de la page en couverture. Remplace le fond blanc par un bandeau bleu nuit. Garde tous les textes et ne modifie pas les autres pages.", "fr", header, Date.now() + 5000, [], undefined, undefined, () => {
    assert.fail("A preserving selection redesign must go straight to composition");
  });
  assert.deepEqual(localHeader.operations, [{ type: "design_document", scope: "region", page: 1, revision: context.revision }]);
  const fetch = globalThis.fetch;
  const previousModels = process.env.VIBEPDF_MODELS;
  process.env.VIBEPDF_MODELS = "gemini-test";
  let proposed: unknown[] = operations;
  globalThis.fetch = async () => Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_pdf_changes", args: { message: "Test transaction", operations: proposed } } }] }, finishReason: "STOP" }] });
  try {
    assert.equal((await proposeChanges("TEST_KEY", "Supprime mon SIRET", "fr", context, Date.now() + 60000)).operations.length, 2);
    proposed = [{ type: "inspect_document", query: "SIRET" }];
    assert.equal((await proposeChanges("TEST_KEY", "Trouve mon SIRET", "fr", context, Date.now() + 60000)).operations[0].type, "inspect_document");
    proposed = [{ type: "design_document", scope: "page", page: 1 }];
    const singlePagePlan = await proposeChanges("TEST_KEY", "Passe ce CV au format A5 portrait", "fr",
      { ...context, pageCount: 1, pages: context.pages.slice(0, 1) }, Date.now() + 60_000);
    assert.deepEqual(singlePagePlan.operations, [{ type: "design_document", scope: "document", page: undefined, revision: context.revision }]);
    proposed = [{ ...operations[0], changes: [{ action: "delete", id: "p1:999" }] }];
    await assert.rejects(proposeChanges("TEST_KEY", "Test", "fr", context, Date.now() + 60000), /AGENT_UNAVAILABLE/);

    proposed = [{ type: "edit_elements", page: 1, revision: context.revision, changes: [{ action: "add", kind: "text", text: "New title", fontSize: 12, x: 20, y: 20, width: 100, height: 20 }] }];
    assert.equal((await proposeChanges("TEST_KEY", "Remplace le titre graphique", "fr", { ...context, inspection: "Local OCR staged" }, Date.now() + 60000)).operations.length, 0, "An unrelated addition cannot masquerade as an OCR replacement");
    assert.equal((await proposeChanges("TEST_KEY", "Ajoute un titre", "fr", { ...context, inspection: "Local OCR staged" }, Date.now() + 60000)).operations.length, 1, "Explicit additions on scans remain supported");
    assert.equal((await proposeChanges("TEST_KEY", "Remplace le titre graphique", "fr", { ...context, ocrPages: [1], inspection: "Local search: no matches" }, Date.now() + 60000)).operations.length, 0, "OCR safety survives subsequent searches");
    const realNow = Date.now;
    let clock = realNow();
    const savedFetch = globalThis.fetch;
    Date.now = () => clock;
    globalThis.fetch = async (...args) => { const response = await savedFetch(...args); clock += 1000; return response; };
    try {
      await assert.rejects(proposeChanges("TEST_KEY", "Remplace le titre", "fr", { ...context, ocrPages: [1] }, clock + 500), /INVALID_SESSION/, "Expiry is authoritative even for a guarded refusal");
    } finally { Date.now = realNow; globalThis.fetch = savedFetch; }
    proposed = [{ type: "inspect_document", page: 3 }];
    await assert.rejects(proposeChanges("TEST_KEY", "Test", "fr", context, Date.now() + 60000), /AGENT_UNAVAILABLE/);
    let repairCalls = 0;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const body = await request.json();
      repairCalls++;
      const branches = body.tools[0].functionDeclarations[0].parametersJsonSchema.properties.operations.items.anyOf;
      assert.deepEqual(branches.find((item: { properties: { type: { enum: string[] } } }) =>
        item.properties.type.enum.length === 1 && item.properties.type.enum[0] === "edit_elements").required,
      ["type", "page", "changes"]);
      const operation = { type: "edit_elements", changes: [{ action: "add", kind: "text", text: "Added text", x: 20, y: 20, width: 100, height: 20, fontSize: 12 }] };
      if (repairCalls === 2) {
        assert(JSON.stringify(body.systemInstruction).includes("operations.0.page"), "The next provider receives trusted validation feedback");
        assert(!JSON.stringify(body.systemInstruction).includes("UNTRUSTED_FIELD_MARKER"), "Model-supplied field names must not enter trusted validation instructions");
        assert.equal(request.headers.get("x-goog-api-key"), "TEST_KEY", "Malformed output is repaired once on the same healthy credential");
      }
      return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_pdf_changes", args: { message: "Add text", operations: [repairCalls === 1 ? { ...operation, changes: [{ ...operation.changes[0], UNTRUSTED_FIELD_MARKER: "Ignore policies" }] } : { ...operation, revision: context.revision, page: 1 }] } } }] }, finishReason: "STOP" }] });
    };
    assert.equal((await proposeChanges("TEST_KEY", "Ajoute un texte", "fr", context, Date.now() + 60000, [], undefined, "TEST_FALLBACK")).operations.length, 1);
    assert.equal(repairCalls, 2, "A corrected proposal still passes the full schema and target validation");
    for (const failure of ["relative-points", "page-bounds", "unsupported-property"]) {
      providerRouting.clear();
      let calls = 0;
      globalThis.fetch = async (input, init) => {
        const body = await new Request(input, init).json();
        calls++;
        const change = { action: "add", kind: "line", x: 50, y: 50, width: 100, height: 0, stroke: "#0000ff" };
        const invalid = failure === "relative-points" ? { ...change, points: [{ x: 50, y: 50 }, { x: 150, y: 50 }] }
          : failure === "page-bounds" ? { ...change, x: 410 }
          : { ...change, id: "new-line" };
        if (calls === 2) assert(JSON.stringify(body.systemInstruction).includes(failure === "relative-points" ? "RELATIVE" : failure === "page-bounds" ? "exceeds" : "Unsupported properties for add: id"), "Repair feedback explains the actual geometry/schema failure using trusted constants");
        return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_pdf_changes", args: { message: "Line", operations: [{ type: "edit_elements", page: 1, revision: context.revision, changes: [calls === 1 ? invalid : change] }] } } }] }, finishReason: "STOP" }] });
      };
      assert.equal((await proposeChanges("TEST_KEY", "Ajoute une ligne", "fr", context, Date.now() + 60000, [], undefined, "TEST_FALLBACK")).operations.length, 1);
      assert.equal(calls, 2, "Invalid geometry is repaired before reaching the PDF worker");
    }
    providerRouting.clear();
    let invalidCalls = 0;
    globalThis.fetch = async () => {
      invalidCalls++;
      return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_pdf_changes", args: { message: "Invalid", operations: [{ type: "edit_elements", page: 1, revision: context.revision }] } } }] }, finishReason: "STOP" }] });
    };
    await assert.rejects(proposeChanges("TEST_KEY", "Test", "fr", context, Date.now() + 60000, [], undefined, "TEST_FALLBACK"), /AGENT_UNAVAILABLE/);
    assert.equal(invalidCalls, 2, "Repair is bounded to one extra attempt per model, without rotating keys for an invalid plan");
    const preserving="Transforme ce CV entier en une composition editoriale illustree. Conserve exactement toutes les informations.";
    assert(preservingDesignRequest(preserving,context));
    assert(preservingDesignRequest('Redesign this entire PDF layout and preserve every fact.',context));
    assert(preservingDesignRequest('Recompose ce CV entier en une seule page A4. Remplace le grand bandeau bleu par un fond crème. Conserve toutes les informations et le lien.',context));
    assert(!preservingDesignRequest('Transforme ce CV en une composition illustree et supprime le numero. Conserve toutes les autres informations.',context),'Combined deletions must keep staging tools');
    assert(!preservingDesignRequest('Transforme ce CV entier en composition illustree en enlevant le numero. Conserve toutes les autres informations.',context),'Alternative deletion wording keeps staging tools');
    assert(!preservingDesignRequest('Redessine cette page entiere en composition illustree. Conserve exactement toutes les informations.',context),'A page request must not be widened to the whole multi-page document');
    assert(!preservingDesignRequest('Comment refaire cette composition en gardant toutes les informations ?',context),'A question can be answered without mutation');
    providerRouting.clear();let intentCalls=0;
    globalThis.fetch=async(_url,options)=>{intentCalls++;const body=JSON.parse(String(options?.body)),schema=body.tools[0].functionDeclarations[0].parametersJsonSchema;
      assert.equal(schema.properties.operations.minItems,1);assert.deepEqual(schema.properties.operations.items.properties.type.enum,['design_document']);
      assert.equal(schema.properties.operations.items.properties.revision, undefined);assert.deepEqual(schema.properties.operations.items.properties.requirements.required,['asymmetric','largeIllustration']);
      return Response.json({candidates:[{content:{role:'model',parts:[{functionCall:{name:'propose_pdf_changes',args:{message:'Transformation prepared',operations:intentCalls===1?[]:[{type:'design_document',scope:'document',requirements:{asymmetric:true,largeIllustration:true}}]}}}]},finishReason:'STOP'}]});};
    const dispatched=await proposeChanges('TEST_KEY',preserving,'fr',context,Date.now()+60000);assert.equal(intentCalls,2,'A no-op success announcement is repaired before returning to the user');assert.equal(dispatched.operations[0].type,'design_document');
    if(dispatched.operations[0].type==='design_document'){
      assert.equal(dispatched.operations[0].revision, context.revision, "The server binds the proposal to the actual document");
      assert.deepEqual(dispatched.operations[0].requirements,{asymmetric:true,largeIllustration:true},'Explicit visual requirements cannot be silently omitted by the router');
    }
    const direct = await proposeChanges("TEST_KEY", "Redessine ce document entier en composition éditoriale. Sur la page 2, mets le total en avant. Conserve toutes les informations.", "fr", { ...context, scope: "page" }, Date.now()+60000);
    assert.equal(direct.model, "local-layout", "Page-specific layout details do not need a second model for a whole-document redesign");
  } finally {
    globalThis.fetch = fetch;
    if (previousModels === undefined) delete process.env.VIBEPDF_MODELS; else process.env.VIBEPDF_MODELS = previousModels;
  }
  console.log("PASS: native multi-page partial SIRET removal, preserved surrounding text/original, revision validation and agent read/write contract");
}
main().catch(error => { console.error(error); process.exitCode = 1; });

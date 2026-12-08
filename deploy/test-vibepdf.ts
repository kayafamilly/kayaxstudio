import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { NextRequest } from "next/server";
import { applyOperations, inspectPdf, mergePdfs } from "../app_store/vibepdf/engine";
import { agentInputSchema, planSchema, operationLabel } from "../app_store/vibepdf/contracts";
import { fitSignature } from "../app_store/vibepdf/signature";

async function main() {
  const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-test-"));
  Object.assign(process.env, {
    KAYAX_ACCOUNT_DB_PATH: path.join(directory, "accounts.sqlite"),
    VIBETEST_DB_PATH: path.join(directory, "quota.sqlite"),
    PUBLIC_REVIEWS_DB_PATH: path.join(directory, "reviews.sqlite"),
    VIBETEST_SIGNING_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    KAYAX_KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64url"),
    GEMINI_API_KEY: "TEST_STUDIO_KEY_NEVER_IN_RESPONSE",
    KAYAX_ANALYTICS_ENABLED: "false",
    VIBEPDF_LOCAL_MODE: "false",
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  });
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage([400 + 10 * i, 600]).drawText(`Page ${i + 1}`);
  const original = await pdf.save();
  const originalCopy = original.slice();
  const changed = await applyOperations(original, [{ type: "delete_pages", pages: [2] }, { type: "watermark", text: "CONFIDENTIEL" }, { type: "number_pages" }]);
  assert.equal(changed.info.pageCount, 2);
  assert.deepEqual(original, originalCopy, "The original must stay unchanged");
  assert.equal((await PDFDocument.load(changed.bytes)).getPage(1).getWidth(), 420);
  assert.equal((await applyOperations(original, [{ type: "rotate_pages", pages: [1], degrees: 90 }])).info.pages[0].rotation, 90);
  assert.equal((await applyOperations(original, [{ type: "duplicate_page", page: 2 }])).info.pageCount, 4);
  assert.equal((await applyOperations(original, [{ type: "move_page", page: 1, position: 3 }])).info.pages[2].width, 400);
  const extracted = await applyOperations(original, [{ type: "extract_pages", pages: [3, 1] }]);
  assert.deepEqual(extracted.info.pages.map(page => page.width), [420, 400]);
  await assert.rejects(applyOperations(original, [{ type: "delete_pages", pages: [1, 2, 3] }]), /LAST_PAGE/);
  await assert.rejects(applyOperations(original, [{ type: "delete_pages", pages: [4] }]), /PAGE_OUT_OF_RANGE/);
  await assert.rejects(applyOperations(original, [{ type: "add_text", pages: [1], text: "Overflow", x: 399, y: 0, size: 12 }]), /TEXT_OUT_OF_BOUNDS/);
  assert.equal((await applyOperations(original, [{ type: "add_text", pages: [1], text: "Été français", x: 20, y: 20, size: 12 }])).info.pageCount, 3);
  // Independently check visible text positions through PDF.js, including crop origins and rotations.
  const { getDocument, Util, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const inkCanvas = createCanvas(200, 60);
  inkCanvas.getContext("2d").fillRect(10, 10, 180, 40);
  const signaturePng = new Uint8Array(inkCanvas.toBuffer("image/png"));
  for (const rotation of [0, 90, 180, 270]) {
    const cropped = await PDFDocument.create();
    const croppedPage = cropped.addPage([400, 600]);
    croppedPage.setCropBox(30, 40, 300, 500);
    croppedPage.setRotation(degrees(rotation));
    const result = await applyOperations(await cropped.save(), [{ type: "add_text", pages: [1], text: "Review line\nSecond line", x: 20, y: 20, size: 12 }]);
    const viewer = await getDocument({ data: result.bytes.slice(), useSystemFonts: true }).promise;
    try {
      const visible = await viewer.getPage(1);
      const content = await visible.getTextContent();
      const line = content.items.find(item => "str" in item && item.str === "Review line");
      assert(line && "transform" in line);
      const transformed = Util.transform(visible.getViewport({ scale: 1 }).transform, line.transform);
      assert(Math.abs(transformed[4] - 20) < 0.01, `Visible x must stay 20 at rotation ${rotation}`);
      assert(Math.abs(transformed[5] - 32) < 0.01, `Visible baseline must stay 32 at rotation ${rotation}`);
      assert(Math.abs(transformed[1]) < 0.01 && transformed[0] > 0, "Added text must read horizontally on screen");
      assert(content.items.some(item => "str" in item && item.str === "Second line"));
    } finally { await viewer.destroy(); }
    const signed = await applyOperations(await cropped.save(), [{ type: "place_signature", page: 1, x: 20, y: 40, width: 100 }], signaturePng);
    const signedViewer = await getDocument({ data: signed.bytes.slice(), useSystemFonts: true }).promise;
    try {
      const visible = await signedViewer.getPage(1);
      const viewport = visible.getViewport({ scale: 1 });
      const list = await visible.getOperatorList();
      let matrix = viewport.transform;
      const stack: number[][] = [];
      let images = 0;
      for (let i = 0; i < list.fnArray.length; i++) {
        const operator = list.fnArray[i];
        if (operator === OPS.save) stack.push(matrix.slice());
        else if (operator === OPS.restore) matrix = stack.pop()!;
        else if (operator === OPS.transform) matrix = Util.transform(matrix, list.argsArray[i]);
        else if (operator === OPS.paintImageXObject) {
          images++;
          assert(Math.abs(matrix[4] - 20) < 0.01 && Math.abs(matrix[5] - 70) < 0.01, `Signature must use visible-page coordinates at rotation ${rotation}`);
          assert(Math.abs(matrix[0] - 100) < 0.01 && Math.abs(matrix[3] + 30) < 0.01 && Math.abs(matrix[1]) < 0.01 && Math.abs(matrix[2]) < 0.01, "Signature proportions and orientation must survive PDF embedding");
        }
      }
      assert.equal(images, 1);
    } finally { await signedViewer.destroy(); }
  }
  const signatureOperation = { type: "place_signature" as const, page: 1, x: 20, y: 40, width: 100 };
  await assert.rejects(applyOperations(original, [signatureOperation]), /INVALID_SIGNATURE/);
  await assert.rejects(applyOperations(original, [signatureOperation], new Uint8Array(24)), /INVALID_SIGNATURE/);
  await assert.rejects(applyOperations(original, [{ type: "place_signature", page: 1 }], signaturePng), /SIGNATURE_PLACEMENT_REQUIRED/);
  await assert.rejects(applyOperations(original, [{ ...signatureOperation, x: 399 }], signaturePng), /SIGNATURE_OUT_OF_BOUNDS/);
  await assert.rejects(applyOperations(original, [signatureOperation, { type: "number_pages" }], signaturePng), /SIGNATURE_SEPARATE_TRANSACTION/);
  assert(!planSchema.safeParse({ message: "Sign and edit", operations: [signatureOperation, { type: "number_pages" }] }).success);
  assert(planSchema.safeParse({ message: "Choose placement", operations: [{ type: "place_signature", page: 1 }] }).success);
  const elementEdit = { type: "edit_elements", revision: "a".repeat(64), page: 2,
    changes: [{ action: "update", id: "source-1", text: "12 business days" }] };
  const duplicate = { type: "duplicate_page", page: 1 };
  assert(planSchema.safeParse({ message: "Edit and duplicate", operations: [elementEdit, duplicate] }).success);
  assert(!planSchema.safeParse({ message: "Edit with stale page coordinates", operations: [duplicate, elementEdit] }).success);
  for (const ratio of [0.01, 0.3, 100]) {
    const fitted = fitSignature({ width: 300, height: 500 }, ratio, { page: 1, x: 1000, y: 1000, width: 1000 });
    assert(fitted.x >= 0 && fitted.y >= 0 && fitted.x + fitted.width <= 300.000001 && fitted.y + fitted.width * ratio <= 500.000001);
  }
  assert.deepEqual(original, originalCopy, "Signatures must preserve the original, including after failed placement");
  console.log("PASS: transparent signature embedding, visible coordinates and proportions at all rotations, local asset validation and rollback");
  assert.equal(planSchema.safeParse({ message: "Blank", operations: [{ type: "watermark", text: "   " }] }).success, false);
  assert(operationLabel({ type: "fill_form", field: "nom", value: "Élodie" }).includes("Élodie"));
  assert(operationLabel({ type: "set_metadata", title: "Titre", author: "Auteur" }).includes("Auteur"));
  assert.equal((await mergePdfs(original, original)).info.pageCount, 6);
  const meta = await applyOperations(original, [{ type: "set_metadata", title: "Document", author: "Private" }, { type: "clear_metadata" }]);
  assert.equal((await PDFDocument.load(meta.bytes)).getAuthor(), "");
  const clearedMetadata = await PDFDocument.load(meta.bytes, { updateMetadata: false });
  assert.equal(clearedMetadata.getCreationDate(), undefined);
  assert.equal(clearedMetadata.getModificationDate(), undefined);
  const form = await PDFDocument.create();
  const formPage = form.addPage();
  form.getForm().createTextField("nom").addToPage(formPage, { x: 20, y: 100, width: 150, height: 30 });
  form.getForm().createCheckBox("accord").addToPage(formPage, { x: 20, y: 150, width: 20, height: 20 });
  const radio = form.getForm().createRadioGroup("créneau");
  radio.addOptionToPage("Matin", formPage, { x: 20, y: 190, width: 20, height: 20 });
  radio.addOptionToPage("Après-midi", formPage, { x: 80, y: 190, width: 20, height: 20 });
  const formBytes = await form.save();
  assert.deepEqual((await inspectPdf(formBytes)).fields.map(field => field.type), ["PDFTextField", "PDFCheckBox", "PDFRadioGroup"]);
  const filled = await applyOperations(formBytes, [{ type: "fill_form", field: "nom", value: "Élodie" }, { type: "fill_form", field: "accord", value: "true" },
    { type: "fill_form", field: "créneau", value: "Après-midi" }]);
  const filledPdf = await PDFDocument.load(filled.bytes);
  assert.equal(filledPdf.getForm().getTextField("nom").getText(), "Élodie");
  assert(filledPdf.getForm().getCheckBox("accord").isChecked());
  assert.equal(filledPdf.getForm().getRadioGroup("créneau").getSelected(), "Après-midi");
  await assert.rejects(applyOperations(formBytes, [{ type: "fill_form", field: "absent", value: "value" }]), /INVALID_FORM_FIELD/);
  await assert.rejects(applyOperations(formBytes, [{ type: "fill_form", field: "créneau", value: "Soir" }]), /INVALID_FORM_OPTION/);
  await assert.rejects(applyOperations(formBytes, [{ type: "fill_form", field: "accord", value: "maybe" }]), /INVALID_CHECKBOX/);
  assert.equal((await applyOperations(filled.bytes, [{ type: "flatten_forms" }])).info.fields.length, 0);
  await assert.rejects(mergePdfs(original, formBytes), /FORM_EXTRACTION_UNSUPPORTED/);
  await assert.rejects(applyOperations(formBytes, [{ type: "duplicate_page", page: 1 }]), /FORM_EXTRACTION_UNSUPPORTED/);
  assert.equal(planSchema.safeParse({ message: "Hide", operations: [{ type: "redact", pages: [1] }] }).success, false);
  console.log("PASS: real PDF transactions, rollback, page ordering, forms, metadata, validation");

  const { PdfWorker } = await import("../app_store/vibepdf/worker-client");
  const nativeWorker = globalThis.Worker;
  const instances: FakeWorker[] = [];
  class FakeWorker {
    onmessage?: (event: { data: { id: number; result: unknown } }) => void;
    onerror?: () => void;
    id = 0;
    terminated = false;
    constructor() { instances.push(this); }
    postMessage(message: { id: number }) { this.id = message.id; }
    terminate() { this.terminated = true; }
  }
  globalThis.Worker = FakeWorker as unknown as typeof Worker;
  try {
    const worker = new PdfWorker();
    const interrupted = worker.inspect(original);
    const rejection = assert.rejects(interrupted, /WORKER_FAILED/);
    instances[0].onerror!();
    await rejection;
    assert(instances[0].terminated);
    const recovered = worker.inspect(original);
    assert.equal(instances.length, 2, "A crashed worker must be recreated on retry");
    instances[1].onmessage!({ data: { id: instances[1].id, result: { pageCount: 3 } } });
    assert.equal((await recovered).pageCount, 3);
    worker.destroy();
    await assert.rejects(worker.inspect(original), /WORKER_CLOSED/);
  } finally { globalThis.Worker = nativeWorker; }
  console.log("PASS: worker failure rejects pending requests and retries with a fresh worker");

  const { auth } = await import("../lib/auth");
  let user: { id: string; emailVerified: boolean } | null = null;
  Object.defineProperty(auth.api, "getSession", { value: async () => user ? { user } : null });
  const { storeGeminiKey, removeGeminiKey } = await import("../lib/labs-account");
  const { accountDb } = await import("../lib/account-db");
  const sessionRoute = await import("../app/api/vibepdf/session/route");
  const agentRoute = await import("../app/api/vibepdf/agent/route");
  const { claimPdfSession, releasePdfSession } = await import("../app_store/vibepdf/sessions");
  let cookie = "";
  function req(body?: unknown, method = "POST", selectedCookie = cookie) {
    return new NextRequest("http://localhost:3000/api/vibepdf/session", { method, headers: { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json", cookie: selectedCookie }, body: body ? JSON.stringify(body) : undefined });
  }
  const access = await sessionRoute.GET(req(undefined, "GET"));
  assert.equal((await access.json()).trialAvailable, true);
  cookie = access.headers.get("set-cookie")!.split(";")[0];
  const documentId = "a".repeat(64);
  const competingStarts = await Promise.all([sessionRoute.POST(req({ documentId })), sessionRoute.POST(req({ documentId }))]);
  assert.deepEqual(competingStarts.map(response=>response.status),[200,200],"Opening sessions never consumes an AI job");
  const token=await competingStarts[0].json();assert.equal(token.trial,false);assert(token.expires>Date.now()+600000);
  assert.equal((await sessionRoute.DELETE(req({sessionId:"bad"},"DELETE"))).status,400);
  const another=await sessionRoute.GET(req(undefined,"GET",""));const otherCookie=another.headers.get("set-cookie")!.split(";")[0];
  const info=await inspectPdf(original);
  const agentBody={sessionId:token.sessionId,prompt:"Supprime la page 2",locale:"fr",document:{id:documentId,...info}};
  assert(agentInputSchema.safeParse({...agentBody,prompt:"2"}).success);
  assert.equal((await agentRoute.POST(req(agentBody,"POST",otherCookie))).status,409);
  assert.equal((await agentRoute.POST(req({...agentBody,document:{...agentBody.document,id:"b".repeat(64)}}))).status,409);
  const originalFetch=globalThis.fetch;let providerCalls=0;
  globalThis.fetch=async()=>{providerCalls++;return Response.json({candidates:[{content:{role:"model",parts:[{functionCall:{name:"propose_pdf_changes",args:{message:"Suppression proposée",operations:[{type:"delete_pages",pages:[2]}]}}}]},finishReason:"STOP"}]});};
  try {
    for(let i=0;i<3;i++) assert.equal((await agentRoute.POST(req({...agentBody,jobId:randomUUID()}))).status,200);
    const quota=await agentRoute.POST(req({...agentBody,jobId:randomUUID()}));assert.equal(quota.status,429);assert.equal((await quota.json()).error,"FREE_QUOTA");assert.equal(providerCalls,3);
    assert.equal((await (await sessionRoute.GET(req(undefined,"GET"))).json()).freeRemaining,0);
    assert.equal((await sessionRoute.POST(req({documentId:"b".repeat(64)}))).status,200,"Quota never blocks opening another local PDF");
    const visitorId=cookie.split("=")[1].split(".")[0];const claim=claimPdfSession(token.sessionId,visitorId,null,documentId);
    assert.throws(()=>claimPdfSession(token.sessionId,visitorId,null,documentId),/SESSION_BUSY/);releasePdfSession(token.sessionId,claim.lease);
    user={id:randomUUID(),emailVerified:true};assert.equal((await sessionRoute.POST(req({documentId}))).status,200,"BYOK is optional");
    storeGeminiKey(user.id,"TEST_PERSONAL_KEY_NEVER_IN_RESPONSE");const personal=await (await sessionRoute.POST(req({documentId}))).json();
    removeGeminiKey(user.id);const revoked=await agentRoute.POST(req({...agentBody,sessionId:personal.sessionId}));assert.equal(revoked.status,403);assert.equal((await revoked.json()).error,"API_KEY_REQUIRED");assert.equal(providerCalls,3);
    assert(!JSON.stringify(accountDb().prepare("SELECT * FROM vibepdf_session").all()).includes("Supprime"));
    process.env.VIBEPDF_LOCAL_MODE="true";
    const {localPdfAccess}=await import("../app_store/vibepdf/local-access");assert(localPdfAccess(req()));
    const proxyRequest=req();proxyRequest.headers.set("x-forwarded-for","203.0.113.1");assert(!localPdfAccess(proxyRequest));
    const local=await (await sessionRoute.POST(req({documentId}))).json();assert.equal(local.expires,Number.MAX_SAFE_INTEGER);assert.equal(local.trial,false);
    accountDb().prepare("UPDATE vibepdf_session SET requests=100 WHERE id=?").run(local.sessionId);
    assert.equal((await agentRoute.POST(req({...agentBody,sessionId:local.sessionId}))).status,200);assert.equal(providerCalls,4);
    const [studioPrimary, studioAlternate, studioThird] = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_Fallback, process.env.GEMINI_API_KEY_Fallback2];
    try {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY_Fallback2;
      process.env.GEMINI_API_KEY_Fallback = "TEST_ALTERNATE_ONLY";
      assert(localPdfAccess(req()));
      const providerFetch = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        assert.equal(new Request(input, init).headers.get("x-goog-api-key"), "TEST_ALTERNATE_ONLY");
        return providerFetch(input, init);
      };
      try {
        assert.equal((await agentRoute.POST(req({...agentBody,sessionId:local.sessionId}))).status,200);
        assert.equal(providerCalls, 5);
      } finally { globalThis.fetch = providerFetch; }
    } finally {
      if (studioPrimary === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = studioPrimary;
      if (studioAlternate === undefined) delete process.env.GEMINI_API_KEY_Fallback; else process.env.GEMINI_API_KEY_Fallback = studioAlternate;
      if (studioThird === undefined) delete process.env.GEMINI_API_KEY_Fallback2; else process.env.GEMINI_API_KEY_Fallback2 = studioThird;
    }
    assert.equal((await agentRoute.POST(req({...agentBody,sessionId:local.sessionId},"POST",otherCookie))).status,409);
    assert.equal((await sessionRoute.POST(req({documentId:"b".repeat(64)}))).status,200);
    process.env.VIBEPDF_LOCAL_MODE="false";user=null;
    assert.equal((await agentRoute.POST(req({...agentBody,sessionId:local.sessionId}))).status,409);
    console.log("PASS: free daily jobs, atomic quota, session ownership/locks, optional BYOK, revocation isolation, unlimited local use and multiple PDFs");
  } finally {globalThis.fetch=originalFetch;}
  // Confirm standard-font output can be reopened independently of the transaction handle.
  assert.equal((await PDFDocument.load(changed.bytes)).getPageCount(), 2);
  assert(StandardFonts.Helvetica);
  console.log("PASS: public access, ownership, document binding, Gemini tool calling (mock), locks, BYOK and key revocation");
  console.log(`Isolated test databases: ${directory}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });

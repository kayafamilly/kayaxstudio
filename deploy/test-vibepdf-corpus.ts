import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { nativeModule, inspectElements, editElements, setNativeFontForTests } from "../app_store/vibepdf/native-engine";
import { applyOperations, inspectPdf, mergePdfs } from "../app_store/vibepdf/engine";
import type { ElementChange } from "../app_store/vibepdf/elements";

async function main() {
  const files = process.argv.slice(2);
  assert(files.length >= 3, "Supply at least three local PDF paths");
  const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-corpus-"));
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  for (const family of ["sans", "serif"]) setNativeFontForTests(family, new Uint8Array(readFileSync(`scripts/vibepdf-resources/Noto${family === "sans" ? "Sans" : "Serif"}-Regular.ttf`)));
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const ink = createCanvas(160, 50), inkContext = ink.getContext("2d");
  inkContext.strokeStyle = "#173f91"; inkContext.lineWidth = 3;
  inkContext.beginPath(); inkContext.moveTo(5, 40); inkContext.bezierCurveTo(40, -10, 60, 60, 150, 10); inkContext.stroke();
  const signature = new Uint8Array(ink.toBuffer("image/png"));
  async function reopen(bytes: Uint8Array, prefix?: string) {
    const pdf = await getDocument({ data: bytes.slice(), useSystemFonts: true, isEvalSupported: false }).promise;
    try {
      const texts: string[] = [];
      for (let n = 1; n <= pdf.numPages; n++) texts.push((await (await pdf.getPage(n)).getTextContent()).items.map(item => "str" in item ? item.str : "").join(" "));
      if (prefix) {
        const input = path.join(directory, `${prefix}.pdf`);
        writeFileSync(input, bytes);
        execFileSync(process.env.VIBEPDF_PDFTOPPM || "pdftoppm", ["-f", "1", "-l", "1", "-scale-to", "900", "-singlefile", "-png", input, path.join(directory, prefix)], { stdio: "pipe" });
      }
      return texts;
    } finally { await pdf.destroy(); }
  }
  const report = [];
  for (const [index, file] of files.entries()) {
    const source = new Uint8Array(readFileSync(file)), originalHash = createHash("sha256").update(source).digest("hex");
    const info = await inspectPdf(source), texts = await reopen(source, `${index}-before`);
    const inventories = [];
    for (let n = 1; n <= info.pageCount; n++) inventories.push(await inspectElements(source, n));
    let bytes: Uint8Array = source.slice();
    async function edit(changes: ElementChange[]) {
      const graph = await inspectElements(bytes, 1);
      bytes = (await editElements(bytes, { type: "edit_elements", revision: graph.revision, page: 1, changes })).bytes;
      return inspectElements(bytes, 1);
    }
    const first = inventories[0], editable = first.elements.find(e => e.kind === "text" && e.editable && e.text?.trim() && e.width > 0 && e.height > 0);
    if (editable) {
      let graph = await edit([{ action: "update", id: editable.id, text: "Corpus editable text", fontSize: 12, font: "sans", fill: "#173f91", x: 20, y: 35, width: 150, height: 18 }]);
      assert(graph.elements.some(e => e.text === "Corpus editable text"));
      const current = graph.elements.find(e => e.text === "Corpus editable text")!;
      graph = await edit([{ action: "duplicate", id: current.id, x: 20, y: 58 }]);
      assert.equal(graph.elements.filter(e => e.text === "Corpus editable text").length, 2);
      const duplicate = graph.elements.filter(e => e.text === "Corpus editable text")[1];
      graph = await edit([{ action: "delete", id: duplicate.id }]);
      assert.equal(graph.elements.filter(e => e.text === "Corpus editable text").length, 1);
    }
    const oldPaths = (await inspectElements(bytes, 1)).elements.filter(e => e.kind === "path").length;
    let graph = await edit([
      { action: "add", kind: "text", text: "VibePDF corpus verification", fontSize: 12, x: 20, y: 10, width: 200, height: 18, fill: "#173f91" },
      { action: "add", kind: "rectangle", x: 20, y: 82, width: 55, height: 22, fill: "#ccddff" },
      { action: "add", kind: "ellipse", x: 85, y: 82, width: 28, height: 22, fill: "#227799" },
      { action: "add", kind: "path", x: 120, y: 82, width: 60, height: 22, points: [{ x: 0, y: 22 }, { x: 30, y: 0 }, { x: 60, y: 22 }], stroke: "#173f91", strokeWidth: 2 },
    ]);
    assert.equal(graph.elements.filter(e => e.kind === "path").length, oldPaths + 3);
    const shapes = graph.elements.filter(e => e.kind === "path").slice(-3);
    graph = await edit(shapes.map(e => ({ action: "group", id: e.id, group: "corpus-group" })));
    assert.equal(graph.elements.filter(e => e.group === "corpus-group").length, shapes.length);
    graph = await edit(graph.elements.filter(e => e.group === "corpus-group").map(e => ({ action: "reorder", id: e.id, order: "front" })));
    const moved = graph.elements.find(e => e.kind === "path" && e.editable && e.width > 0 && e.height > 0)!;
    await edit([{ action: "update", id: moved.id, x: 25, y: 115, width: 60, height: 25, fill: "#4477aa", opacity: 0.8 }]);
    const asset = { id: "corpus-image", name: "local-image", width: 2, height: 2, rgba: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]), png: new Uint8Array() };
    graph = await inspectElements(bytes, 1);
    bytes = (await editElements(bytes, { type: "edit_elements", revision: graph.revision, page: 1, changes: [{ action: "add", kind: "image", assetId: asset.id, x: 200, y: 82, width: 25, height: 25 }] }, [asset])).bytes;
    assert((await inspectElements(bytes, 1)).elements.some(e => e.kind === "image" && Math.abs(e.x - 200) < 0.1));
    bytes = (await applyOperations(bytes, [{ type: "place_signature", page: 1, x: 20, y: 155, width: 100 }], signature)).bytes;
    bytes = (await applyOperations(bytes, [{ type: "watermark", text: "TEST COPY" }, { type: "number_pages" }, { type: "set_metadata", title: "VibePDF test copy", author: "Local test" }])).bytes;
    const changedTexts = await reopen(bytes, `${index}-after`);
    assert(changedTexts[0].includes("VibePDF corpus verification"));
    if (editable) assert(changedTexts[0].includes("Corpus editable text"));
    for (let p = 1; p < texts.length; p++) assert(changedTexts[p].includes(texts[p]), "Unedited pages retain original extracted text");
    assert.equal((await PDFDocument.load(bytes)).getTitle(), "VibePDF test copy");
    assert.equal((await applyOperations(bytes, [{ type: "clear_metadata" }])).info.pageCount, info.pageCount);
    const rotated = await applyOperations(bytes, [{ type: "rotate_pages", pages: [1], degrees: 90 }]);
    assert.equal(rotated.info.pages[0].rotation, (info.pages[0].rotation + 90) % 360); await reopen(rotated.bytes);
    const duplicated = await applyOperations(bytes, [{ type: "duplicate_page", page: 1 }]);
    assert.equal(duplicated.info.pageCount, info.pageCount + 1); await reopen(duplicated.bytes);
    const deleted = await applyOperations(duplicated.bytes, [{ type: "delete_pages", pages: [2] }]);
    assert.equal(deleted.info.pageCount, info.pageCount);
    const movedPage = await applyOperations(duplicated.bytes, [{ type: "move_page", page: 1, position: duplicated.info.pageCount }]); await reopen(movedPage.bytes);
    const extracted = await applyOperations(bytes, [{ type: "extract_pages", pages: [info.pageCount] }]);
    assert.equal(extracted.info.pageCount, 1); await reopen(extracted.bytes);
    const merged = await mergePdfs(extracted.bytes, extracted.bytes); assert.equal(merged.info.pageCount, 2); await reopen(merged.bytes);
    assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), originalHash, "Original file stays byte-identical");
    writeFileSync(path.join(directory, `${index}-edited.pdf`), bytes);
    report.push({ file: path.basename(file), pages: info.pageCount, scannedPages: inventories.filter(g => g.scanned).length, elements: inventories.reduce((n, g) => n + g.elements.length, 0), nativeTextEdited: Boolean(editable), types: [...new Set(inventories.flatMap(g => g.elements.map(e => e.kind)))], checks: "native text/duplicate/delete, vector composition/group/order/resize, image, signature, watermark, numbering, metadata, rotate/duplicate/delete/move/extract/merge, PDF.js reopen, original hash" });
    console.log(`PASS corpus ${index + 1}/${files.length}: ${info.pageCount} pages, ${report.at(-1)!.elements} objects`);
  }
  writeFileSync(path.join(directory, "report.json"), JSON.stringify(report, null, 2));
  console.log(`PASS local corpus; report and before/after renders: ${directory}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });

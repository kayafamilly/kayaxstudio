import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { PDFDocument, rgb, degrees } from "pdf-lib";
import { nativeModule, inspectElements, editElements, setNativeFontForTests } from "../app_store/vibepdf/native-engine";
import {ocrWordFontSize} from '../app_store/vibepdf/ocr-geometry';
async function main() {
  assert(ocrWordFontSize(1,12,4,.32,100)>=3,'A recognized dash must not be discarded for its small ink height');
  assert(ocrWordFontSize(1,12,1.5,.27,100)>=3,'A recognized period uses the line size and available glyph width');
  assert(ocrWordFontSize(7,12,.8,.09,100)>=3,'A colon fits its actual ink width rather than its wider advance spacing');
  assert(ocrWordFontSize(8,12,12,4,100)<3,'A genuinely unfit word remains guarded');
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  setNativeFontForTests("sans", new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSans-Regular.ttf")));
  const source = await PDFDocument.create(), page = source.addPage([300, 200]);
  page.drawRectangle({ x: 0, y: 0, width: 300, height: 200, color: rgb(0.8, 0.9, 1) });
  page.drawText("Original artwork", { x: 20, y: 100 });
  const original = await source.save(), graph = await inspectElements(original, 1);
  const result = await editElements(original, { type: "edit_elements", revision: graph.revision, page: 1, changes: [{ action: "add", kind: "text", text: "Recognized word", x: 20, y: 70, width: 130, height: 35, fontSize: 9, fill: "#171820", opacity: 0, group: "vibepdf-ocr:20:70:130:35" }] });
  const after = await inspectElements(result.bytes, 1), target = after.elements.find(e => e.text === "Recognized word")!;
  assert(target.invisible && !target.editable);
  assert.equal(target.width, 130, "Retouch uses original OCR word box, not the narrower replacement-font glyph bounds");
  assert.equal(target.height, 35);
  for (const action of ["delete", "duplicate"] as const) await assert.rejects(editElements(result.bytes, { type: "edit_elements", revision: after.revision, page: 1, changes: [{ action, id: target.id }] }), /RECONSTRUCTION_REQUIRED/);
  for (const angle of [90, 180, 270]) {
    const rotated = await PDFDocument.load(result.bytes); rotated.getPage(0).setRotation(degrees(angle));
    const item = (await inspectElements(await rotated.save(), 1)).elements.find(e => e.text === "Recognized word")!;
    const expected = angle === 90 ? [95,20,35,130] : angle === 180 ? [150,95,130,35] : [70,150,35,130];
    assert.deepEqual([item.x,item.y,item.width,item.height], expected, `OCR rectangle follows rotation ${angle}`);
  }
  const cropped = await PDFDocument.load(result.bytes); cropped.getPage(0).setCropBox(10,20,260,160);
  const croppedItem = (await inspectElements(await cropped.save(), 1)).elements.find(e => e.text === "Recognized word")!;
  assert.deepEqual([croppedItem.x,croppedItem.y,croppedItem.width,croppedItem.height], [10,50,130,35], "OCR rectangle follows crop origin");
  const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-ocr-background-"));
  for (const [name, bytes] of [["before", original], ["after", result.bytes]] as const) {
    writeFileSync(path.join(directory, `${name}.pdf`), bytes);
    execFileSync(process.env.VIBEPDF_PDFTOPPM || "pdftoppm", ["-singlefile", "-scale-to", "800", "-png", path.join(directory, `${name}.pdf`), path.join(directory, name)], { stdio: "pipe" });
  }
  assert.deepEqual(readFileSync(path.join(directory, "after.png")), readFileSync(path.join(directory, "before.png")), "OCR reading layer must preserve every rendered background pixel");
  console.log(`PASS: OCR original pixels unchanged, exact word boxes, guarded native mutation (${directory})`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });

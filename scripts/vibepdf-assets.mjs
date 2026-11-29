import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("pdfjs-dist/package.json"));
const target = path.join(process.cwd(), "public", "vibepdf", "vendor");
mkdirSync(target, { recursive: true });
for (const asset of ["build/pdf.worker.min.mjs", "cmaps", "standard_fonts", "wasm", "LICENSE"]) {
  cpSync(path.join(source, asset), path.join(target, asset === "build/pdf.worker.min.mjs" ? "pdf.worker.min.mjs" : asset), { recursive: true });
}
const pdfium = path.dirname(path.dirname(require.resolve("@embedpdf/pdfium")));
cpSync(path.join(pdfium, "dist/pdfium.wasm"), path.join(target, "pdfium.wasm"));
cpSync(path.join(pdfium, "LICENSE"), path.join(target, "PDFIUM-LICENSE"));
cpSync(path.join(pdfium, "LICENSE.pdfium"), path.join(target, "PDFIUM-NOTICES"));
const ocr = path.dirname(require.resolve("tesseract.js/package.json"));
cpSync(path.join(ocr, "dist/worker.min.js"), path.join(target, "ocr-worker.min.js"));
cpSync(path.join(ocr, "LICENSE.md"), path.join(target, "TESSERACT-LICENSE"));
const core = path.dirname(require.resolve("tesseract.js-core/package.json"));
cpSync(core, path.join(target, "ocr-core"), { recursive: true });
cpSync(path.join(process.cwd(), "scripts/vibepdf-resources"), path.join(target, "resources"), { recursive: true });

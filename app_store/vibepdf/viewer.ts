import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PdfOperation } from "./contracts";
export async function openViewer(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vibepdf/vendor/pdf.worker.min.mjs";
  return pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, cMapUrl: "/vibepdf/vendor/cmaps/", cMapPacked: true, standardFontDataUrl: "/vibepdf/vendor/standard_fonts/", wasmUrl: "/vibepdf/vendor/wasm/" }).promise;
}
export async function pageText(pdf: PDFDocumentProxy, page: number) {
  const content = await (await pdf.getPage(page)).getTextContent();
  return content.items.map(item => "str" in item ? item.str : "").join(" ");
}
/** Independent parser + actual low-resolution render of every exported page. */
export async function verifyPdf(bytes: Uint8Array, expectedCount: number, operations: PdfOperation[] = []) {
  const pdf = await openViewer(bytes);
  try {
    if (pdf.numPages !== expectedCount) throw new Error("VERIFICATION_FAILED");
    for (const op of operations) {
      if (op.type !== "edit_elements") continue;
      const actual = (await pageText(pdf, op.page)).replace(/\s+/g, " ");
      for (const change of op.changes) {
        if (!change.text || !["add", "update"].includes(change.action)) continue;
        for (const line of change.text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
          if (!actual.includes(line.replace(/\s+/g, " "))) throw new Error("VERIFICATION_FAILED");
        }
      }
    }
    const canvas = document.createElement("canvas");
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(0.35, 350 / Math.max(base.width, base.height)) });
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
    }
    canvas.width = 0; canvas.height = 0;
  } finally { await pdf.destroy(); }
}

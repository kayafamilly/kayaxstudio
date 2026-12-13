import { getDocument, PDFDataRangeTransport, PDFWorker } from "pdfjs-dist/build/pdf.mjs";
import mammoth from "mammoth/mammoth.browser.js";

const textLimit = 25_000;
const legacyPdfUploadLimit = 5 * 1024 * 1024;

/** Text of a PDF read on the device; also used by TestOnMySubject with a larger budget. */
export async function extractPdfText(file, limit = textLimit) {
  const port = new Worker("/pdf.worker.js", { type: "module" });
  const worker = PDFWorker.create({ port });
  let task;
  class LocalPdf extends PDFDataRangeTransport {
    requestDataRange(begin, end) {
      file.slice(begin, end).arrayBuffer()
        .then((bytes) => this.onDataRange(begin, new Uint8Array(bytes)))
        .catch(() => { void task.destroy().catch(() => {}); });
    }
  }
  try {
    task = getDocument({
      range: new LocalPdf(file.size, null), worker, disableStream: true, disableAutoFetch: true,
      useWasm: false, enableHWA: false,
    });
    const pdf = await task.promise;
    let text = "";
    for (let pageNumber = 1; pageNumber <= pdf.numPages && text.length < limit; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      }
      page.cleanup();
      text += "\n";
    }
    return text;
  } finally {
    try { await task?.destroy(); }
    finally { worker.destroy(); port.terminate(); }
  }
}

export async function prepareCv(file) {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  if (!file.size || !["pdf", "docx", "txt"].includes(extension)) throw new Error("INVALID_CV");
  let text;
  try {
    if (extension === "pdf") text = await extractPdfText(file);
    if (extension === "docx") text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    if (extension === "txt") {
      const decoder = new TextDecoder("utf-8", { fatal: true });
      text = "";
      for await (const bytes of file.stream()) {
        text = (text + decoder.decode(bytes, { stream: true })).trimStart();
        if (text.length >= textLimit) break;
      }
      if (text.length < textLimit) text += decoder.decode();
    }
  } catch {
    if (extension !== "pdf") throw new Error("UNREADABLE_CV");
  }

  const excerpt = text?.trim().slice(0, textLimit);
  if (excerpt?.length >= 40) return new File([excerpt], "cv.txt", { type: "text/plain" });
  // Keep Gemini's existing image-PDF support for scans the server can accept.
  if (extension === "pdf" && file.size <= legacyPdfUploadLimit) return file;
  throw new Error(extension === "pdf" ? "CV_PDF_NEEDS_TEXT" : "UNREADABLE_CV");
}

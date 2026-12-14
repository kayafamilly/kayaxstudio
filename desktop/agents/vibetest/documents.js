import mammoth from "mammoth/mammoth.browser.js";
// "/cv.js" stays a separate bundle: pdf.js is loaded once, only when needed.
import { extractPdfText } from "/cv.js";
import { pptxText } from "../../../app_store/vibetest/pptx.ts";

// TestOnMySubject: 1 to 3 documents read on the device, like the CV, with a larger text budget.
export const maxDocuments = 3;
export const maxDocumentsBytes = 5 * 1024 * 1024;
const textLimit = 120_000;
const extensions = ["pdf", "docx", "pptx", "txt", "md"];

async function readText(file) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  for await (const bytes of file.stream()) {
    text += decoder.decode(bytes, { stream: true });
    if (text.length >= textLimit) return text;
  }
  return text + decoder.decode();
}

/**
 * Returns the files to send: extracted text as .txt (each limited by the remaining budget),
 * or the original PDF when it is a scan without text (Flash reads PDFs).
 */
export async function prepareDocuments(files, label = "Diapositive") {
  const list = [...files];
  if (!list.length || list.length > maxDocuments) throw new Error("INVALID_DOCUMENT");
  if (list.reduce((total, file) => total + file.size, 0) > maxDocumentsBytes) throw new Error("DOCUMENTS_TOO_LARGE");
  let budget = textLimit;
  const prepared = [];
  for (const file of list) {
    const extension = file.name.split(".").at(-1)?.toLowerCase();
    if (extension === "ppt") throw new Error("PPT_NOT_SUPPORTED");
    if (!file.size || !extensions.includes(extension)) throw new Error("INVALID_DOCUMENT");
    let text;
    try {
      if (extension === "pdf") text = await extractPdfText(file, budget);
      if (extension === "docx") text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
      if (extension === "pptx") text = await pptxText(await file.arrayBuffer(), { label, limit: budget });
      if (extension === "txt" || extension === "md") text = await readText(file);
    } catch {
      if (extension !== "pdf") throw new Error("UNREADABLE_DOCUMENT");
    }
    const excerpt = text?.trim().slice(0, Math.max(0, budget));
    if (excerpt?.length >= 40) {
      budget -= excerpt.length;
      prepared.push(new File([excerpt], `${file.name.replace(/\.[^.]+$/, "")}.txt`, { type: "text/plain" }));
    } else if (extension === "pdf") {
      prepared.push(file);
    } else {
      throw new Error("UNREADABLE_DOCUMENT");
    }
  }
  return prepared;
}

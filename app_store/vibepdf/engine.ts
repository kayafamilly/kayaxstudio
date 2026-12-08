import { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFSignature, PDFRadioGroup, PDFName, PDFDict, StandardFonts, degrees, rgb, beginMarkedContent,endMarkedContent,type PDFPage } from "pdf-lib";
import { MAX_PAGES, MAX_PDF_BYTES, operationSchema, type PdfOperation } from "./contracts";

export type PdfInfo = { pageCount: number; pages: { number: number; width: number; height: number; rotation: number }[]; fields: { name: string; type: string }[]; signed: boolean };
/** Explicit page-only fallback; annotations on this page become part of its rendered background. */
export async function rebuildPage(bytes: Uint8Array, number: number, background?: Uint8Array) {
  const pdf = await load(bytes);
  const original = pdf.getPage(number - 1);
  if (!original) throw new Error("PAGE_OUT_OF_RANGE");
  if (pdf.getForm().getFields().length) throw new Error("FORM_EXTRACTION_UNSUPPORTED");
  const { width, height } = visiblePage(original);
  const image = background ? await pdf.embedPng(background) : undefined;
  pdf.removePage(number - 1);
  const page = pdf.insertPage(number - 1, [width, height]);
  if (image) {page.pushOperators(beginMarkedContent("VibePDFGroup_vibepdf-background"));page.drawImage(image, { x: 0, y: 0, width, height });page.pushOperators(endMarkedContent());}
  const result = await pdf.save();
  if (result.length > MAX_PDF_BYTES) throw new Error("PDF_SIZE");
  return { bytes: result, info: await inspectPdf(result), checks: ["rebuild_page"] };
}
export async function inspectPdf(bytes: Uint8Array): Promise<PdfInfo> {
  const pdf = await load(bytes);
  return {
    pageCount: pdf.getPageCount(),
    pages: pdf.getPages().map((page, index) => { const { width, height } = visiblePage(page); return { number: index + 1, width, height, rotation: page.getRotation().angle }; }),
    fields: pdf.getForm().getFields().slice(0, 100).map(field => ({ name: field.getName(), type: field instanceof PDFTextField ? "PDFTextField" : field instanceof PDFCheckBox ? "PDFCheckBox" : field instanceof PDFDropdown ? "PDFDropdown" : field instanceof PDFOptionList ? "PDFOptionList" : field instanceof PDFSignature ? "PDFSignature" : field instanceof PDFRadioGroup ? "PDFRadioGroup" : "Unsupported" })),
    signed: pdf.getForm().getFields().some(field => field instanceof PDFSignature),
  };
}
async function load(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) throw new Error("PDF_SIZE");
  // Never ignore encryption: silently loading an encrypted PDF can corrupt exports.
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (pdf.getPageCount() < 1 || pdf.getPageCount() > MAX_PAGES) throw new Error("PDF_PAGE_LIMIT");
  return pdf;
}
function indices(pages: number[], count: number) {
  const result = [...new Set(pages)];
  if (result.some(n => n < 1 || n > count)) throw new Error("PAGE_OUT_OF_RANGE");
  return result.map(n => n - 1);
}

// Coordinates refer to the visible, cropped page, including its /Rotate value.
function visiblePage(page: PDFPage) {
  const crop = page.getCropBox(), media = page.getMediaBox();
  const left = Math.max(crop.x, media.x), bottom = Math.max(crop.y, media.y);
  const right = Math.min(crop.x + crop.width, media.x + media.width), top = Math.min(crop.y + crop.height, media.y + media.height);
  // PDF.js displays the intersection; an empty intersection falls back to MediaBox.
  const box = right > left && top > bottom ? { x: left, y: bottom, width: right - left, height: top - bottom } : media;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation)) throw new Error("INVALID_PAGE_ROTATION");
  return { width: rotation % 180 ? box.height : box.width, height: rotation % 180 ? box.width : box.height,
    position(x: number, y: number) {
      switch (rotation) {
        case 90: return { x: box.x + y, y: box.y + x, rotate: degrees(90) };
        case 180: return { x: box.x + box.width - x, y: box.y + y, rotate: degrees(180) };
        case 270: return { x: box.x + box.width - y, y: box.y + box.height - x, rotate: degrees(270) };
        default: return { x: box.x + x, y: box.y + box.height - y, rotate: degrees(0) };
      }
    },
  };
}

/** Apply to a fresh copy. A failing operation never modifies the current document. */
export async function applyOperations(bytes: Uint8Array, input: PdfOperation[], signaturePng?: Uint8Array) {
  if (!input.length || input.length > 12) throw new Error("INVALID_OPERATIONS");
  let pdf = await load(bytes);
  const operations = input.map(op => operationSchema.parse(op));
  if (operations.some(op => op.type === "place_signature") && operations.length !== 1) throw new Error("SIGNATURE_SEPARATE_TRANSACTION");
  const checks: string[] = [];
  for (const op of operations) {
    const count = pdf.getPageCount();
    switch (op.type) {
      case "inspect_document": throw new Error("INVALID_INPUT");
      case "edit_elements": throw new Error("NATIVE_ENGINE_REQUIRED");
      case "design_document": throw new Error("NATIVE_ENGINE_REQUIRED");
      case "delete_pages": {
        if (pdf.getForm().getFields().length) throw new Error("FORM_EXTRACTION_UNSUPPORTED");
        const selected = indices(op.pages, count);
        if (selected.length >= count) throw new Error("LAST_PAGE");
        selected.sort((a, b) => b - a).forEach(index => pdf.removePage(index));
        break;
      }
      case "rotate_pages":
        indices(op.pages, count).forEach(index => { const page = pdf.getPage(index); page.setRotation(degrees((page.getRotation().angle + op.degrees) % 360)); });
        break;
      case "move_page": {
        indices([op.page, op.position], count);
        const page = pdf.getPage(op.page - 1);
        pdf.removePage(op.page - 1);
        pdf.insertPage(op.position - 1, page);
        break;
      }
      case "duplicate_page": {
        if (pdf.getForm().getFields().length) throw new Error("FORM_EXTRACTION_UNSUPPORTED");
        indices([op.page], count);
        if (count >= MAX_PAGES) throw new Error("PDF_PAGE_LIMIT");
        const [destination] = indices([op.position ?? op.page + 1], count + 1);
        const [page] = await pdf.copyPages(pdf, [op.page - 1]);
        pdf.insertPage(destination, page);
        break;
      }
      case "extract_pages": {
        // Copying pages does not preserve the interactive form tree.
        if (pdf.getForm().getFields().length) throw new Error("FORM_EXTRACTION_UNSUPPORTED");
        const target = await PDFDocument.create();
        const selected = await target.copyPages(pdf, indices(op.pages, count));
        selected.forEach(page => target.addPage(page));
        pdf = target;
        break;
      }
      case "add_text": {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        for (const index of indices(op.pages, count)) {
          const page = pdf.getPage(index);
          const visible = visiblePage(page);
          const lines = op.text.split(/\r\n|\r|\n/);
          if (lines.some(line => op.x + font.widthOfTextAtSize(line, op.size) > visible.width) || op.y + op.size + (lines.length - 1) * op.size * 1.2 > visible.height) throw new Error("TEXT_OUT_OF_BOUNDS");
          lines.forEach((line, i) => page.drawText(line, { ...visible.position(op.x, op.y + op.size + i * op.size * 1.2), size: op.size, font, color: rgb(0.08, 0.09, 0.13) }));
        }
        break;
      }
      case "watermark": {
        const font = await pdf.embedFont(StandardFonts.HelveticaBold);
        for (const page of pdf.getPages()) {
          const visible = visiblePage(page);
          const size = Math.min(50, visible.height / 4, visible.width * 0.75 / font.widthOfTextAtSize(op.text, 1));
          page.drawText(op.text, { ...visible.position((visible.width - font.widthOfTextAtSize(op.text, size)) / 2, visible.height / 2), font, size, opacity: 0.18, color: rgb(0.3, 0.32, 0.6) });
        }
        break;
      }
      case "number_pages": {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        pdf.getPages().forEach((page, index) => {
          const text = `${index + 1} / ${count}`;
          const visible = visiblePage(page);
          const size = Math.min(10, visible.height / 4, visible.width * 0.8 / font.widthOfTextAtSize(text, 1));
          page.drawText(text, { ...visible.position((visible.width - font.widthOfTextAtSize(text, size)) / 2, visible.height - Math.min(18, visible.height / 4)), font, size });
        });
        break;
      }
      case "set_metadata": pdf.setTitle(op.title); pdf.setAuthor(op.author); break;
      case "clear_metadata":
        pdf.setTitle(""); pdf.setAuthor(""); pdf.setSubject(""); pdf.setKeywords([]); pdf.setCreator(""); pdf.setProducer("");
        // XMP may also contain personal information. Remove the document-level packet.
        pdf.catalog.delete(PDFName.of("Metadata"));
        if (pdf.context.trailerInfo.Info) {
          const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
          info.delete(PDFName.of("CreationDate"));
          info.delete(PDFName.of("ModDate"));
        }
        break;
      case "fill_form": {
        const field = pdf.getForm().getFieldMaybe(op.field);
        if (!field) throw new Error("INVALID_FORM_FIELD");
        if (field instanceof PDFTextField) field.setText(op.value);
        else if (field instanceof PDFCheckBox) {
          if (!["true", "false"].includes(op.value)) throw new Error("INVALID_CHECKBOX");
          if (op.value === "true") field.check(); else field.uncheck();
        } else if (field instanceof PDFDropdown || field instanceof PDFOptionList || field instanceof PDFRadioGroup) {
          if (!field.getOptions().includes(op.value)) throw new Error("INVALID_FORM_OPTION");
          field.select(op.value);
        } else throw new Error("UNSUPPORTED_FORM_FIELD");
        break;
      }
      case "flatten_forms": pdf.getForm().flatten(); break;
      case "place_signature": {
        indices([op.page], count);
        if (!signaturePng || signaturePng.length < 24 || signaturePng.length > 2 * 1024 * 1024 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signaturePng[index] === byte)) throw new Error("INVALID_SIGNATURE");
        const header = new DataView(signaturePng.buffer, signaturePng.byteOffset, signaturePng.byteLength);
        const pixelsWide = header.getUint32(16), pixelsHigh = header.getUint32(20);
        if (!pixelsWide || !pixelsHigh || pixelsWide > 2048 || pixelsHigh > 2048 || pixelsWide * pixelsHigh > 2_000_000) throw new Error("INVALID_SIGNATURE");
        if (op.x === undefined || op.y === undefined || op.width === undefined) throw new Error("SIGNATURE_PLACEMENT_REQUIRED");
        const image = await pdf.embedPng(signaturePng);
        const height = op.width * image.height / image.width;
        const page = pdf.getPage(op.page - 1), visible = visiblePage(page);
        if (op.x + op.width > visible.width + 0.000001 || op.y + height > visible.height + 0.000001) throw new Error("SIGNATURE_OUT_OF_BOUNDS");
        page.drawImage(image, { ...visible.position(op.x, op.y + height), width: op.width, height });
        break;
      }
    }
    checks.push(op.type);
  }
  const result = await pdf.save();
  const info = await inspectPdf(result);
  if (info.pageCount !== pdf.getPageCount()) throw new Error("VERIFICATION_FAILED");
  return { bytes: result, info, checks };
}

export async function mergePdfs(bytes: Uint8Array, other: Uint8Array) {
  const pdf = await load(bytes), source = await load(other);
  if (pdf.getPageCount() + source.getPageCount() > MAX_PAGES) throw new Error("PDF_PAGE_LIMIT");
  if (pdf.getForm().getFields().length || source.getForm().getFields().length) throw new Error("FORM_EXTRACTION_UNSUPPORTED");
  const pages = await pdf.copyPages(source, source.getPageIndices());
  pages.forEach(page => pdf.addPage(page));
  const result = await pdf.save();
  return { bytes: result, info: await inspectPdf(result), checks: ["merge"] };
}

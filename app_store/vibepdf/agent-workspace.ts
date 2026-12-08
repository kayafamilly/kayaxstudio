import { PDFDocument } from "pdf-lib";
import type { DocumentContext, PdfOperation } from "./contracts";
import type { PdfInfo } from "./engine";
import { overlaps, type ElementChange, type ElementGraph, type LocalAsset, type PdfElement } from "./elements";
import type { EditorContext } from "./ElementEditor";
import type { PdfWorker } from "./worker-client";
import { openViewer, pageText, verifyPdf } from "./viewer";
import { localOcr, pngBytes, renderLocalPage } from "./ocr";
import { sharedElements as shared, textLines } from "./agent-context";
import { preservesOutsideRegion } from "./visual";

const compact = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// Never provide a truncated text object that the agent could accidentally replace in full.
type Inspection = Extract<PdfOperation, { type: "inspect_document" }>;

async function assertCanRebuildPage(bytes: Uint8Array, page: number) {
  const pdf = await PDFDocument.load(bytes,{updateMetadata:false});
  if (pdf.getPage(page-1).node.Annots()?.size()) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
}

/** A request owns a temporary workspace. Reads and fallback reconstruction never mutate history. */
export class AgentWorkspace {
  private targets = new Map<number, PdfElement[]>();
  private revision = "";
  private scope: "selection" | "page" | "search" = "page";
  private scanned = false;
  private inspection = "";
  private readonly ocrPages = new Set<number>();
  private selection?: EditorContext["selection"];
  readonly warnings: string[] = [];
  constructor(public bytes: Uint8Array, public info: PdfInfo, public page: number, private readonly worker: PdfWorker, private readonly fr: boolean,private readonly signal?:AbortSignal) {}

  async initialize(selected: EditorContext | null) {
    const graph = await this.worker.elements(this.bytes, this.page);
    this.revision = graph.revision;
    if(selected?.scoped&&selected.revision!==graph.revision)throw new Error("STALE_DOCUMENT");
    if (graph.elements.some(e => e.group?.startsWith("vibepdf-ocr"))) this.ocrPages.add(this.page);
    this.scanned = graph.scanned && !graph.elements.some(e => e.text?.trim() && e.group?.startsWith("vibepdf-ocr"));
    if (selected?.scoped && selected.revision === graph.revision) {
      this.scope = "selection";
      this.selection = selected.selection;
      if (!this.selection && selected.elements.length) {
        const x = Math.min(...selected.elements.map(e => e.x)), y = Math.min(...selected.elements.map(e => e.y));
        this.selection = { page: this.page, x: Math.max(0, x), y: Math.max(0, y), width: Math.max(...selected.elements.map(e => e.x + e.width)) - Math.max(0, x), height: Math.max(...selected.elements.map(e => e.y + e.height)) - Math.max(0, y) };
      }
      const ids = new Set(selected.elements.map(e => e.id));
      this.targets.set(this.page, shared(graph.elements.filter(e => ids.has(e.id)&&(!this.selection||e.x>=this.selection.x-.1&&e.y>=this.selection.y-.1&&e.x+e.width<=this.selection.x+this.selection.width+.1&&e.y+e.height<=this.selection.y+this.selection.height+.1))));
    } else this.targets.set(this.page, shared(graph.elements.filter(e => overlaps(e, { x: 0, y: 0, ...this.info.pages[this.page - 1] }))));
    if(this.selection&&!graph.elements.some(e=>e.group?.startsWith("vibepdf-ocr"))&&(graph.scanned||graph.incomplete||graph.elements.some(e=>e.kind==="text"&&overlaps(e,this.selection!)&&!(e.x>=this.selection!.x-.1&&e.y>=this.selection!.y-.1&&e.x+e.width<=this.selection!.x+this.selection!.width+.1&&e.y+e.height<=this.selection!.y+this.selection!.height+.1)))){await this.inspect({type:"inspect_document",page:this.page,ocr:true});return;}
    const available = selected?.scoped ? selected.elements.length : graph.elements.filter(e => e.kind !== "group" && overlaps(e, { x: 0, y: 0, ...this.info.pages[this.page - 1] })).length;
    if (available > this.targets.get(this.page)!.length) this.inspection = "Shared inventory is limited to 300 objects and 120,000 text characters. Whole text objects are supplied, never truncated. Use inspect_document with a precise query to find omitted text; for an explicit selection ask to narrow it if needed.";
  }

  context(id: string, assets: LocalAsset[]): DocumentContext {
    return {
      id, ...this.info, fields: this.info.fields.filter(field => field.name.length <= 200), currentPage: this.page,
      ocrPages: [...this.ocrPages],
      revision: this.revision, scope: this.scope, scanned: this.scanned, inspection: (this.inspection + "\nReading aid for supplied glyph objects (not extra targets): " + JSON.stringify([...this.targets].map(([page, elements]) => ({ page, lines: textLines(elements).filter(line => line.elements.length > 1).sort((a, b) => b.fontSize - a.fontSize).slice(0, 8).map(line => ({ text: line.text, firstId: line.elements[0].id, lastId: line.elements.at(-1)!.id })) })))).slice(0, 2000),
      elements: this.targets.get(this.page) || [],
      ...(this.targets.size > 1 ? { inspectedPages: [...this.targets].map(([page, elements]) => ({ page, elements })), elements: undefined } : {}),
      ...(this.selection ? { selection: this.selection } : {}),
      assets: assets.map(({ id, width, height },index) => ({ id, name:`Local image ${index+1}`, width, height })),
    };
  }

  async inspectMentionedEditPages(prompt: string) {
    if (this.scope === "selection") return;
    const text = prompt.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (!/\b(?:remplac\w*|supprim\w*|corrig\w*|reecri\w*|replac\w*|delet\w*|correct\w*|rewrit\w*)\b/u.test(text)) return;
    const pages = [...new Set([...text.matchAll(/\bpage\s+(\d{1,3})\b/gu)].map(match => Number(match[1])))];
    if (pages.length > 3 || pages.some(page => page < 1 || page > this.info.pageCount)) return;
    if (pages.length <= 1 && /\b(?:ocr|reconnaissance (?:de texte|optique))\b/u.test(text)) {
      const target = pages[0] ?? this.page;
      if (!this.ocrPages.has(target)) {
        const graph = await this.worker.elements(this.bytes, target);
        if (graph.scanned || graph.incomplete) {
          await this.inspect({ type: "inspect_document", page: target, ocr: true });
          return;
        }
      }
    }
    if (!pages.length || pages.every(page => this.targets.has(page))) return;
    await this.inspect({ type: "inspect_document", pages });
  }

  async inspect(operation: Inspection) {
    if ((operation.page && operation.page > this.info.pageCount) || operation.pages?.some(p => p > this.info.pageCount)) throw new Error("PAGE_OUT_OF_RANGE");
    const selectedRegion = this.scope === "selection" ? this.selection : undefined;
    // Searching pixels cannot produce text matches. A local content read on a scan
    // needs OCR even when the model forgets its optional flag; never repeat it.
    if (operation.query && operation.ocr === undefined && !operation.pages) {
      const requestedPage = operation.page || this.page;
      const graph = await this.worker.elements(this.bytes, requestedPage);
      if ((graph.scanned||graph.incomplete) && !graph.elements.some(e => e.group?.startsWith("vibepdf-ocr"))) operation = { ...operation, page: requestedPage, ocr: true };
    }
    // A drawn selection is an explicit scope. Searching must not expand it silently.
    if (this.scope === "selection" && !(operation.ocr && (!operation.page || operation.page === this.page))) {
      this.inspection = "The user's explicit selection is the scope. Use the supplied elements; ask before searching outside this selection.";
      return;
    }
    if (operation.ocr) {
      const page = operation.page || this.page;
      const existing = await this.worker.elements(this.bytes, page);
      if (existing.elements.some(e => e.group?.startsWith("vibepdf-ocr"))) this.ocrPages.add(page);
      if (!this.ocrPages.has(page)) {
      await assertCanRebuildPage(this.bytes,page);
      const ocr = await localOcr(this.bytes, page, this.fr,{complete:true,signal:this.signal});
      if(!ocr.changes.length){this.ocrPages.add(page);this.inspection="No text recognized. The original image remains intact; do not substitute unrelated content.";return;}
      let result = await this.worker.rebuild(this.bytes, page, ocr.background);
      for(let offset=0;offset<ocr.changes.length;offset+=200){this.signal?.throwIfAborted();const graph = await this.worker.elements(result.bytes, page);result = await this.worker.apply(result.bytes, [{ type: "edit_elements", page, revision: graph.revision, changes: ocr.changes.slice(offset,offset+200) }]);}
      this.bytes = result.bytes;
      this.ocrPages.add(page);
      this.targets.clear();
      this.page = page;
      this.warnings.push(this.fr ? `Page ${page} : OCR local et reconstruction préparés. Le fond deviendra une image ; seuls les textes reconnus et isolables pourront être éditables. Les autres textes peuvent rester dans l’image avec une couche de lecture OCR. La police et le décor derrière le texte peuvent changer.` : `Page ${page}: local OCR and reconstruction prepared. The background becomes an image; only recognized, isolated text may be editable. Other text may remain in the image with an OCR reading layer. Fonts and background details may change.`);
      if (ocr.uncertain.length) this.warnings.push(this.fr ? "Certains textes OCR sont incertains : vérifiez l’aperçu." : "Some OCR text is uncertain: review the preview.");
      }
    }
    const pages: number[] = [];
    const scans: number[] = [];
    const truncated: number[] = [];
    let totalMatches = 0;
    if (operation.query) {
      const pdf = await openViewer(this.bytes);
      try {
        for (let p = 1; p <= pdf.numPages; p++) {
          if ((operation.page && operation.page !== p) || (operation.pages && !operation.pages.includes(p)) || (selectedRegion && selectedRegion.page !== p)) continue;
          const text = await pageText(pdf, p);
          if (!text.trim()) scans.push(p);
          if (compact(text).includes(compact(operation.query))) { totalMatches++; if (pages.length < 12) pages.push(p); }
        }
      } finally { await pdf.destroy(); }
    } else pages.push(...(operation.pages ? [...new Set(operation.pages)] : [operation.page || this.page]));
    this.targets.clear();
    this.selection = selectedRegion;
    this.scope = selectedRegion ? "selection" : operation.query ? "search" : "page";
    for (const p of pages) {
      const graph = await this.worker.elements(this.bytes, p);
      if (graph.elements.some(e => e.group?.startsWith("vibepdf-ocr"))) this.ocrPages.add(p);
      let elements = graph.elements;
      if (selectedRegion) elements = elements.filter(e => e.x>=selectedRegion.x-.1&&e.y>=selectedRegion.y-.1&&e.x+e.width<=selectedRegion.x+selectedRegion.width+.1&&e.y+e.height<=selectedRegion.y+selectedRegion.height+.1);
      if (operation.query) {
        const hits = textLines(elements).filter(line => compact(line.text).includes(compact(operation.query!))).flatMap(line => line.elements);
        if (hits.length) elements = elements.filter(e => hits.some(hit => e.id === hit.id || (e.kind === "text" && overlaps(e, { x: 0, y: hit.y - 3, width: this.info.pages[p - 1].width, height: hit.height + 6 }))));
      }
      const limit = Math.floor(300 / Math.max(1, pages.length));
      const supplied = shared(elements, limit, Math.floor(120000 / Math.max(1, pages.length)));
      if (elements.filter(e => e.kind !== "group").length > supplied.length) truncated.push(p);
      this.targets.set(p, supplied);
      this.revision = graph.revision;
    }
    if (pages.length) this.page = pages[0];
    const graph = await this.worker.elements(this.bytes, this.page);
    this.revision = graph.revision; this.scanned = graph.scanned && !graph.elements.some(e => e.text?.trim() && e.group?.startsWith("vibepdf-ocr"));
    this.inspection = operation.query
      ? `Local search for ${JSON.stringify(operation.query)}: ${totalMatches} matching page(s). Supplied pages: ${pages.join(", ") || "none"}. ${totalMatches > 12 ? "Only the first 12 matching pages are supplied; do not claim all occurrences are covered." : ""} Pages without extracted text: ${scans.slice(0, 30).join(", ") || "none"}; inspect one with ocr=true if needed.`
      : `Inspected pages ${pages.join(", ")}${operation.ocr ? " with local OCR, staged only; reconstruction must be disclosed in the final preview" : ""}.`;
    if (truncated.length) this.inspection += ` Object inventory truncated on pages ${truncated.join(", ")}; inspect one page or a more precise query to see omitted objects. Do not claim all matching content was supplied.`;
    if (this.ocrPages.size) this.inspection += ` Local OCR already available on pages ${[...this.ocrPages].join(", ")}; repeating OCR will not recognize missing artwork. Use recognized targets or explain what cannot be identified.`;
  }

  validate(operations: PdfOperation[]) {
    if (!operations.length || !operations.every(op => op.type === "edit_elements")) throw new Error("INVALID_INPUT");
    for (const op of operations) {
      if (op.revision !== this.revision) throw new Error("STALE_DOCUMENT");
      const targets = this.targets.get(op.page);
      if (!targets) throw new Error("INVALID_ELEMENT");
      const ids = new Set(targets.map(e => e.id));
      for (const change of op.changes) if (change.action !== "add" && (!change.id || !ids.has(change.id))) throw new Error("INVALID_ELEMENT");
    }
  }

  async stage(operations:PdfOperation[],assets:LocalAsset[]){
    this.signal?.throwIfAborted();
    const previous=this.targets,regions=new Map([...previous].map(([page,items])=>[page,items.map(e=>({x:e.x,y:e.y,width:e.width,height:e.height}))]));
    const elementEdits=operations.every(op=>op.type==="edit_elements");
    const result=operations.some(op=>op.type==="edit_elements")?await this.preview(operations,assets):await this.worker.apply(this.bytes,operations,undefined,assets);
    this.signal?.throwIfAborted();this.bytes=result.bytes;this.info=result.info;this.page=Math.min(this.page,this.info.pageCount);
    this.targets.clear();
    if(!elementEdits){this.selection=undefined;this.scope="page";await this.initialize(null);}
    else for(const page of new Set([...regions.keys(),this.page])){
      if(page>this.info.pageCount)continue;const graph=await this.worker.elements(this.bytes,page),areas=regions.get(page)||[];
      const changes=operations.flatMap(op=>op.type==="edit_elements"&&op.page===page?op.changes:[]);
      const additions=changes.filter(c=>c.action==="add"&&c.x!==undefined&&c.y!==undefined&&c.width!==undefined&&c.height!==undefined).map(c=>({x:c.x!,y:c.y!,width:c.width!,height:c.height!}));
      this.targets.set(page,shared(graph.elements.filter(e=>this.selection?e.x>=this.selection.x-.1&&e.y>=this.selection.y-.1&&e.x+e.width<=this.selection.x+this.selection.width+.1&&e.y+e.height<=this.selection.y+this.selection.height+.1:[...areas,...additions].some(area=>overlaps(e,area))),Math.floor(300/Math.max(1,regions.size))));this.revision=graph.revision;
    }
    this.inspection="Requested changes are staged locally and verified, not applied. Continue the remaining composition request using this updated revision. "+this.inspection;
    return result;
  }

  async preview(operations: PdfOperation[], assets: LocalAsset[]) {
    const edits = operations.filter(op => op.type === "edit_elements");
    if (edits.some((op, index) => op !== operations[index])) throw new Error("INVALID_INPUT");
    this.validate(edits);
    let result = { bytes: this.bytes, info: this.info, checks: [] as string[] };
    for (const op of edits) {
      this.signal?.throwIfAborted();
      const graph = await this.worker.elements(result.bytes, op.page);
      try { result = await this.worker.apply(result.bytes, [{ ...op, revision: graph.revision }], undefined, assets); }
      catch (error) {
        if (!(error instanceof Error) || error.message !== "RECONSTRUCTION_REQUIRED") throw error;
        result = await this.fallback(result.bytes, graph, op.changes, assets);
      }
    }
    if (this.selection && !await preservesOutsideRegion(this.bytes,result.bytes,this.selection)) {
      throw new Error("DESIGN_OUTSIDE_SELECTION");
    }
    await this.verifyRemovedText(this.bytes, result.bytes, edits);
    const remaining = operations.slice(edits.length);
    if (remaining.length) {
      this.signal?.throwIfAborted();
      // These page numbers belong to the document before any reordering.
      await verifyPdf(result.bytes, result.info.pageCount, edits);
      result = await this.worker.apply(result.bytes, remaining, undefined, assets);
    }
    return result;
  }

  private async verifyRemovedText(before: Uint8Array, after: Uint8Array, operations: PdfOperation[]) {
    const source = await openViewer(before);
    let output: Awaited<ReturnType<typeof openViewer>> | undefined;
    const normalized = (text: string) => text.replace(/\s+/g, " ").trim();
    const occurrences = (text: string, needle: string) => needle ? text.split(needle).length - 1 : 0;
    try {
      output = await openViewer(after);
      for (const op of operations) {
        if (op.type !== "edit_elements") continue;
        const expected = new Map<string, number>();
        for (const change of op.changes) {
          const original = this.targets.get(op.page)?.find(e => e.id === change.id);
          if (!original?.text || !(change.action === "delete" || change.action === "update" && change.text !== undefined && normalized(change.text) !== normalized(original.text))) continue;
          const text = normalized(original.text);
          expected.set(text, (expected.get(text) || 0) + 1);
        }
        if (!expected.size) continue;
        const originalText = normalized(await pageText(source, op.page)), finalText = normalized(await pageText(output, op.page));
        for (const [text] of expected) {
          const beforeCount = occurrences(originalText, text);
          const delta = op.changes.reduce((sum, change) => {
            const original = this.targets.get(op.page)?.find(e => e.id === change.id);
            const previous = occurrences(normalized(original?.text || ""), text);
            if (change.action === "delete") return sum - previous;
            if (change.action === "duplicate") return sum + previous;
            if (change.action === "add") return sum + occurrences(normalized(change.text || ""), text);
            if (change.action === "update" && change.text !== undefined) return sum + occurrences(normalized(change.text), text) - previous;
            return sum;
          }, 0);
          if (beforeCount && delta < 0 && occurrences(finalText, text) > Math.max(0, beforeCount + delta)) throw new Error("VERIFICATION_FAILED");
        }
      }
    } finally { try { await source.destroy(); } finally { await output?.destroy(); } }
  }

  private async fallback(bytes: Uint8Array, graph: ElementGraph, changes: ElementChange[], assets: LocalAsset[]) {
    // Reconstruct only a difficult page; do not silently pretend native editing succeeded.
    await assertCanRebuildPage(bytes,graph.page);
    const additions: ElementChange[] = [];
    const erase: PdfElement[] = [];
    for (const change of changes) {
      if (change.action === "add") { additions.push(change); continue; }
      const element = graph.elements.find(e => e.id === change.id);
      if (!element || !["delete", "update"].includes(change.action) || (change.action === "update" && element.kind !== "text")) throw new Error("RECONSTRUCTION_REQUIRED");
      erase.push(element);
      if (change.action === "update" && (change.text ?? element.text)?.trim()) additions.push({
        action: "add", kind: "text", text: change.text ?? element.text,
        x: change.x ?? element.x, y: change.y ?? element.y,
        width: change.width ?? Math.max(20, element.width), height: change.height ?? Math.max(element.height, (change.fontSize ?? element.fontSize ?? 12) * 1.4),
        fontSize: Math.max(3, Math.min(500, change.fontSize ?? element.fontSize ?? 12)), font: change.font ?? "sans",
        fill: change.fill ?? element.fill ?? "#171820", opacity: change.opacity ?? (element.invisible ? 1 : element.opacity),
      });
    }
    // Preserve the unchanged OCR reading layer; the image already preserves its appearance.
    const changedIds = new Set(changes.map(change => change.id));
    for (const element of graph.elements) if (element.invisible && element.text?.trim() && !changedIds.has(element.id)) additions.push({ action: "add", kind: "text", text: element.text, x: element.x, y: element.y, width: Math.max(1, element.width), height: Math.max(element.height, (element.fontSize || 12) * 1.4), fontSize: element.fontSize || 12, fill: element.fill || "#171820", opacity: 0, group: `vibepdf-ocr:${[element.x, element.y, element.width, element.height].map(n => n.toFixed(2)).join(":")}` });
    const { canvas, scale } = await renderLocalPage(bytes, graph.page);
    try {
      const ctx = canvas.getContext("2d")!;
      // Sample all background colors before erasing anything. Complex backgrounds require review.
      const boxes = erase.map(e => {
        const x = Math.max(0, e.x * scale - 2), y = Math.max(0, e.y * scale - 2);
        const width = Math.min(canvas.width - x, e.width * scale + 4), height = Math.min(canvas.height - y, e.height * scale + 4);
        const samples = [[x - 2, y - 2], [x + width + 2, y - 2], [x - 2, y + height + 2], [x + width + 2, y + height + 2]].map(([sx, sy]) => ctx.getImageData(Math.max(0, Math.min(canvas.width - 1, Math.floor(sx))), Math.max(0, Math.min(canvas.height - 1, Math.floor(sy))), 1, 1).data);
        const rgb = [0, 1, 2].map(channel => samples.map(s => s[channel]).sort((a, b) => a - b)[2]);
        return { x, y, width, height, color: `rgb(${rgb.join(",")})` };
      });
      for (const box of boxes) { ctx.fillStyle = box.color; ctx.fillRect(box.x, box.y, box.width, box.height); }
      let result = await this.worker.rebuild(bytes, graph.page, await pngBytes(canvas));
      for (let offset = 0; offset < additions.length; offset += 200) {
        const rebuilt = await this.worker.elements(result.bytes, graph.page);
        result = await this.worker.apply(result.bytes, [{ type: "edit_elements", page: graph.page, revision: rebuilt.revision, changes: additions.slice(offset, offset + 200) }], undefined, assets);
      }
      this.warnings.push(this.fr ? `Page ${graph.page} : le contenu imbriqué nécessite une reconstruction locale. Son fond devient une image ; la zone modifiée est effacée visuellement et le texte ajouté reste éditable. Vérifiez les couleurs, les éléments voisins et le résultat. Ceci n’est pas un caviardage sécurisé.` : `Page ${graph.page}: nested content needs local reconstruction. Its background becomes an image; the edited region is visually cleared and added text stays editable. Review colors, nearby elements and the result. This is not secure redaction.`);
      return result;
    } finally { canvas.width = 0; canvas.height = 0; }
  }
}

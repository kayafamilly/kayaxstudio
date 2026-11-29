import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import type { PdfInfo } from "./engine";
import type { PdfWorker } from "./worker-client";
import type { PdfRegion } from "./contracts";
import { buildDesignManifest } from "./design-manifest";
import { DESIGN_LIMITS, designSpecSchema, type DesignSpec, type DesignDiagnostic } from "./design-contracts";
import { compactText } from "./design-layout";
import { openViewer, pageText, verifyPdf } from "./viewer";
import { requestedOutput } from "./design-output";
import { reconstructDesignPage, type ReviewScan } from "./design-raster";
import type { DesignManifest,DesignRequirements } from "./design-contracts";

export type DesignMovement = { id: string; label: string; from: number; to: number };

export type PreparedDesignSource={key:string;bytes:Uint8Array;info:PdfInfo;manifest:DesignManifest;warnings:string[]};

export async function prepareDesign(input: {
  bytes: Uint8Array; info: PdfInfo; worker: PdfWorker; scope: "document"|"page"|"region"; page: number; region?: PdfRegion;
  prompt: string; locale: "fr"|"en"; sessionId: string; documentId: string; jobId: string; previous?: DesignSpec;
  progress: (stage: "analyze"|"ocr"|"compose"|"verify"|"repair")=>void;
  call: (body: unknown)=>Promise<{spec:DesignSpec;model:string}>;
  signal?: AbortSignal;
  deadline?: number;
  source?: PreparedDesignSource;
  onPrepared?: (source:PreparedDesignSource)=>void;
  inheritedWarnings?:string[];
  inheritedReconstructed?:boolean;
  requirements?:DesignRequirements;
  reviewScan?: ReviewScan;
}) {
  const deadline=input.deadline||Date.now()+DESIGN_LIMITS.duration;
  const check=()=>{if(input.signal?.aborted) throw new Error("DESIGN_CANCELLED");if(Date.now()>=deadline) throw new Error("DESIGN_JOB_EXPIRED");};
  if(input.scope==="region"&&!input.region) throw new Error("INVALID_INPUT");
  input.progress("analyze");
  if(input.scope==="document" && input.info.pageCount>12) throw new Error("DESIGN_CONTENT_LIMIT");
  const output=input.scope==="document"?requestedOutput(input.prompt,input.info.pages[0]):undefined;
  const outputMode=input.scope==="document"?(output||input.source?.manifest.output):undefined;
  const pages=input.scope==="document"?input.info.pages.map(p=>p.number):[input.page];
  const digest=await crypto.subtle.digest("SHA-256",new Uint8Array(input.bytes));
  const key=JSON.stringify([[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join(""),input.scope,pages,input.region,Boolean(outputMode)]);
  let source=input.source?.key===key?input.source:undefined;
  if(!source){
  let working=input.bytes,info=input.info;
  const linkedPages = new Set<number>();
  if (outputMode) {
    if (info.signed || info.fields.length) throw new Error("DESIGN_FORMS_UNSUPPORTED");
    const original = await PDFDocument.load(working, { updateMetadata: false });
    for (const number of pages) {
      check();
      // The viewer can omit hidden annotations. Check the raw entries before local reconstruction.
      const annotations = original.getPage(number - 1).node.Annots()?.asArray() ?? [];
      if (annotations.length) linkedPages.add(number);
      if (annotations.some(ref => {
        const annotation = original.context.lookup(ref);
        return !(annotation instanceof PDFDict) || annotation.get(PDFName.of("Subtype")) !== PDFName.of("Link");
      })) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
    }
  }
  const warnings:string[]=[];
  for(const page of pages) {
    check();
    const graph=await input.worker.designElements(working,page);
    const region=input.scope==="region"?input.region:undefined;
    const nestedSelection=region&&graph.elements.some(e=>e.kind!=="group"&&!e.editable&&e.x>=region.x&&e.y>=region.y&&e.x+e.width<=region.x+region.width&&e.y+e.height<=region.y+region.height);
    if(graph.scanned||graph.incomplete||nestedSelection||graph.elements.some(e=>e.invisible||e.kind==="unknown")){
      if (linkedPages.has(page)) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
      input.progress("ocr");
      const rebuilt=await reconstructDesignPage(working,info,graph,input.worker,input.locale,input.signal,input.scope==="region"?input.region:undefined, outputMode ? input.reviewScan : undefined);
      working=rebuilt.bytes;info=rebuilt.info;warnings.push(rebuilt.warning);check();
    }
  }
  // All pages must bind to the final staged revision, not successive revisions
  // from reconstruction of earlier pages.
  const graphs=[];for(const page of pages){check();graphs.push(await input.worker.designElements(working,page));}
  const manifest=buildDesignManifest(info,graphs,input.scope,input.scope==="region"?input.region:undefined,input.locale,Boolean(outputMode));
  source={key,bytes:working,info,manifest:outputMode ? {...manifest,output:outputMode,warnings:manifest.warnings.slice(1)} : manifest,warnings};input.onPrepared?.(source);
  }
  const manifest={...source.manifest,...(outputMode?{output:outputMode}:{}),...(input.requirements?{requirements:input.requirements}:{})};
  let previous=input.previous, diagnostics:DesignDiagnostic[]|undefined;
  for(let attempt=0;attempt<3;attempt++) {
    check();
    input.progress(attempt?"repair":"compose");
    const proposal=await input.call({sessionId:input.sessionId,documentId:input.documentId,jobId:input.jobId,prompt:input.prompt,locale:input.locale,manifest,previous,diagnostics});
    const spec=designSpecSchema.parse(proposal.spec);
    check();
    input.progress("verify");
    const result=await input.worker.compose(source.bytes,manifest,spec);
    check();
    diagnostics=result.diagnostics.slice(0,100);
    if(!diagnostics.length && result.bytes && result.info) {
      await verifyPdf(result.bytes,outputMode?spec.pages.length:input.info.pageCount);
      const pdf=await openViewer(result.bytes);
      try {
        const targets = outputMode ? (result.spec || spec).pages : manifest.pages;
        for(const page of targets) {
          let text=compactText(await pageText(pdf,page.number));
          const assigned = "frames" in page ? new Set(page.frames.flatMap(frame=>frame.blockIds)) : undefined;
          for(const block of manifest.blocks.filter(b=>assigned?assigned.has(b.id):b.page===page.number)) {
            const values = block.cells?.map(cell=>cell.text) || (block.kind==="text" ? [block.text] : []);
            for (const value of values) {
              const expected=compactText(value), at=text.indexOf(expected);
              if(at<0) diagnostics.push({code:"COVERAGE",page:page.number,blockIds:[block.id]});
              else text=text.slice(0,at)+text.slice(at+expected.length);
            }
          }
        }
      } finally {await pdf.destroy();}
      check();
      if (!diagnostics.length) {
        const compiled = result.spec || spec;
        const movement: DesignMovement[] = [];
        if (outputMode) {
          const blocks = new Map(manifest.blocks.map(block => [block.id, block]));
          for (const page of compiled.pages) for (const id of page.frames.flatMap(frame => frame.blockIds)) {
            const block = blocks.get(id)!;
            const label = block.text.replace(/\s+/g, " ").slice(0, 100) ||
              (block.cells ? (input.locale === "fr" ? "Tableau" : "Table") : (input.locale === "fr" ? "Élément graphique" : "Graphic"));
            movement.push({ id, label, from: block.page, to: page.number });
          }
        }
        return { bytes: result.bytes, info: result.info, checks: result.checks || [], spec: compiled,
          model: proposal.model, movement, reconstructed: Boolean(input.inheritedReconstructed || source.warnings.length),
          warnings: [...new Set([...(input.inheritedWarnings || []), ...source.warnings, ...manifest.warnings])] };
      }
    }
    previous=spec;
  }
  throw new Error("DESIGN_VERIFICATION_FAILED");
}

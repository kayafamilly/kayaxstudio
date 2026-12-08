import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import type { PdfInfo } from "./engine";
import type { PdfWorker } from "./worker-client";
import type { PdfRegion, VisualReference } from "./contracts";
import { buildDesignManifest } from "./design-manifest";
import { DESIGN_LIMITS, REVIEW_IMAGE_LIMIT, designReviewSchema, designSpecSchema, type DesignReview, type DesignSpec, type DesignDiagnostic } from "./design-contracts";
import { compactText } from "./design-layout";
import { recoverDesignFlow } from "./design-flow";
import { openViewer, pageText, verifyPdf } from "./viewer";
import { requestedOutput } from "./design-output";
import { reconstructDesignPage, type ReviewScan } from "./design-raster";
import type { DesignManifest,DesignRequirements } from "./design-contracts";
import { canReduceType, inspectDesignQuality, repairDesignQuality, resolveMeasuredReviewFinding } from "./design-quality";
import { changedReviewAreas, preservesOutsideRegion, renderReference } from "./visual";
import type { PdfElement } from "./elements";

export type DesignMovement = { id: string; label: string; from: number; to: number };

export type PreparedDesignSource={key:string;bytes:Uint8Array;info:PdfInfo;manifest:DesignManifest;warnings:string[]};

export async function prepareDesign(input: {
  bytes: Uint8Array; info: PdfInfo; worker: PdfWorker; scope: "document"|"page"|"region"; page: number; region?: PdfRegion;
  prompt: string; locale: "fr"|"en"; sessionId: string; documentId: string; jobId: string; previous?: DesignSpec;
  progress: (stage: "analyze"|"ocr"|"compose"|"verify"|"review"|"repair"|"recover")=>void;
  call: (body: unknown)=>Promise<{spec:DesignSpec;model:string}>;
  review?: (body: unknown)=>Promise<{review: DesignReview | null}>;
  reviewArea?: PdfRegion;
  signal?: AbortSignal;
  deadline?: number;
  source?: PreparedDesignSource;
  onPrepared?: (source:PreparedDesignSource)=>void;
  inheritedWarnings?:string[];
  inheritedReconstructed?:boolean;
  requirements?:DesignRequirements;
  reviewScan?: ReviewScan;
  reference?: VisualReference;
}) {
  const deadline=input.deadline||Date.now()+DESIGN_LIMITS.duration;
  const check=()=>{if(input.signal?.aborted) throw new Error("DESIGN_CANCELLED");if(Date.now()>=deadline) throw new Error("DESIGN_JOB_EXPIRED");};
  if(input.scope==="region"&&!input.region) throw new Error("INVALID_INPUT");
  input.progress("analyze");
  if(input.scope==="document" && input.info.pageCount>12) throw new Error("DESIGN_CONTENT_LIMIT");
  const output=input.scope==="document"?requestedOutput(input.prompt,input.info.pages[0]):undefined;
  const outputMode=input.scope==="document"?(output||input.source?.manifest.output):undefined;
  const recolor = /\b(?:refont\w*|redessin\w*|recompos\w*|redesign\w*|recolor\w*)\b/iu.test(input.prompt)
    && /\b(?:cr[eè]me|ivoire|prune|blanc|noir|vert|bleu|bordeaux|beige|cream|white|black|green|blue|navy|burgundy)(?:[ -](?:forêt|pétrole|nuit|foncé|clair|dark|light))?\s+(?:et|and)\s+(?:cr[eè]me|ivoire|prune|blanc|noir|vert|bleu|bordeaux|beige|cream|white|black|green|blue|navy|burgundy)\b/iu.test(input.prompt)
    && !/\b(?:gard\w*|conserv\w*|préserv\w*|keep|preserve)\s+(?:(?:le|la|les|the)\s+)?(?:fond|bandeau|background|banner)\b/iu.test(input.prompt);
  const replaceBackgrounds = input.scope !== "region" && (
    /\b(?:remplac\w*|chang\w*|replac\w*|chang\w*)\s+(?:(?:le|la|les|the)\s+)?(?:(?:grand|ancien|large|old)\s+)?(?:fond|bandeau|arri[eè]re[- ]plan|background|banner)\b/iu.test(input.prompt)
    || /\b(?:palette\s+(?:de\s+couleurs\s+)?|fonds?\s+(?:de\s+couleur\s+)?)(?:cr[eè]me|ivoire|prune|blanc|noir|vert|bleu|bordeaux|beige|cream|white|black|green|blue|navy|burgundy)\b/iu.test(input.prompt)
    || Boolean(input.review && recolor)
    || Boolean(input.source?.manifest.replaceBackgrounds));
  const pages=input.scope==="document"?input.info.pages.map(p=>p.number):[input.page];
  const digest=await crypto.subtle.digest("SHA-256",new Uint8Array(input.bytes));
  const key=JSON.stringify([[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join(""),input.scope,pages,input.region,Boolean(outputMode),replaceBackgrounds]);
  let source=input.source?.key===key?input.source:undefined;
  if(!source){
  let working=input.bytes,info=input.info;
  const linkedPages = new Set<number>();
  if (outputMode && (info.signed || info.fields.length)) throw new Error("DESIGN_FORMS_UNSUPPORTED");
  const original = await PDFDocument.load(working, { updateMetadata: false });
  for (const number of pages) {
    check();
    // OCR rebuilds a page, so even hidden annotations must be checked first.
    const annotations = original.getPage(number - 1).node.Annots()?.asArray() ?? [];
    if (annotations.length) linkedPages.add(number);
    if (input.scope !== "region" && annotations.some(ref => {
      const annotation = original.context.lookup(ref);
      return !(annotation instanceof PDFDict) || annotation.get(PDFName.of("Subtype")) !== PDFName.of("Link");
    })) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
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
  const manifest=buildDesignManifest(info,graphs,input.scope,input.scope==="region"?input.region:undefined,input.locale,Boolean(outputMode),replaceBackgrounds);
  source={key,bytes:working,info,manifest:outputMode ? {...manifest,output:outputMode} : manifest,warnings};input.onPrepared?.(source);
  }
  const preparedSource=source;
  const permitSmaller = canReduceType(input.prompt);
  const manifest={...preparedSource.manifest,...(outputMode?{output:outputMode}:{}),...(input.requirements?{requirements:input.requirements}:{}),
    ...(input.review&&!permitSmaller?{preserveType:true as const}:{}),
    ...(input.review&&input.scope!=="region"&&!permitSmaller&&/\b(?:affiche|poster)\b/iu.test(input.prompt)
      && !/\b\d+(?:[.,]\d+)?\s*(?:pt|points?)\b/iu.test(input.prompt)?{displayTypography:true as const}:{}),
    ...(input.review&&/c[ôo]te[ -]à[ -]c[ôo]te|[àa] c[ôo]té|side[ -]by[ -]side/i.test(input.prompt)?{alignInlineMarks:true as const}:{})};
  async function verifyCandidate(spec: DesignSpec, model: string) {
    check();
    input.progress("verify");
    const result=await input.worker.compose(preparedSource.bytes,manifest,spec);
    check();
    const diagnostics=result.diagnostics.slice(0,100);
    if(!diagnostics.length && result.bytes && result.info) {
      await verifyPdf(result.bytes,outputMode?spec.pages.length:input.info.pageCount);
      const pdf=await openViewer(result.bytes);
      try {
        const targets = outputMode ? (result.spec || spec).pages : manifest.pages;
        for(const page of targets) {
          let text=compactText(await pageText(pdf,page.number));
          const assigned = "frames" in page ? new Set(page.frames.flatMap(frame=>frame.blockIds)) : undefined;
          const expectedBlocks = manifest.blocks.filter(block => assigned ? assigned.has(block.id) : block.page === page.number)
            .flatMap(block => (block.cells?.map(cell => cell.text) || (block.kind === "text" ? [block.text] : []))
              .map(value => ({ id: block.id, expected: compactText(value) })))
            .filter(block => block.expected.length)
            .sort((a, b) => b.expected.length - a.expected.length);
          // A quantity such as "6" must not consume the first digit of a later price.
          for (const { id, expected } of expectedBlocks) {
            const at = text.indexOf(expected);
            if (at < 0) diagnostics.push({ code: "COVERAGE", page: page.number, blockIds: [id] });
            else text = text.slice(0, at) + text.slice(at + expected.length);
          }
        }
      } finally {await pdf.destroy();}
      if (input.review && input.region && manifest.scope === "region"
        && !await preservesOutsideRegion(input.bytes,result.bytes,input.region)) {
        throw new Error("DESIGN_OUTSIDE_SELECTION");
      }
      check();
      if (!diagnostics.length) {
        const compiled = result.spec || spec;
        const quality: DesignDiagnostic[] = [];
        const elementsByPage = new Map<number, PdfElement[]>();
        if (input.review) for (const page of compiled.pages) {
          const graph = await input.worker.elements(result.bytes, page.number);
          check();
          elementsByPage.set(page.number,graph.elements);
          quality.push(...inspectDesignQuality(manifest, compiled, page, graph.elements, permitSmaller));
        }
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
        return { diagnostics: quality.slice(0,100), elementsByPage, preview: { bytes: result.bytes, info: result.info, checks: result.checks || [], spec: compiled,
          model, movement, reconstructed: Boolean(input.inheritedReconstructed || preparedSource.warnings.length),
          warnings: [...new Set([...(input.inheritedWarnings || []), ...preparedSource.warnings, ...manifest.warnings])] } };
      }
    }
    return { diagnostics };
  }
  const identity = { sessionId:input.sessionId, documentId:input.documentId, jobId:input.jobId, prompt:input.prompt, locale:input.locale };
  type Preview = NonNullable<Awaited<ReturnType<typeof verifyCandidate>>["preview"]>;
  function matchedArea(preview: Preview): PdfRegion | undefined {
    const area = input.reviewArea;
    if (!area || input.info.signed || !manifest.pages.some(page => page.number === area.page)) return;
    if (manifest.scope === "region") return area;
    const originals = new Map(manifest.blocks.map(block => [block.id, block.page]));
    const matches = preview.spec.pages.filter(page => {
      const assigned = page.frames.flatMap(frame => frame.blockIds);
      return assigned.length > 0 && assigned.every(id => originals.get(id) === area.page);
    });
    if (matches.length !== 1) return;
    const number = matches[0].number;
    if (preview.spec.pages.some(page => page.number !== number
      && page.frames.some(frame => frame.blockIds.some(id => originals.get(id) === area.page)))) return;
    const dimensions = preview.info.pages[number - 1];
    if (dimensions) return { page: number, x: 0, y: 0, width: dimensions.width, height: dimensions.height };
  }
  let reviewedImage: VisualReference | undefined;
  let reviewAttempted = false;
  let reviewFindings: (DesignDiagnostic & { area: NonNullable<DesignDiagnostic["area"]> })[] = [];
  async function visualReview(preview: Preview, elementsByPage?: Map<number,PdfElement[]>) {
    const afterArea = matchedArea(preview), beforeArea = input.reviewArea;
    if (!input.review || !beforeArea || !afterArea) return [];
    check();
    input.progress("review");
    try {
      const [before, after] = await Promise.all([
        renderReference(input.bytes,beforeArea,REVIEW_IMAGE_LIMIT),
        renderReference(preview.bytes,afterArea,REVIEW_IMAGE_LIMIT),
      ]);
      check();
      if (Math.max(before.data.length,after.data.length) > REVIEW_IMAGE_LIMIT) return [];
      const names = new Set(manifest.blocks.filter(block => block.role === "title" || block.role === "heading").map(block => `vibepdf-design:${block.id}`));
      const headingColors = [...new Set((elementsByPage?.get(afterArea.page) || [])
        .flatMap(element => element.kind === "text" && !element.invisible && element.fill && element.group && names.has(element.group) ? [element.fill] : []))].slice(0,12);
      reviewAttempted = true;
      const response = await input.review({ ...identity, stage: "review", scope: manifest.scope === "region" ? "region" : "page", before, after, headingColors });
      check();
      const review = designReviewSchema.safeParse(response.review);
      if (!review.success) return [];
      reviewedImage = after;
      const elements = elementsByPage?.get(afterArea.page) || [];
      return review.data.issues.filter(issue => resolveMeasuredReviewFinding(issue, manifest, afterArea, elements) !== true)
        .map(issue => ({ code: "VISUAL_REVIEW" as const, page: afterArea.page, ...issue }));
    } catch (error) {
      check();
      if (!(error instanceof Error) || !["ACCOUNT_REQUIRED", "EMAIL_NOT_VERIFIED", "API_KEY_REQUIRED", "INVALID_SESSION"].includes(error.message)) return [];
      throw error;
    }
  }
  let previous=input.previous, diagnostics:DesignDiagnostic[]|undefined;
  for(let attempt=0;attempt<(input.review?2:3);attempt++) {
    check();
    input.progress(attempt?"repair":"compose");
    const proposal=await input.call({...identity,manifest,previous,diagnostics,...(input.review?{reviewed:true}:{}),
      ...(attempt===0&&input.reference?{reference:input.reference}:{})});
    const spec=designSpecSchema.parse(proposal.spec);
    let verification=await verifyCandidate(spec,proposal.model);
    if (input.review && verification.preview) {
      const adjusted = repairDesignQuality(manifest,spec,verification.preview.spec,verification.diagnostics);
      if (adjusted) {
        const repaired = await verifyCandidate(adjusted,proposal.model);
        if (repaired.preview && repaired.diagnostics.length < verification.diagnostics.length) verification = repaired;
      }
      if (!reviewAttempted) {
        reviewFindings = await visualReview(verification.preview!,verification.elementsByPage);
        verification.diagnostics.push(...reviewFindings);
      } else if (reviewedImage && reviewFindings.length && !verification.diagnostics.length) {
        const region = matchedArea(verification.preview!);
        const revised = region ? await renderReference(verification.preview!.bytes,region,REVIEW_IMAGE_LIMIT) : undefined;
        check();
        const changed = revised ? await changedReviewAreas(reviewedImage, revised, reviewFindings.map(issue => issue.area)) : [];
        check();
        const elements = region && verification.elementsByPage?.get(region.page);
        verification.diagnostics.push(...reviewFindings.filter((issue, index) => {
          const resolved = region && elements ? resolveMeasuredReviewFinding(issue, manifest, region, elements) : undefined;
          return resolved === undefined ? !changed[index] : !resolved;
        }));
      }
    }
    check();
    if(verification.preview&&!verification.diagnostics.length)return verification.preview;
    diagnostics=verification.diagnostics.slice(0,100);
    previous=verification.preview?.spec || spec;
    if(attempt===1&&!input.review){
      const alternative=recoverDesignFlow(manifest,spec,input.locale);
      if(alternative){
        input.progress("recover");
        const recovered=await verifyCandidate(alternative,proposal.model);
        if(recovered.preview)return recovered.preview;
      }
    }
  }
  if (diagnostics?.some(issue => issue.code === "COVERAGE")) throw new Error("DESIGN_COVERAGE_FAILED");
  if (diagnostics?.some(issue => issue.code === "READABILITY" || issue.code === "CONTRAST")) throw new Error("DESIGN_READABILITY_FAILED");
  if (diagnostics?.some(issue => issue.code === "VISUAL_REVIEW")) throw new Error("DESIGN_VISUAL_FAILED");
  throw new Error("DESIGN_VERIFICATION_FAILED");
}

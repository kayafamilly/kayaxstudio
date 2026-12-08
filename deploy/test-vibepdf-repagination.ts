import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from "pdf-lib";
import { inspectPdf } from "../app_store/vibepdf/engine";
import { buildDesignManifest } from "../app_store/vibepdf/design-manifest";
import { composeDesign, inspectDesignElements, inspectElements, nativeModule, setNativeFontForTests } from "../app_store/vibepdf/native-engine";
import { applyScanReview } from "../app_store/vibepdf/design-raster";
import { prepareDesign } from "../app_store/vibepdf/design-workspace";
import type { PdfWorker } from "../app_store/vibepdf/worker-client";
import { requestedOutput } from "../app_store/vibepdf/design-output";
import type { DesignSpec } from "../app_store/vibepdf/design-contracts";

async function main() {
  await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
  setNativeFontForTests("sans", new Uint8Array(readFileSync("scripts/vibepdf-resources/NotoSans-Regular.ttf")));
  const source = await PDFDocument.create();
  const font = await source.embedFont(StandardFonts.Helvetica);
  const expected = ["Planning 2026", "Budget 1280 EUR", "Delivery 2027", "Contact example"];
  for (const [index, label] of expected.entries()) {
    const page = index % 2 ? source.getPage(index >> 1) : source.addPage([500, 700]);
    if (index === 2) page.drawRectangle({ x: 20, y: 467, width: 450, height: 64, color: rgb(.85,.9,.95) });
    page.drawText(label, { font, x: 40, y: index % 2 ? 480 : 620, size: 22 });
    if (index === 0) page.drawRectangle({ x: 45, y: 350, width: 70, height: 40 });
    if (index === 2) {
      const jump = source.context.obj({
        Type: "Annot", Subtype: "Link", Rect: [39, 617, 220, 645],
        Dest: [source.getPage(0).ref, "XYZ", 45, 486, null],
      });
      page.node.addAnnot(source.context.register(jump));
    }
    if (index === 3) {
      const link = source.context.obj({
        Type: "Annot", Subtype: "Link", Rect: [39, 477, 219, 505],
        A: { S: "URI", URI: PDFHexString.fromText("https://example.com/") },
      });
      page.node.addAnnot(source.context.register(link));
    }
  }
  const bytes = await source.save();
  const before = bytes.slice();
  const info = await inspectPdf(bytes);
  const graphs = await Promise.all([1, 2].map(page => inspectDesignElements(bytes, page)));
  const manifest = buildDesignManifest(info, graphs, "document");
  const output = requestedOutput("Redistribue le rapport en quatre pages A5 paysage", info.pages[0])!;
  assert.equal(output.count, 4);
  assert.equal(requestedOutput("Recompose tout en quatre pages. Mets les sections sur des pages séparées.", info.pages[0])?.count,4);
  assert.equal(requestedOutput("Transforme ce rapport de deux pages en une brochure de quatre pages", info.pages[0])?.count, 4);
  assert.equal(requestedOutput("Turn this two-page report into a four-page brochure", info.pages[0])?.count, 4);
  assert.deepEqual([output.width, output.height], [595.28, 419.53]);
  assert.deepEqual(requestedOutput("Passe du format A4 paysage au format A5 portrait", info.pages[0]), { width: 419.53, height: 595.28 });
  assert.equal(requestedOutput("Recompose ce rapport sur le secteur legal", info.pages[0]), undefined);
  assert.equal(requestedOutput("Conserve le portrait et redistribue les rubriques de ce CV.", info.pages[0]), undefined);
  assert.deepEqual(requestedOutput("Convertis le CV en une seule page A4 portrait.", info.pages[0]), { width: 595.28, height: 841.89, count: 1 });
  assert.equal(requestedOutput("Crée une nouvelle composition d’une seule page A4.", info.pages[0])?.count, 1);
  const blocks = expected.map(value => manifest.blocks.find(block => block.text === value)!);
  assert.ok(blocks.every(Boolean));
  const art = manifest.blocks.find(block => block.kind === "graphic")!;
  const underlay = manifest.blocks.find(block => block.kind === "graphic" && block.page === 2)!;
  assert(underlay);
  const frame = (blockIds: string[]) => ({ x: .08, y: .08, width: .84, height: .84, blockIds, gap: 8, decoration: "none" as const });
  const order = [3, 1, 2, 0];
  const spec: DesignSpec = { revision: manifest.revision, message: "Review", font: "sans",
    background: "#FFFFFF", foreground: "#101010", accent: "#224466", bodySize: 12, headingSize: 20, titleSize: 28,
    pages: order.map((index, number) => ({ number: number + 1, drawings: [], frames: [frame([blocks[index].id, ...(index === 2 ? [art.id] : index === 3 ? [underlay.id] : [])])] })),
  };
  const result = await composeDesign(bytes, { ...manifest, output }, spec);
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.bytes);
  assert.equal((await inspectPdf(result.bytes)).pageCount, 4);
  for (const [index, blockIndex] of order.entries()) {
    const graph = await inspectElements(result.bytes, index + 1);
    assert.ok(graph.elements.some(element => element.text === expected[blockIndex]));
    if (blockIndex === 2) assert.ok(graph.elements.some(element => element.kind === "path" && element.group === "vibepdf-design:" + art.id));
  }
  const exported = await PDFDocument.load(result.bytes);
  assert.equal(exported.getPage(0).node.Annots()?.size(), 1);
  const firstLink = exported.context.lookup(exported.getPage(0).node.Annots()!.get(0));
  assert.ok(firstLink?.toString().includes(PDFName.of("Link").toString()));
  const linkAnnotation = exported.context.lookup(exported.getPage(2).node.Annots()!.get(0),PDFDict);
  const dest = linkAnnotation.lookup(PDFName.of("Dest"),PDFArray);
  assert.equal(dest.get(0),exported.getPage(1).ref,"XYZ stays with Budget, not Planning");
  assert.equal(dest.get(1),PDFName.of("XYZ"));
  assert.deepEqual(bytes, before);

  const singleSource = await PDFDocument.create();
  const singleFont = await singleSource.embedFont(StandardFonts.Helvetica);
  const singlePage = singleSource.addPage([500, 700]);
  singlePage.drawRectangle({ x: 15, y: 565, width: 470, height: 100, color: rgb(.86,.9,.92) });
  singlePage.drawText("Portfolio example", { x: 35, y: 610, size: 15, font: singleFont });
  singlePage.drawText("Editorial design", { x: 35, y: 643, size: 15, font: singleFont });
  singlePage.node.addAnnot(singleSource.context.register(singleSource.context.obj({
    Type: "Annot", Subtype: "Link", Rect: [33, 606, 160, 629],
    A: { S: "URI", URI: PDFHexString.fromText("https://example.com/portfolio") },
  })));
  const singleBytes = await singleSource.save();
  const singleManifest = buildDesignManifest(await inspectPdf(singleBytes), [await inspectDesignElements(singleBytes,1)], "document");
  const measuredSingle = await composeDesign(singleBytes, { ...singleManifest, output: { count: 1, width: 420, height: 595 } }, {
    ...spec,revision:singleManifest.revision,pages:[{ number:1,frames:[],drawings:[],measuredBands:
      singleManifest.blocks.map(block=>({height:1,cells:[{weight:1,blockIds:[block.id]}]})) }],
  });
  assert.deepEqual(measuredSingle.diagnostics, []);
  assert(measuredSingle.bytes);
  const reformatted = await PDFDocument.load(measuredSingle.bytes);
  assert.equal(reformatted.getPage(0).getWidth(),420);
  assert.equal(reformatted.getPage(0).node.Annots()?.size(),1);
  const refreshed = buildDesignManifest(await inspectPdf(singleBytes), [await inspectDesignElements(singleBytes,1)],
    "document", undefined, "en", false, true);
  assert.equal(refreshed.blocks.filter(block=>block.kind==="graphic").length,0,"An explicit background replacement excludes the old solid banner");
  const updatedBanner = await composeDesign(singleBytes, { ...refreshed, output: { count: 1, width: 420, height: 595 } }, {
    ...spec,revision:refreshed.revision,pages:[{ number:1,frames:[],drawings:[],measuredBands:
      refreshed.blocks.map(block=>({height:1,cells:[{weight:1,blockIds:[block.id]}]})) }],
  });
  assert.deepEqual(updatedBanner.diagnostics, []);
  assert(updatedBanner.bytes);
  const replaced = await PDFDocument.load(updatedBanner.bytes);
  assert.equal(replaced.getPage(0).node.Annots()?.size(),1,"Replacing the banner preserves its movable portfolio link");

  const fitSource=await PDFDocument.load(bytes);
  const fitEntry=fitSource.getPage(1).node.Annots()!.get(0);
  fitSource.context.lookup(fitEntry,PDFDict).set(PDFName.of("Dest"),fitSource.context.obj([fitSource.getPage(0).ref,"Fit"]));
  const fitBytes=await fitSource.save();
  const fitManifest=buildDesignManifest(await inspectPdf(fitBytes),
    await Promise.all([1,2].map(page=>inspectDesignElements(fitBytes,page))),"document");
  await assert.rejects(composeDesign(fitBytes,{...fitManifest,output},{...spec,revision:fitManifest.revision}),/DESIGN_ANNOTATIONS_UNSUPPORTED/);

  const expandedGraphs = await Promise.all([1, 2, 3, 4].map(page => inspectDesignElements(result.bytes!, page)));
  const exportedInfo = await inspectPdf(result.bytes);
  const expanded = buildDesignManifest(exportedInfo, expandedGraphs, "document");
  const merged = await composeDesign(result.bytes, { ...expanded, output: { width: 595.28, height: 841.89, count: 2 } }, {
    ...spec, revision: expanded.revision,
    pages: [1, 2].map(number => ({ number, drawings: [], frames: [frame(expanded.blocks.filter(block => number === 1 ? block.page <= 2 : block.page > 2).map(block => block.id))] })),
  });
  assert.deepEqual(merged.diagnostics, []);
  assert.equal(merged.info?.pageCount, 2);

  const duplicate = structuredClone(spec);
  duplicate.pages[0].frames[0].blockIds.push(blocks[0].id);
  assert.ok((await composeDesign(bytes, { ...manifest, output }, duplicate)).diagnostics.some(issue => issue.code === "COVERAGE"));
  const rewritten = { ...spec, styles: [{ blockId: blocks[1].id, role: "body" as const, text: "Budget 9999 EUR" }] };
  assert.ok((await composeDesign(bytes, { ...manifest, output }, rewritten)).diagnostics.some(issue => issue.code === "COVERAGE"));
  assert.throws(() => requestedOutput("Refais le rapport en 13 pages", info.pages[0]), /DESIGN_CONTENT_LIMIT/);

  await assert.rejects(composeDesign(bytes, {
    ...manifest, output, pages: manifest.pages.slice(0,1),
    blocks: manifest.blocks.filter(block=>block.page===1),
  }, spec),/DESIGN_INVENTORY_INCOMPLETE/);

  const retained = { x: 30, y: 20, width: 12, height: 15, text: "1280" };
  const adjacent = { x: 19, y: 20, width: 11, height: 15, text: "EUR" };
  const clear = { ...retained, x: 60 };
  assert.deepEqual(applyScanReview([adjacent, retained], [retained], [null], 2).words, []);
  assert.throws(()=>applyScanReview([adjacent, retained], [adjacent, retained], ["USD", null], 2),/DESIGN_OCR_CORRECTION_UNSAFE/);
  const edited = applyScanReview([retained, clear], [retained, clear], [null, "1290"], 2);
  assert.deepEqual(edited.words.map(word=>word.text),["1290"]);
  assert.equal(edited.changed.size,1);
  const annotatedSource=await PDFDocument.load(bytes);
  const annotation=annotatedSource.context.obj({Type:"Annot",Subtype:"Text",F:2,Rect:[20,30,50,60]});
  annotatedSource.getPage(0).node.addAnnot(annotatedSource.context.register(annotation));
  const annotatedBytes=await annotatedSource.save();
  await assert.rejects(prepareDesign({
    bytes: annotatedBytes, info: await inspectPdf(annotatedBytes), worker: {} as PdfWorker,
    scope: "document", page: 1, prompt: "Recompose en quatre pages", locale: "fr",
    sessionId: "fixture", documentId: "fixture", jobId: "fixture", progress: () => {},
    call: async () => { throw new Error("The unsupported annotation must be detected before the planner call"); },
  }),/DESIGN_ANNOTATIONS_UNSUPPORTED/);
  const tables = await PDFDocument.create();
  const ruled = tables.addPage([500, 700]);
  const tableFont = await tables.embedFont(StandardFonts.Helvetica);
  for (const x of [40, 180, 320]) ruled.drawLine({ start: { x, y: 400 }, end: { x, y: 520 }, thickness: 1 });
  for (const y of [400, 460, 520]) ruled.drawLine({ start: { x: 40, y }, end: { x: 320, y }, thickness: 1 });
  for (const [row, values] of [["April", "1280"], ["May", "1400"]].entries()) {
    for (const [column, value] of values.entries()) ruled.drawText(value, { x: 50+140*column, y: 490-60*row, size: 14, font: tableFont });
  }
  const tableBytes = await tables.save();
  const tableInfo = await inspectPdf(tableBytes);
  const tableManifest = buildDesignManifest(tableInfo, [await inspectDesignElements(tableBytes,1)], "document", undefined, "en", true);
  const table = tableManifest.blocks.find(block => block.cells);
  assert.ok(table?.cells);
  assert.deepEqual(table.cells.map(cell => [cell.row, cell.column,cell.text]), [[0,0,"April"],[0,1,"1280"],[1,0,"May"],[1,1,"1400"]]);
  const tableResult = await composeDesign(tableBytes,{...tableManifest,output:{width:600,height:800,count:1}},
    {...spec,revision:tableManifest.revision,pages:[{number:1,drawings:[],frames:[frame([table.id])]}]});
  assert.deepEqual(tableResult.diagnostics,[]);
  assert.ok(tableResult.bytes);
  assert.equal((await inspectElements(tableResult.bytes,1)).elements.filter(element => element.kind==="text").length,4);
  console.log("PASS: native 2→4→2 pagination, landscape format, moved vector and link, source preserved, duplicate refused, and table cells conserved");
}
void main();

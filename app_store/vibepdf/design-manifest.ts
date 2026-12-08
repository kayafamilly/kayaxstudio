import { designManifestSchema, type DesignManifest, type DesignBlock } from "./design-contracts";
import type { ElementGraph, PdfElement } from "./elements";
import type { PdfInfo } from "./engine";
import type { PdfRegion } from "./contracts";
import { textLines } from "./agent-context";
import { replaceableBackgroundIds } from "./design-backgrounds";

const bounds = (elements: PdfElement[]) => {
  const x = Math.min(...elements.map(e => e.x)), y = Math.min(...elements.map(e => e.y));
  return { x: Math.max(0, x), y: Math.max(0, y), width: Math.max(.01, Math.max(...elements.map(e => e.x + e.width)) - Math.max(0, x)), height: Math.max(.01, Math.max(...elements.map(e => e.y + e.height)) - Math.max(0, y)) };
};

// Only classify ruled grids whose rows, columns and text can all be identified.
function ruledTable(elements: PdfElement[], blocks: DesignBlock[], page: number): DesignBlock | undefined {
  const horizontal = elements.filter(e => e.kind === "path" && e.width >= 24 && e.height <= 2);
  const vertical = elements.filter(e => e.kind === "path" && e.height >= 24 && e.width <= 2);
  if (horizontal.length < 3 || vertical.length < 3) return;
  const ordered = (values: number[]) => [...new Set(values.map(v => Math.round(v)))].sort((a, b) => a - b);
  const xs = ordered(vertical.map(e => e.x)), ys = ordered(horizontal.map(e => e.y));
  if (xs.length !== vertical.length || ys.length !== horizontal.length || (xs.length-1)*(ys.length-1) > 400) return;
  const x = xs[0], y = ys[0], right = xs.at(-1)!, bottom = ys.at(-1)!;
  const width = right - x, height = bottom - y;
  if (horizontal.some(e => Math.abs(e.x-x)>2 || Math.abs(e.x+e.width-right)>2) ||
      vertical.some(e => Math.abs(e.y-y)>2 || Math.abs(e.y+e.height-bottom)>2)) return;
  const contents = blocks.filter(b => b.page === page && b.x >= x && b.y >= y && b.x + b.width <= right && b.y + b.height <= bottom);
  const occupied = new Map<string, NonNullable<DesignBlock["cells"]>[number]>();
  for (const b of contents) {
    const column = xs.findIndex((left, index) => b.x >= left && b.x + b.width <= xs[index+1]);
    const row = ys.findIndex((top, index) => b.y >= top && b.y + b.height <= ys[index+1]);
    if (column < 0 || row < 0) return;
    const key = `${row}:${column}`, cell = occupied.get(key);
    if (cell) { cell.text += "\n" + b.text; cell.sourceIds.push(...b.sourceIds); }
    else occupied.set(key, { row, column, text: b.text, sourceIds: [...b.sourceIds],
      x: xs[column], y: ys[row], width: xs[column+1]-xs[column], height: ys[row+1]-ys[row] });
  }
  if (occupied.size < 4) return;
  return { id: `p${page}.table`, page, kind: "graphic", role: "graphic", text: "",
    x, y, width, height, fontSize: 0, confidence: Math.min(...contents.map(b => b.confidence)),
    sourceIds: [...horizontal, ...vertical].map(e=>e.id).concat(contents.flatMap(b=>b.sourceIds)),
    cells: [...occupied.values()].sort((a,b)=>a.row-b.row || a.column-b.column) };
}

/** Complete, untruncated ledger. Unknown objects and incomplete inventories fail closed. */
export function buildDesignManifest(info: PdfInfo, graphs: ElementGraph[], scope: DesignManifest["scope"], region?: PdfRegion, locale: "fr"|"en" = "en", detectTables = false, replaceBackgrounds = false): DesignManifest {
  if (!graphs.length || graphs.length > 12 || (scope === "document" && graphs.length !== info.pageCount)) throw new Error("DESIGN_CONTENT_LIMIT");
  if (info.fields.length) throw new Error("DESIGN_FORMS_UNSUPPORTED");
  const blocks: DesignBlock[] = [], warnings: string[] = [];
  const pages = graphs.map(graph => {
    const dimensions = info.pages[graph.page - 1];
    const area = region?.page === graph.page ? region : { x: 0, y: 0, ...dimensions };
    if (graph.incomplete || graph.elements.length >= 20000 || graph.elements.some(e => e.kind === "unknown")) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
    if (graph.scanned&&scope!=="region"&&!detectTables) throw new Error("DESIGN_OCR_REQUIRED");
    // Whole objects only: do not erase content crossing the user's boundary.
    const backgrounds = replaceBackgrounds ? replaceableBackgroundIds(graph.elements, dimensions) : new Set<string>();
    const elements = graph.elements.filter(e => !backgrounds.has(e.id) && e.kind !== "group" && (e.width > 0 && e.height > 0 || detectTables && e.kind === "path" && e.width + e.height > 0) && (!region || (e.x >= area.x - .1 && e.y >= area.y - .1 && e.x + e.width <= area.x + area.width + .1 && e.y + e.height <= area.y + area.height + .1)));
    if(elements.some(e=>e.invisible))throw new Error("DESIGN_OCR_REQUIRED");
    const text = elements.filter(e => e.kind === "text" && e.text?.trim());
    const bodySizes = text.map(e => e.fontSize || 12).sort((a,b) => a-b);
    const bodySize = bodySizes[Math.floor(bodySizes.length / 2)] || 12;
    const used = new Set<string>();
    const reading=(graph.reading||[]).filter(line=>line.ids.every(id=>text.some(e=>e.id===id)));
    const readingByFirstId=new Map(reading.map(line=>[line.ids[0],line]));
    const addText = (group: PdfElement[], stableId?: string) => {
      for (const e of group) used.add(e.id);
      const sorted = group.sort((a,b) => a.order-b.order);
      let value = "", previous: PdfElement | undefined;
      for (let index=0;index<sorted.length;index++) {
        const e=sorted[index];
        const independent=readingByFirstId.get(e.id);
        if(independent&&independent.ids.every((id,offset)=>sorted[index+offset]?.id===id)) {
          if(value)value+="\n";
          value+=independent.text;index+=independent.ids.length-1;previous=sorted[index];continue;
        }
        if (previous) {
          const sameLine = Math.abs(e.y-previous.y) < Math.max(2, Math.max(e.fontSize||12,previous.fontSize||12)*.65);
          value += sameLine ? e.x-previous.x-previous.width > (e.fontSize||12)*.18 && !/\s$/.test(value) ? " " : "" : "\n";
        }
        value += e.text; previous = e;
      }
      const fontSize = Math.max(...group.map(e=>e.fontSize||12));
      const letters=[...value].filter(c=>c.toUpperCase()!==c.toLowerCase()),uppercase=letters.length>=3&&letters.filter(c=>c===c.toUpperCase()).length/letters.length>.9&&value.length<70;
      blocks.push({ id: stableId || `p${graph.page}.text.${blocks.length}`, page: graph.page, kind: "text", text: value, sourceIds: group.map(e=>e.id), role: fontSize >= bodySize*1.7 && value.length<150 ? "title" : (fontSize >= bodySize*1.25 || uppercase&&fontSize>=bodySize*.85) && value.length<80 ? "heading" : "body", ...bounds(group), fontSize, confidence: Math.min(...group.map(e=>e.confidence??100)) });
    };
    const marked = new Map<string, PdfElement[]>();
    for (const e of text) if (e.group?.startsWith("vibepdf-design:") && e.group !== "vibepdf-design:decoration") {
      const id = e.group.slice(15); marked.set(id, [...(marked.get(id)||[]), e]);
    }
    for (const [id, group] of marked) addText(group,id);
    const independentIds=new Set(reading.flatMap(line=>line.ids));
    const fragments = [...reading.filter(line=>line.ids.every(id=>!used.has(id))).map(line=>line.ids.map(id=>text.find(e=>e.id===id)!)),...textLines(text.filter(e=>!used.has(e.id)&&!independentIds.has(e.id))).map(line=>line.elements)];
    // The extractor can report a label and its value as separate objects
    // when their font styles differ. Bind adjacent parts before joining paragraphs.
    const lines: { elements: PdfElement[]; joined: boolean }[] = [];
    for (const elements of fragments.sort((a,b) => a[0].y-b[0].y || a[0].x-b[0].x)) {
      const box = bounds(elements);
      const partner = lines.find(line => {
        const other = line.elements[0];
        if (Math.abs(other.y - box.y) > Math.max(other.fontSize || 12, elements[0].fontSize || 12) * .3) return false;
        const existing = bounds(line.elements);
        const gap = Math.max(box.x, existing.x) - Math.min(box.x + box.width, existing.x + existing.width);
        return gap >= -1 && gap <= Math.min(6, Math.min(existing.height, box.height) * .6);
      });
      if (partner) {
        partner.elements.push(...elements);
        partner.elements.sort((a, b) => a.x - b.x);
        partner.joined = true;
      } else lines.push({elements, joined:false});
    }
    // Join successive lines of a paragraph; preserve columns, lists and headings.
    const paragraphs: PdfElement[][] = [];
    for (const line of lines.sort((a,b)=>a.elements[0].y-b.elements[0].y||a.elements[0].x-b.elements[0].x)) {
      const first = line.elements[0];
      const paragraph = !line.joined && paragraphs.find(group => {
        const last = group.at(-1)!;
        return Math.abs(first.x-group[0].x) < 3 && first.y-last.y >= last.height*.7 && first.y-last.y <= (first.fontSize||12)*1.7 && Math.abs((first.fontSize||12)-(last.fontSize||12)) < .5 && !/^[•●▪\-\d]+[.)\s]/u.test(first.text||"");
      });
      if (paragraph) paragraph.push(...line.elements); else paragraphs.push([...line.elements]);
    }
    for (const group of paragraphs) addText(group);
    const table = detectTables ? ruledTable(elements, blocks, graph.page) : undefined;
    const tableIds = new Set(table?.sourceIds);
    if (table) {
      for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].sourceIds.some(id => tableIds.has(id))) blocks.splice(i, 1);
      blocks.push(table);
    }
    const graphics: PdfElement[][]=[];
    for(const e of elements.filter(e=>e.kind!=="text" && !tableIds.has(e.id) && e.group!=="vibepdf-design:decoration")) {
      const nearby=graphics.filter(group=>group.some(o=>Math.min(o.x+o.width,e.x+e.width)>=Math.max(o.x,e.x)-2&&Math.min(o.y+o.height,e.y+e.height)>=Math.max(o.y,e.y)-2));
      if(!nearby.length) graphics.push([e]);
      else { const merged=[e,...nearby.flat()];for(const group of nearby) graphics.splice(graphics.indexOf(group),1);graphics.push(merged); }
    }
    for(const group of graphics) blocks.push({ id: `p${graph.page}.graphic.${blocks.length}`, page: graph.page, kind: "graphic", text: "", sourceIds: group.sort((a,b)=>a.order-b.order).map(e=>e.id), role: "graphic", ...bounds(group), fontSize: 0, confidence: 100 });
    if (elements.some(e=>!e.editable)) warnings.push(locale==="fr" ? `Page ${graph.page} : les objets imbriqués sont copiés en objets natifs éditables.` : `Page ${graph.page}: nested objects are copied into native editable objects.`);
    return { number: graph.page, x: area.x, y: area.y, width: area.width, height: area.height };
  });
  return designManifestSchema.parse({ revision: graphs[0].revision, scope, pages, blocks, warnings, ...(replaceBackgrounds ? {replaceBackgrounds} : {}) });
}

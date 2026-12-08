import { designArea } from "./design-contracts";
import { contrast, designDiagnostics, designCardColor as cardColor, designFrameBackgrounds, type DesignManifest, type DesignSpec, type DesignDiagnostic } from "./design-contracts";
import type { ElementChange } from "./elements";
import {artworkDrawings} from "./design-artwork";

export type DesignMetrics = Record<string, number>;
export type DesignPlacement = { id: string; sourceIds: string[]; x: number; y: number; width: number; height: number };
export type DesignScene = { number: number; additions: ElementChange[]; graphics: DesignPlacement[]; sourceIds: string[] };
export type DesignLayout = { scenes: DesignScene[]; diagnostics: DesignDiagnostic[] };
export const compactText = (text: string) => text.normalize("NFC").replace(/\s+/gu, "");
/** Preserve the palette and dark/light background; darken or lighten only as needed. */
export function readableDesignColor(color:string,background:string){
  if(contrast(color,background)>=4.5)return color;
  const target=contrast("#000000",background)>contrast("#ffffff",background)?0:255;
  const mix=(amount:number)=>"#"+[1,3,5].map(index=>Math.round(parseInt(color.slice(index,index+2),16)*(1-amount)+target*amount).toString(16).padStart(2,"0")).join("");
  let low=0,high=1;for(let i=0;i<12;i++){const mid=(low+high)/2;if(contrast(mix(mid),background)>=4.5)high=mid;else low=mid;}
  return mix(high);
}
const graphicWidth=(block:{width:number;height:number},width:number,maxHeight:number)=>Math.min(width,block.width,maxHeight*block.width/block.height);
const designBlock=(manifest:DesignManifest,spec:DesignSpec,id:string)=>{const block=manifest.blocks.find(b=>b.id===id)!,style=spec.styles?.find(s=>s.blockId===id);return {...block,text:style?.text??block.text,role:spec.styles?.length ? style?.role||"body" : block.role};};
function readableOnBackgrounds(color:string,backgrounds:string[]){
  if(backgrounds.length===1)return readableDesignColor(color,backgrounds[0]);
  if(backgrounds.every(bg=>contrast(color,bg)>=4.5))return color;
  for(let step=1;step<=256;step++)for(const target of [0,255]){const mixed="#"+[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*(1-step/256)+target*step/256).toString(16).padStart(2,"0")).join("");if(backgrounds.every(bg=>contrast(mixed,bg)>=4.5))return mixed;}
  return color;
}

export function wrapDesignText(text: string, width: number, size: number, metrics: DesignMetrics,allowPlainWordSplit=true): string[] {
  const measure = (value: string) => [...value].reduce((sum, c) => {
    if (metrics[c] === undefined) throw new Error("UNSUPPORTED_CHARACTERS");
    return sum + metrics[c];
  }, 0) * size;
  const result: string[] = [];
  // A semantic block is a paragraph. Original PDF line wraps must not constrain
  // its new frame; block boundaries, rather than old line breaks, define flow.
  for (const paragraph of [text.replace(/\r?\n/g, " ")]) {
    let line = "";
    for (const word of paragraph.split(/\s+/u).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) { result.push(line); line = ""; }
      if (measure(word) <= width) { line = word; continue; }
      if(!allowPlainWordSplit&&!/[/@_:?#=]|[\p{L}\d]\.[\p{L}\d]/u.test(word))throw new Error("DESIGN_UNFIT");
      // Break very long URLs/identifiers without changing any character.
      for (const char of word) {
        if (line && measure(line + char) > width) { result.push(line); line = ""; }
        if (measure(char) > width) throw new Error("DESIGN_UNFIT");
        line += char;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

export function layoutDesign(manifest: DesignManifest, spec: DesignSpec, metrics: DesignMetrics): DesignLayout {
  const diagnostics = designDiagnostics(manifest, spec);
  if (diagnostics.some(d=>d.code==="COVERAGE"||d.code==="REVISION")) return { scenes: [], diagnostics };
  const scenes: DesignScene[] = [];
  for (const page of spec.pages) {
    const area = designArea(manifest,page.number);
    const changes: ElementChange[] = [];
    const graphics: DesignPlacement[] = [];
    changes.push({ action: "add", kind: "rectangle", x: area.x, y: area.y, width: area.width, height: area.height, fill: spec.background, group: "vibepdf-design:decoration" });
    for (const drawing of [...page.drawings,...artworkDrawings(page,spec)].sort((a,b)=>Number(a.layer!=="background")-Number(b.layer!=="background"))) {
      const x = area.x + drawing.x * area.width, y = area.y + drawing.y * area.height;
      const width = drawing.width * area.width, height = drawing.height * area.height;
      const common = { action: "add" as const, x, y, width, height, stroke: drawing.color, strokeWidth: drawing.strokeWidth??1.2,...(drawing.fill?{fill:drawing.fill}:{}), group: "vibepdf-design:decoration" };
      const normalized = drawing.points.map(p => ({ x: p.x * width, y: p.y * height }));
      if (["rectangle", "ellipse", "line", "path"].includes(drawing.kind)) {
        if (drawing.kind === "path" && normalized.length < 2) { diagnostics.push({ code: "OVERFLOW", page: page.number }); continue; }
        changes.push({ ...common, kind: drawing.kind as "rectangle" | "ellipse" | "line" | "path", ...(drawing.kind === "path" ? { points: normalized } : {}), ...(drawing.kind === "rectangle" || drawing.kind === "ellipse" ? { fill: drawing.fill??drawing.color } : {}) });
      } else {
        // All icons are local paths; no generated raster assets or executable SVG.
        const points = drawing.kind === "spark" ? [[.5, 0], [.6, .4], [1, .5], [.6, .6], [.5, 1], [.4, .6], [0, .5], [.4, .4], [.5, 0]]
          : drawing.kind === "leaf" ? [[0, 1], [.05, .4], [.45, .05], [1, 0], [.95, .6], [.55, .95], [0, 1], [.8, .2]]
          : drawing.kind === "book" ? [[.5, 1], [.5, .15], [.1, 0], [0, .05], [0, .8], [.5, 1], [1, .8], [1, .05], [.9, 0], [.5, .15]]
          : [[0, .3], [1, .3], [1, 1], [0, 1], [0, .3], [.3, .3], [.3, 0], [.7, 0], [.7, .3]];
        changes.push({ ...common, kind: "path", points: points.map(([x, y]) => ({ x: x * width, y: y * height })) });
      }
      // A decorative drawing must not occupy a content frame.
      const strokeX=(drawing.strokeWidth??1.2)/2/area.width,strokeY=(drawing.strokeWidth??1.2)/2/area.height;
      if (drawing.layer!=="background"&&page.frames.some(frame => Math.min(frame.x + frame.width, drawing.x + drawing.width+strokeX) - Math.max(frame.x, drawing.x-strokeX) > .00001 && Math.min(frame.y + frame.height, drawing.y + drawing.height+strokeY) - Math.max(frame.y, drawing.y-strokeY) > .00001)) diagnostics.push({ code: "COLLISION", page: page.number });
    }
    for (const frame of page.frames) {
      const x = area.x + frame.x * area.width, y = area.y + frame.y * area.height;
      const width = frame.width * area.width, available = frame.height * area.height;
      const indent = frame.decoration === "timeline" ? 12 : frame.decoration === "cards" ? 8 : 0;
      const padding=frame.decoration==="cards"?8:0,contentWidth=width-indent-padding;
      if(contentWidth<=2||available<=padding*2){diagnostics.push({code:"OVERFLOW",page:page.number,blockIds:frame.blockIds});continue;}
      let accepted: ElementChange[] = [], acceptedGraphics: DesignPlacement[] = [], fits = false;
      let requiredHeight:number|undefined;
      // Preserve type while releasing whitespace and room occupied by inline graphics.
      const graphicPasses = manifest.preserveType && frame.blockIds.length > 1
        && frame.blockIds.some(id => designBlock(manifest,spec,id).kind === "graphic") ? 2 : 0;
      for (let repair = 0; repair < 4 + graphicPasses; repair++) {
        const attempt: ElementChange[] = [], placed: DesignPlacement[] = [];
        let cursor = y+padding;
        const gap = Math.max(2, frame.gap * (1 - repair * .25));
        const typeRepair = Math.max(0, repair - graphicPasses);
        for (const id of frame.blockIds) {
          const block = designBlock(manifest,spec,id);
          if (block.kind === "graphic") {
            const limit = frame.figureHeight ?? (frame.blockIds.length===1?available-padding*2:area.height*.22);
            const compactLimit = graphicPasses && repair ? Math.min(limit,block.height*(1 - Math.min(graphicPasses,repair)*.23)) : limit;
            const w = graphicWidth(block,contentWidth,compactLimit), h = w * block.height / block.width;
            placed.push({ id, sourceIds: block.sourceIds, x: x + indent, y: cursor, width: w, height: h }); cursor += h + gap; continue;
          }
          const style=spec.styles?.find(s=>s.blockId===id);
          const textColor=style?.color??(block.role==="body"?spec.foreground:spec.accent);
          if(designFrameBackgrounds(spec,page,frame).some(bg=>contrast(textColor,bg)<4.5))diagnostics.push({code:"CONTRAST",page:page.number,blockIds:[id]});
          const baseSize = style?.fontSize??(block.role === "title" ? spec.titleSize : block.role === "heading" ? spec.headingSize : spec.bodySize);
          const size = Math.max(9, baseSize * (1 - typeRepair * .10));
          let lines: string[];
          try { lines = wrapDesignText(block.text, Math.max(1, contentWidth - 2), size, metrics,false); }
          catch { cursor = Infinity; break; }
          if (!lines.length) continue;
          const height = lines.length * size * 1.25 + 2;
          if (frame.decoration === "timeline" && (block.role==="heading"||cursor===y)) {
            attempt.push({ action: "add", kind: "ellipse", x, y: cursor + 2, width: 5, height: 5, fill: spec.accent, group: "vibepdf-design:decoration" });
          }
          for(const [lineIndex,line] of lines.entries()){
            const measured=[...line].reduce((sum,c)=>sum+metrics[c],0)*size;
            const offset=style?.align==="center"?(contentWidth-measured)/2:style?.align==="right"?contentWidth-measured:0;
            attempt.push({ action: "add", kind: "text", x: x + indent+Math.max(0,offset), y: cursor+lineIndex*size*1.25, width: Math.min(contentWidth,measured+1), height:size*1.25+2, text: line, fontSize: size, font: spec.font, fill:textColor, group: `vibepdf-design:${id}` });
          }
          cursor += height + gap;
        }
        requiredHeight=Number.isFinite(cursor)?cursor-y-gap+padding:undefined;
        if (cursor - gap + padding <= y + available + .1) {
          if(padding)attempt.unshift({action:"add",kind:"rectangle",x,y,width,height:Math.max(padding*2,cursor-y-gap+padding),fill:cardColor(spec),stroke:spec.accent,strokeWidth:.5,group:"vibepdf-design:decoration"});
          if(frame.decoration==="timeline"&&cursor-y-gap>10)attempt.unshift({action:"add",kind:"line",x:x+2.5,y:y+7,width:0,height:cursor-y-gap-7,stroke:spec.accent,strokeWidth:.7,group:"vibepdf-design:decoration"});
          accepted = attempt; acceptedGraphics = placed; fits = true; break;
        }
      }
      if (!fits) diagnostics.push({ code: "OVERFLOW", page: page.number, blockIds: frame.blockIds,requiredHeight,availableHeight:available });
      else { changes.push(...accepted); graphics.push(...acceptedGraphics); }
    }
    scenes.push({ number: page.number, additions: changes, graphics, sourceIds: manifest.blocks.filter(block => block.page === page.number).flatMap(block => block.sourceIds) });
  }
  return { scenes, diagnostics };
}

/** Only consume genuinely free space. Never invent columns or reorder content.
 * Collisions and remaining overflow go back to the model as measured diagnostics. */
export function repairDesignLayout(manifest:DesignManifest,input:DesignSpec,metrics:DesignMetrics):DesignSpec {
  const spec=structuredClone(input),initial=designDiagnostics(manifest,spec);
  if(initial.some(d=>d.code==="COVERAGE"||d.code==="REVISION"))return spec;
  spec.foreground=readableDesignColor(spec.foreground,spec.background);spec.accent=readableDesignColor(spec.accent,spec.background);
  const roles=new Map(manifest.blocks.filter(b=>b.kind==="text").map(b=>[b.id,spec.styles?.length?spec.styles.find(s=>s.blockId===b.id)?.role||"body":b.role]));
  for(const page of spec.pages)for(const frame of page.frames)for(const id of frame.blockIds){const role=roles.get(id);if(!role)continue;let style=spec.styles?.find(s=>s.blockId===id);const original=style?.color??(role==="body"?spec.foreground:spec.accent),color=readableOnBackgrounds(original,designFrameBackgrounds(spec,page,frame));if(color!==original){if(!spec.styles?.length)spec.styles=[...roles].map(([blockId,role])=>({blockId,role:role as "title"|"heading"|"body"}));style=spec.styles.find(s=>s.blockId===id);if(style)style.color=color;else spec.styles.push({blockId:id,role:role as "title"|"heading"|"body",color});}}
  const measured=layoutDesign(manifest,spec,metrics).diagnostics;
  if(measured.some(d=>d.code==="COLLISION"))return spec;
  for(const page of spec.pages){
    const failed=measured.filter(d=>d.page===page.number&&d.code==="OVERFLOW");
    for(const frame of page.frames){
      if(!failed.some(d=>d.blockIds?.some(id=>frame.blockIds.includes(id))))continue;
      const obstacles=[...page.frames.filter(f=>f!==frame),...page.drawings.filter(d=>d.layer!=="background"),...(page.artwork||[])];
      const bottom=Math.min(1,...obstacles.filter(f=>f.y>=frame.y&&Math.min(f.x+f.width,frame.x+frame.width)>Math.max(f.x,frame.x)).map(f=>f.y-.005));
      if(bottom-frame.y>frame.height)frame.height=bottom-frame.y;
    }
  }
  // Agent-created bands allocate deliberate space. Fit typography to measured
  // content rather than leaving large accidental holes at the default 10pt.
  // This never moves a frame or changes text, and manual canvas plans opt out.
  // Multi-page reports retain the designer's shared type scale: growing only
  // their short frames would turn peer paragraphs into accidental pull quotes.
  if(manifest.blocks.length<=200&&spec.pages.length===1&&spec.pages.some(page=>page.adaptiveTypography)&&!layoutDesign(manifest,spec,metrics).diagnostics.length){
    if(!spec.styles?.length)spec.styles=[...roles].map(([blockId,role])=>({blockId,role:role as "title"|"heading"|"body"}));
    for(const page of spec.pages.filter(page=>page.adaptiveTypography&&page.frames.length<=30))for(const frame of page.frames){
      if(frame.blockIds.some(id=>manifest.blocks.find(block=>block.id===id)?.kind!=="text"))continue;
      const area=designArea(manifest,page.number);
      const names=new Set(frame.blockIds.map(id=>`vibepdf-design:${id}`));
      for(let step=0;step<3;step++){
        const current=layoutDesign(manifest,spec,metrics);
        const lines=current.scenes.find(scene=>scene.number===page.number)?.additions.filter(change=>change.kind==="text"&&names.has(change.group||""))||[];
        const used=Math.max(0,...lines.map(line=>(line.y??0)+(line.height||0)-area.y-frame.y*area.height));
        if(!lines.length||used>=frame.height*area.height*.72)break;
        const previous:NonNullable<DesignSpec["styles"]>=structuredClone(spec.styles||[]),workingStyles:NonNullable<DesignSpec["styles"]>=spec.styles||[];spec.styles=workingStyles;
        for(const id of frame.blockIds){let style=workingStyles.find(style=>style.blockId===id);if(!style){style={blockId:id,role:(roles.get(id)||"body") as "title"|"heading"|"body"};workingStyles.push(style);}const size=style.fontSize??(style.role==="title"?spec.titleSize:style.role==="heading"?spec.headingSize:spec.bodySize),cap=style.role==="title"?64:style.role==="heading"?30:16;style.fontSize=Math.max(size,Math.min(cap,size*1.12));}
        const enlarged=layoutDesign(manifest,spec,metrics);
        const newLines=enlarged.scenes.find(scene=>scene.number===page.number)?.additions.filter(change=>change.kind==="text"&&names.has(change.group||""))||[];
        // layoutDesign may shrink an overfull frame as its own safety repair.
        // Accept growth only if the actual rendered sizes increased as well.
        if(enlarged.diagnostics.length||!newLines.length||Math.min(...newLines.map(line=>line.fontSize||0))<Math.min(...lines.map(line=>line.fontSize||0))+.01){spec.styles=previous;break;}
      }
    }
  }
  return spec;
}

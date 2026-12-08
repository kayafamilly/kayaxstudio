import { designArea } from "./design-contracts";
import {designDiagnostics,type DesignBlock,type DesignManifest,type DesignSpec,type DesignDiagnostic} from "./design-contracts";
import {wrapDesignText,type DesignMetrics} from "./design-layout";

type MeasuredBand = NonNullable<DesignSpec["pages"][number]["measuredBands"]>[number];
type ResolvedBand = MeasuredBand & { background?: string };

/** Keep a compact mark beside its source identity when both arrived in one stacked cell. */
function separateInlineMarks(rows: ResolvedBand[], blocks: Map<string, DesignBlock>, area: { x: number; y: number; width: number; height: number }) {
  return rows.map(row => {
    if (row.cells.length >= 3) return row;
    for (const [index,cell] of row.cells.entries()) {
      const mark = blocks.get(cell.blockIds[0]);
      if (!mark || mark.kind !== "graphic" || mark.width > area.width * .22 || mark.height < 12
        || mark.height > area.height * .25 || mark.y > area.y + area.height * .3
        || mark.width / mark.height > 3 || cell.blockIds.length < 2) continue;
      const labels = cell.blockIds.slice(1).filter(id => {
        const label = blocks.get(id)!;
        const gap = label.x - mark.x - mark.width;
        return label.kind === "text" && gap >= -1 && gap < 40 && label.y >= mark.y - 8 && label.y <= mark.y + mark.height;
      });
      const other = cell.blockIds.slice(1).filter(id => !labels.includes(id));
      if (!labels.length || row.cells.length + 1 + Number(other.length > 0) > 3) continue;
      const weightScale = 8 / row.cells.reduce((total,entry) => total + Math.max(.5,entry.weight),0);
      const cells = row.cells.map(entry => ({ ...entry, weight: Math.max(.5,entry.weight) * weightScale }));
      const scaled = cells[index];
      const markWeight = Math.max(.5, Math.min(scaled.weight * .4,8 * (mark.width + 8) / (area.width * .84)));
      const otherWeight = other.length ? Math.max(.5,(scaled.weight-markWeight)*.3) : 0;
      return { ...row, cells: [
        ...cells.slice(0,index),
        { ...scaled, weight: markWeight, blockIds: [mark.id] },
        { ...scaled, weight: Math.max(.5,scaled.weight - markWeight - otherWeight), blockIds: labels },
        ...(other.length ? [{ ...scaled, weight: otherWeight, blockIds: other }] : []),
        ...cells.slice(index+1),
      ] };
    }
    return row;
  });
}

/** Keep repeating source columns aligned even if a proposal stacks their cells. */
function alignSourceTables(bands: ResolvedBand[], blocks: Map<string, DesignBlock>, pageRight: number) {
  const lines: { center: number; cells: DesignBlock[] }[] = [];
  for (const block of [...blocks.values()].filter(block => block.kind === "text")
    .sort((a, b) => a.y + a.height / 2 - b.y - b.height / 2)) {
    const center = block.y + block.height / 2;
    const previous = lines.at(-1);
    if (previous && center - previous.center <= 4) previous.cells.push(block);
    else lines.push({ center, cells: [block] });
  }
  for (const line of lines) line.cells.sort((a, b) => a.x - b.x);
  const isRow = (line: typeof lines[number]) => line.cells.length >= 2 && line.cells.length <= 3
    && line.cells.every((cell, index, cells) => !cell.text.includes("\n")
      && (index === 0 || cell.x - cells[index-1].x - cells[index-1].width >= 12));
  const aligned = (a: DesignBlock, b: DesignBlock) => Math.min(Math.abs(a.x - b.x),
    Math.abs(a.x + a.width - b.x - b.width)) <= 8;
  const rules = [...blocks.values()].filter(block => block.kind === "graphic" && block.height <= 2.5);
  for (let start = 0; start < lines.length; start++) {
    const first = lines[start];
    if (!isRow(first)) continue;
    const rowRules: (DesignBlock | undefined)[] = [];
    let end = start + 1;
    while (end < lines.length) {
      const current = lines[end], last = lines[end-1];
      const spacing = current.center - last.center;
      if (spacing < 12 || spacing > 60 || !isRow(current) || current.cells.length !== first.cells.length
        || !current.cells.every((cell, index) => aligned(cell, first.cells[index]))) break;
      const rightCell = current.cells.at(-1)!;
      rowRules.push(rules.find(rule => rule.y > last.center + 4 && rule.y < current.center - 4
        && rule.x <= current.cells[0].x && rule.x + rule.width >= rightCell.x + rightCell.width));
      end++;
    }
    const table = lines.slice(start, end);
    // Repeated currency pairs can form an unruled summary beneath a table.
    const currencyPairs = first.cells.length === 2 && table.every(line =>
      /\p{L}/u.test(line.cells[0].text) && /[\p{Sc}]/u.test(line.cells[1].text)
      && /^[\d\s\p{Sc}.,()+–-]+$/u.test(line.cells[1].text));
    if (table.length < 3 || (rowRules.filter(Boolean).length < 2
      && !currencyPairs && !(first.cells.length === 3 && table.slice(1).every(line => line.cells.slice(1).every(cell => /\d/u.test(cell.text)))))) continue;
    const terminalRule = rules.find(rule => rule.y > table.at(-1)!.center + 4
      && rule.y < Math.min(table.at(-1)!.center + 30, lines[end]?.center ?? Infinity)
      && rule.x <= first.cells[0].x && rule.x + rule.width >= first.cells.at(-1)!.x + first.cells.at(-1)!.width);
    rowRules.push(terminalRule);
    const ids = new Set([...table.flatMap(line => line.cells.map(cell => cell.id)), ...rowRules.flatMap(rule => rule ? [rule.id] : [])]);
    const originalCells = new Map(bands.flatMap(band => band.cells.flatMap(cell => cell.blockIds.map(id => [id, cell] as const))));
    const widths = first.cells.map((cell, index) => Math.max(35, (first.cells[index+1]?.x ?? pageRight) - cell.x));
    const widest = Math.max(...widths);
    const replacement = table.flatMap((line, index): ResolvedBand[] => {
      const cells = line.cells.map((cell, column) => ({
        weight: 10 * widths[column] / widest,
        blockIds: [cell.id],
        background: originalCells.get(cell.id)?.background,
      }));
      const background = cells.every(cell => cell.background === cells[0].background) ? cells[0].background : undefined;
      const row = { height: .25, cells, background };
      const rule = rowRules[index];
      return rule ? [row, { height: .1, cells: [{ weight: 1, blockIds: [rule.id] }] }] : [row];
    });
    let inserted = false;
    bands = bands.flatMap(band => {
      const cells = band.cells.map(cell => ({ ...cell, blockIds: cell.blockIds.filter(id => !ids.has(id)) }))
        .filter(cell => cell.blockIds.length);
      const residual = cells.length ? [{ ...band, cells }] : [];
      if (inserted || !band.cells.some(cell => cell.blockIds.some(id => ids.has(id)))) return residual;
      inserted = true;
      return [...residual, ...replacement];
    });
    start = end - 1;
  }
  return bands;
}

function measureBands(manifest: DesignManifest, input: DesignSpec, metrics: DesignMetrics) {
  const spec = structuredClone(input), diagnostics: DesignDiagnostic[] = [];
  const styles = new Map((spec.styles || []).map(style => [style.blockId, style]));
  if(!manifest.output&&spec.pages.every(page=>page.measuredBands)){
    const suggested=spec.pages;
    spec.pages=manifest.pages.map(area=>({number:area.number,frames:[],drawings:[],
      measuredBands:suggested.filter(page=>page.number===area.number).flatMap(page=>page.measuredBands||[])}));
  }
  for (const page of spec.pages) {
    if (!page.measuredBands) continue;
    const source = manifest.pages.find(source => source.number === page.number);
    if (!source) return {spec:input,diagnostics:[{code:"COVERAGE" as const}]};
    const area = designArea(manifest, page.number);
    const blocks = new Map(manifest.blocks.filter(b => b.page === page.number).map(block => [block.id,block]));
    const remaining = new Set(blocks.keys());
    const proposedRows = page.measuredBands.map(band => ({...band,cells:band.cells.map(cell => ({
      ...cell,blockIds:cell.blockIds.filter(id => remaining.delete(id)),
    })).filter(cell => cell.blockIds.length)})).filter(band => band.cells.length);
    for (const id of remaining) proposedRows.push({height:.25,cells:[{weight:1,blockIds:[id]}]});
    const rows = alignSourceTables(manifest.alignInlineMarks ? separateInlineMarks(proposedRows,blocks,source) : proposedRows, blocks, source.x + source.width);
    delete page.measuredBands;
    page.drawings = [];
    page.frames = [];
    const marginX=Math.min(24,area.width*.05),marginY=Math.min(20,area.height*.05),gapX=Math.min(14,area.width*.025);
    const available=area.height-2*marginY;
    const measure=(scale:number,gapY:number,figureScale=scale)=>{
      const bands=rows.map(row=>{
        const usable=area.width-marginX*2-gapX*(row.cells.length-1);
        const weights=row.cells.reduce((sum,cell)=>sum+Math.max(.5,cell.weight),0);
        const cells=row.cells.map(cell=>{
          const width=usable*Math.max(.5,cell.weight)/weights,pad=cell.background?Math.min(5,width*.05):0;
          const sizes=new Map<string,number>();
          const figureHeight=Math.max(2,area.height*.23*figureScale);
          let content=0;
          for(const id of cell.blockIds){
            const block=blocks.get(id)!;
            if(block.kind==="graphic"){
              content+=Math.min(width-pad*2,block.width,figureHeight*block.width/block.height)*block.height/block.width+2;
              continue;
            }
            const style=styles.get(id),role=style?.role??block.role;
            const requested=style?.fontSize??(role==="title"?input.titleSize:role==="heading"?input.headingSize:input.bodySize);
            const baseline=manifest.preserveType&&block.role==="body"&&block.fontSize>=9&&block.fontSize<=16
              ? Math.max(requested,block.fontSize) : requested;
            const cap = role==="title" ? 72 : role==="heading" ? 30 : 18;
            const size=Math.max(9,scale>1 ? Math.min(Math.max(baseline,cap),baseline*scale) : baseline*scale);
            sizes.set(id,size);
            const lines=wrapDesignText(style?.text??block.text,Math.max(1,width-pad*2-2),size,metrics,false);
            content+=lines.length*size*1.25+4;
          }
          return {...cell,width,pad,sizes,figureHeight,content:Math.max(1,content-1)};
        });
        return {cells,height:Math.max(1,...cells.map(cell=>cell.content+cell.pad*2)),weight:row.height,background:row.background};
      });
      return {bands,gapY,total:bands.reduce((sum,band)=>sum+band.height,0)+Math.max(0,bands.length-1)*gapY};
    };
    let fitted:ReturnType<typeof measure>|undefined;
    try {
      if(manifest.preserveType){
        const relaxed=measure(1,Math.min(5,area.height*.025));
        const compact=relaxed.total<=available+.001?relaxed:measure(1,2,.8);
        if(compact.total<=available+.001)fitted=compact;
      }
      if (manifest.displayTypography && fitted && fitted.total < available * .54) {
        // Printed displays need a larger reading scale than dense reports.
        const enlarged = [1.36,1.22].map(scale => measure(scale,8,1))
          .find(result => result.total <= available * .84);
        if (enlarged) fitted=enlarged;
      }
      for(const scale of [1,.92,.84,.76,.68,.6,.52,.44,.36]){
        if(fitted)break;
        const measured=measure(scale,Math.max(2,Math.min(8,area.height*.025)*scale));
        if(measured.total<=available+.001){fitted=measured;break;}
      }
    } catch { /* The original geometry checks remain authoritative. */ }
    if(!fitted){
      diagnostics.push({code:"OVERFLOW",page:page.number,availableHeight:available});
      continue;
    }
    let y=marginY;
    const slack=Math.max(0,Math.min(available-fitted.total,area.height*.25));
    const totalWeight=fitted.bands.reduce((sum,band)=>sum+band.weight,0);
    for(const band of fitted.bands){
      let x=marginX;
      if(band.background)page.drawings.push({kind:"rectangle",layer:"background",color:band.background,fill:band.background,
        x:x/area.width,y:y/area.height,width:(area.width-2*marginX)/area.width,height:band.height/area.height,points:[]});
      for(const cell of band.cells){
        if(cell.background&&!band.background)page.drawings.push({kind:"rectangle",layer:"background",color:cell.background,fill:cell.background,
          x:x/area.width,y:y/area.height,width:cell.width/area.width,height:(cell.content+cell.pad*2)/area.height,points:[]});
        page.frames.push({x:(x+cell.pad)/area.width,y:(y+cell.pad)/area.height,width:(cell.width-cell.pad*2)/area.width,
          height:cell.content/area.height,blockIds:cell.blockIds,gap:2,decoration:"none",figureHeight:cell.figureHeight});
        for(const [id,size] of cell.sizes){
          const style=styles.get(id),role=style?.role??blocks.get(id)!.role;
          if(role!=="graphic")styles.set(id,{...style,blockId:id,role,fontSize:size});
        }
        x+=cell.width+gapX;
      }
      y+=band.height+fitted.gapY+slack*band.weight/totalWeight;
    }
  }
  spec.styles=[...styles.values()];
  return {spec,diagnostics};
}

/** Rebuild geometry from the trusted inventory when the generated frames fail. */
export function recoverDesignFlow(manifest: DesignManifest, draft: DesignSpec, locale: "fr" | "en"): DesignSpec | undefined {
  if (draft.revision !== manifest.revision || manifest.output || manifest.requirements?.largeIllustration || manifest.requirements?.asymmetric) return;
  const backgroundPanel = manifest.pages.length === 1
    ? draft.pages.find(page => page.number === manifest.pages[0].number)?.drawings
      .filter(drawing => drawing.layer === "background" && drawing.width * drawing.height >= .5)
      .sort((a, b) => b.width * b.height - a.width * a.height)[0]
    : undefined;
  const pages: DesignSpec["pages"] = manifest.pages.map(area => {
    const blocks = manifest.blocks.filter(block => block.page === area.number).sort((a, b) => a.y - b.y || a.x - b.x);
    const title = blocks.find(block => block.role === "title" && block.kind === "text");
    const sections = blocks.filter(block => block !== title).map(block => ({
      blockIds: [block.id],
      column: 1,
      decoration: "none" as const,
      layout: "stack" as const,
      figureSize: "small" as const,
    }));
    return { number: area.number, frames: [], drawings: [],
      flow: { mode: "flow", columns: 1, lockColumns: false, headerIds: title ? [title.id] : [], sections, illustrations: [] } };
  });
  return {
    ...draft,
    message: locale === "fr"
      ? "Proposition alternative. La mise en page a été recalculée à partir du contenu d’origine. Vérifiez le rendu avant de l’appliquer."
      : "Alternative proposal. The layout was rebuilt from the original content. Review it before applying.",
    background: backgroundPanel?.fill ?? backgroundPanel?.color ?? draft.background,
    bodySize: Math.min(draft.bodySize, 11),
    headingSize: Math.min(draft.headingSize, 15),
    titleSize: Math.min(draft.titleSize, 32),
    styles: [],
    pages,
  };
}

/** The model chooses semantic sections and their order. Exact local metrics
 * place those complete sections, preserving every section's internal order. */
export function compileDesignFlow(manifest:DesignManifest,input:DesignSpec,metrics:DesignMetrics):{spec:DesignSpec;diagnostics:DesignDiagnostic[]}{
  if(input.revision===manifest.revision&&input.pages.some(page=>page.measuredBands)){
    const measured=measureBands(manifest,input,metrics);
    if(measured.diagnostics.length)return measured;
    input=measured.spec;
  }
  const initial=designDiagnostics(manifest,input).filter(d=>d.code==="COVERAGE"||d.code==="REVISION");
  if(initial.length)return {spec:input,diagnostics:initial};
  if(!input.pages.some(p=>p.flow))return {spec:input,diagnostics:[]};
  let diagnostics:DesignDiagnostic[]=[];
  let spec=structuredClone(input);
  const byId=new Map(manifest.blocks.map(b=>[b.id,{...b,text:input.styles?.find(s=>s.blockId===b.id)?.text??b.text}]));
  const role=(id:string)=>input.styles?.length?input.styles.find(s=>s.blockId===id)?.role||"body":byId.get(id)!.role;
  const columns=new Map(input.pages.filter(p=>p.flow).map(p=>[p.number,p.flow!.columns]));
  for(let attempt=0;attempt<12;attempt++){
    if(attempt&&attempt%4===0){let changed=false;for(const number of new Set(diagnostics.map(d=>d.page))){const page=input.pages.find(p=>p.number===number);if(page?.flow&&!page.flow.lockColumns&&(columns.get(page.number)||1)<3){columns.set(page.number,columns.get(page.number)!+1);changed=true;}}if(!changed)break;}
    spec=structuredClone(input);diagnostics=[];
    const shrink=attempt%4;
    spec.bodySize=Math.max(9,input.bodySize*(1-shrink*.1));spec.headingSize=Math.max(12,input.headingSize*(1-shrink*.1));spec.titleSize=Math.max(18,input.titleSize*(1-shrink*.1));
    for(const page of spec.pages){
      if(!page.flow)continue;
      if(page.flow.mode==="canvas"){
        page.frames=structuredClone(page.flow.frames||[]);
        page.drawings=page.flow.illustrations.map(drawing=>({...structuredClone(drawing),x:drawing.x??0,y:drawing.y??0,width:drawing.width??1,height:drawing.height??1}));
        continue;
      }
      const flow=page.flow,area=designArea(manifest,page.number),marginX=area.width*.05,marginY=area.height*.05,gutter=Math.min(18,area.width*.035),fullWidth=area.width-marginX*2;
      const figureFactor=(size:string|undefined)=>!manifest.blocks.some(b=>b.page===page.number&&b.kind==="text")?.9:size==="small"?.12:size==="large"?.35:.22;
      flow.columns=columns.get(page.number)!;
      const units=new Map<string,typeof flow.sections>();
      flow.sections.forEach((section,index)=>{const key=section.group||`section-${index}`;units.set(key,[...(units.get(key)||[]),section]);});
      flow.sections=[...units.values()].flat();
      const width=(fullWidth-gutter*(flow.columns-1))/flow.columns;
      page.frames=[];page.drawings=[];
      const height=(ids:string[],w:number,decoration:"none"|"timeline"|"cards",figureSize="normal")=>{
        const padding=decoration==="cards"?8:0,indent=decoration==="timeline"?12:padding,textWidth=w-indent-padding-2;
        if(textWidth<5)return Infinity;
        let used=padding*2;
        for(const id of ids){const block=byId.get(id)!;
          if(block.kind==="graphic")used+=Math.min(w-indent-padding,block.width,area.height*figureFactor(figureSize)*block.width/block.height)*block.height/block.width+2;
          else {const type=role(id),size=spec.styles?.find(s=>s.blockId===id)?.fontSize??(type==="title"?spec.titleSize:type==="heading"?spec.headingSize:spec.bodySize);used+=wrapDesignText(block.text,textWidth,size,metrics).length*size*1.25+4;}
        }
        return Math.max(1,used-2);
      };
      const iconSize=flow.illustrations.length?Math.min(64,fullWidth*.18):0,headerWidth=fullWidth-(iconSize?iconSize+12:0);
      const headerHeight=flow.headerIds.length?height(flow.headerIds,headerWidth,"none"):0;
      if(headerHeight>area.height*.35)diagnostics.push({code:"OVERFLOW",page:page.number,blockIds:flow.headerIds,requiredHeight:headerHeight,availableHeight:area.height*.35});
      if(flow.headerIds.length)page.frames.push({x:marginX/area.width,y:marginY/area.height,width:headerWidth/area.width,height:headerHeight/area.height,blockIds:flow.headerIds,gap:2,decoration:"none"});
      if(iconSize)for(const icon of flow.illustrations)page.drawings.push({...icon,x:(area.width-marginX-iconSize+(icon.x||0)*iconSize)/area.width,y:(marginY+(icon.y||0)*iconSize)/area.height,width:(icon.width??1)*iconSize/area.width,height:(icon.height??1)*iconSize/area.height});
      const top=marginY+Math.max(headerHeight,iconSize)+(headerHeight||iconSize?18:0),bottom=area.height-marginY,cursors=Array(flow.columns).fill(top) as number[];
      const groups=flow.sections.map(section=>{
        const frames:typeof page.frames=[];let cursor=0,rowX=0,rowHeight=0;
        const body=section.blockIds.filter(id=>role(id)==="body");
        const inline=section.layout==="inline"||section.layout==="auto"&&body.length>1&&body.every(id=>byId.get(id)!.kind==="text"&&byId.get(id)!.text.length<70);
        if(inline)for(const id of section.blockIds){
          const block=byId.get(id)!,type=role(id),size=spec.styles?.find(s=>s.blockId===id)?.fontSize??(type==="title"?spec.titleSize:type==="heading"?spec.headingSize:spec.bodySize);
          const inset=section.decoration==="cards"?16:section.decoration==="timeline"?12:0;
          const w=block.kind==="text"&&type==="body"&&block.text.length<70?Math.min(width,[...block.text].reduce((sum,c)=>sum+(metrics[c]||0),0)*size+2+inset):width;
          const h=height([id],w,section.decoration,section.figureSize);
          if(rowX&&rowX+w>width){cursor+=rowHeight+4;rowX=0;rowHeight=0;}
          frames.push({x:rowX,y:cursor,width:w,height:h,blockIds:[id],gap:2,decoration:section.decoration,figureHeight:area.height*figureFactor(section.figureSize)});rowX+=w+6;rowHeight=Math.max(rowHeight,h);
        }
        else {const h=height(section.blockIds,width,section.decoration,section.figureSize);frames.push({x:0,y:0,width,height:h,blockIds:section.blockIds,gap:2,decoration:section.decoration,figureHeight:area.height*figureFactor(section.figureSize)});rowHeight=h;}
        return {frames,height:cursor+rowHeight};
      });
      // Bounded beam search balances WHOLE semantic sections. Explicit column
      // instructions are locked; blocks and paragraphs are never split/reordered.
      if(!flow.lockColumns&&flow.columns>1){
        type State={heights:number[];columns:number[];moved:number};let states:State[]=[{heights:Array(flow.columns).fill(0),columns:[],moved:0}];
        const available=bottom-top,score=(s:State)=>s.heights.reduce((sum,h)=>sum+Math.max(0,h-available)**2*1000000+h*h*.001,0)+Math.max(...s.heights)+s.moved*8;
        const bundles=[...units.values()].map(sections=>{const indices=sections.map(s=>flow.sections.indexOf(s));return {indices,height:indices.reduce((sum,index)=>sum+groups[index].height,0)+(indices.length-1)*8};}).sort((a,b)=>b.height-a.height);
        for(const bundle of bundles){
          const next:State[]=[];for(const state of states)for(let column=0;column<flow.columns;column++){const heights=[...state.heights],columns=[...state.columns];let moved=state.moved;for(const index of bundle.indices){columns[index]=column+1;moved+=Number(column+1!==flow.sections[index].column);}heights[column]+=bundle.height+(heights[column]?8:0);next.push({heights,columns,moved});}
          states=next.sort((a,b)=>score(a)-score(b)).slice(0,64);
        }
        const best=states[0];flow.sections.forEach((section,index)=>{section.column=best.columns[index];});
      }
      for(const [index,section]of flow.sections.entries()){
        const needed=groups[index].height,column=section.column-1;
        if(!Number.isFinite(needed))throw new Error("DESIGN_CONTENT_LIMIT");
        for(const frame of groups[index].frames)page.frames.push({...frame,x:(marginX+column*(width+gutter)+frame.x)/area.width,y:(cursors[column]+frame.y)/area.height,width:frame.width/area.width,height:frame.height/area.height});cursors[column]+=needed+8;
      }
      for(let column=0;column<flow.columns;column++)if(cursors[column]-8>bottom+.1)diagnostics.push({code:"OVERFLOW",page:page.number,blockIds:flow.sections.filter(s=>s.column===column+1).flatMap(s=>s.blockIds).slice(0,2000),requiredHeight:cursors[column]-8-top,availableHeight:Math.max(0,bottom-top)});
    }
    if(!diagnostics.length)return {spec,diagnostics:[]};
  }
  return {spec,diagnostics};
}

import { designArea } from "./design-contracts";
import {designDiagnostics,type DesignManifest,type DesignSpec,type DesignDiagnostic} from "./design-contracts";
import {wrapDesignText,type DesignMetrics} from "./design-layout";

/** The model chooses semantic sections and their order. Exact local metrics
 * place those complete sections, preserving every section's internal order. */
export function compileDesignFlow(manifest:DesignManifest,input:DesignSpec,metrics:DesignMetrics):{spec:DesignSpec;diagnostics:DesignDiagnostic[]}{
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

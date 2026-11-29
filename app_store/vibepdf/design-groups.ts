import type {DesignManifest} from "./design-contracts";
import type {DesignSpec} from "./design-contracts";

export type EditorialBand={height:number;background?:string;cells:{weight:number;groupIds:string[];artworkIndex:number;background?:string}[]};
/** Compile an agent-owned hierarchy to exact non-overlapping rectangles.
 * Bands and cells have no preset count, proportions or content assignment. */
export function compileEditorialBands(bands:EditorialBand[],groups:ReturnType<typeof editorialGroups>,artwork:NonNullable<DesignSpec["pages"][number]["artwork"]>){
  const gap=.025,margin=.04,availableHeight=1-margin*2-gap*(bands.length-1);
  const total=bands.reduce((sum,band)=>sum+band.height,0),frames:DesignSpec["pages"][number]["frames"]=[],scenes:typeof artwork=[],drawings:DesignSpec["pages"][number]["drawings"]=[];
  const panel=(color:string,x:number,y:number,width:number,height:number)=>drawings.push({kind:"rectangle",layer:"background",color,fill:color,x:x-.008,y:y-.008,width:width+.016,height:height+.016,points:[]});
  const used=new Set<number>();let y=margin;
  for(const band of bands){
    const height=availableHeight*band.height/total,availableWidth=1-margin*2-gap*(band.cells.length-1),sum=band.cells.reduce((sum,cell)=>sum+cell.weight,0);let x=margin;
    if(band.background)panel(band.background,margin,y,1-margin*2,height);
    for(const cell of band.cells){
      const width=availableWidth*cell.weight/sum;
      if(cell.background)panel(cell.background,x,y,width,height);
      if(cell.artworkIndex>=0){
        if(cell.groupIds.length||used.has(cell.artworkIndex)||!artwork[cell.artworkIndex])throw new Error("INVALID_EDITORIAL_BANDS");
        used.add(cell.artworkIndex);scenes.push({...artwork[cell.artworkIndex],x,y,width,height});
      }else{
        if(cell.groupIds.some(id=>!groups.some(group=>group.id===id)))throw new Error("INVALID_EDITORIAL_BANDS");
        // An empty cell is intentional negative space, not a PDF object.
        if(cell.groupIds.length)frames.push({x,y,width,height,gap:4,decoration:"none",blockIds:cell.groupIds.flatMap(id=>groups.find(group=>group.id===id)!.blockIds)});
      }
      x+=width+gap;
    }
    y+=height+gap;
  }
  if(used.size!==artwork.length)throw new Error("INVALID_EDITORIAL_BANDS");
  return {frames,artwork:scenes,drawings};
}

/** Solve the requested asymmetry for otherwise identical full-width bands.
 * Narrow only one short supporting group within its own cell; measured native
 * typesetting still verifies the result. Existing unequal layouts stay intact. */
export function balanceEditorialFrames(manifest:DesignManifest,frames:DesignSpec["pages"][number]["frames"],artwork:NonNullable<DesignSpec["pages"][number]["artwork"]>,styles:DesignSpec["styles"]){
  if(!manifest.requirements?.asymmetric)return;
  const titleIds=new Set(manifest.blocks.filter(block=>(styles?.find(style=>style.blockId===block.id)?.role??block.role)==="title").map(block=>block.id));
  const supporting=frames.filter(frame=>!frame.blockIds.some(id=>titleIds.has(id))&&frame.blockIds.some(id=>manifest.blocks.find(block=>block.id===id)?.kind==="text"));
  const length=(frame:typeof frames[number])=>frame.blockIds.reduce((sum,id)=>sum+(manifest.blocks.find(block=>block.id===id)?.text.length||0),0);
  if(supporting.length<2||supporting.some(frame=>frame.width<.8)||Math.max(...supporting.map(f=>f.width))-Math.min(...supporting.map(f=>f.width))>=.06)return;
  const short=[...supporting].sort((a,b)=>length(a)-length(b))[0];if(length(short)>600)return;
  short.width-=.08;
  if(artwork[0]&&artwork[0].x+artwork[0].width/2<.5)short.x+=.08;
}

/** Heading-led reading units. The designer places these units freely; the
 * compiler preserves their paragraphs rather than orphaning a job/section. */
export function editorialGroups(manifest:DesignManifest){
  const groups:{id:string;page:number;blockIds:string[];label:string}[]=[];
  for(const page of manifest.pages){
    const blocks=manifest.blocks.filter(b=>b.page===page.number);
    const sizes=blocks.filter(b=>b.kind==="text"&&b.role==="body"&&b.fontSize>0).map(b=>b.fontSize).sort((a,b)=>a-b);
    const body=sizes[Math.floor(sizes.length/2)]||10;
    let group:typeof groups[number]|undefined;
    for(const block of blocks){
      const letters=block.text.replace(/[^\p{L}]/gu,"");
      const label=block.kind==="text"&&block.role!=="title"&&(block.role==="heading"&&block.fontSize>=body*1.08||block.fontSize>=body*1.15&&block.text.length<=160||letters.length>2&&letters===letters.toUpperCase()&&block.text.length<=100&&!/\d|[:@]/u.test(block.text));
      if(!group||label){group={id:`group:p${page.number}:${groups.length}`,page:page.number,blockIds:[],label:block.text.slice(0,100)};groups.push(group);}
      group.blockIds.push(block.id);
    }
  }
  return groups;
}

import type { ElementGraph, ElementChange, LocalAsset } from "./elements";
import type { PdfInfo } from "./engine";
import type { PdfRegion } from "./contracts";
import type { PdfWorker } from "./worker-client";
import { localOcr, pngBytes, renderLocalPage } from "./ocr";

type Box={x:number;y:number;width:number;height:number};
/** A new opaque region may only cover pixels already converted to tracked text. */
export function rasterRegionIsClear(data:Uint8ClampedArray,width:number,height:number,area:Box,paper:number[]){
  const left=Math.max(0,Math.floor(area.x)),top=Math.max(0,Math.floor(area.y)),right=Math.min(width,Math.ceil(area.x+area.width)),bottom=Math.min(height,Math.ceil(area.y+area.height));
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const at=(y*width+x)*4;if(data[at]!==paper[0]||data[at+1]!==paper[1]||data[at+2]!==paper[2]||data[at+3]!==255)return false;}
  return true;
}
/** Keep every non-background pixel in a local crop. No OCR tail or ink is discarded. */
export function rasterComponents(data:Uint8ClampedArray,width:number,height:number,background:number[],tile=16):Box[] {
  const cols=Math.ceil(width/tile),rows=Math.ceil(height/tile),ink=new Uint8Array(cols*rows),boxes:Box[]=[];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const at=(y*width+x)*4;
    if(data[at]!==background[0]||data[at+1]!==background[1]||data[at+2]!==background[2]||data[at+3]!==255)ink[Math.floor(y/tile)*cols+Math.floor(x/tile)]=1;
  }
  for(let start=0;start<ink.length;start++)if(ink[start]){
    const stack=[start];ink[start]=0;let left=cols,right=0,top=rows,bottom=0;
    while(stack.length){const at=stack.pop()!,x=at%cols,y=Math.floor(at/cols);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      for(const next of [x?at-1:-1,x+1<cols?at+1:-1,y?at-cols:-1,y+1<rows?at+cols:-1])if(next>=0&&ink[next]){ink[next]=0;stack.push(next);}
    }
    boxes.push({x:left*tile,y:top*tile,width:Math.min(width,(right+1)*tile)-left*tile,height:Math.min(height,(bottom+1)*tile)-top*tile});
    if(boxes.length>2000)throw new Error("DESIGN_RASTER_COMPLEX");
  }
  // Disjoint components can have overlapping bounding rectangles; merge before
  // cropping so no source artwork is duplicated in two different figures.
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i],b=boxes[j];
    if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y){
      const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);boxes[i]={x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};boxes.splice(j,1);i=-1;break;
    }
  }
  if(boxes.length>128){console.warn("vibepdf_raster_refusal",{reason:"fragmentation",count:boxes.length});throw new Error("DESIGN_RASTER_COMPLEX");}
  return boxes;
}

function paperColor(data:Uint8ClampedArray){
  const colors=new Map<number,number>();let best=0,count=0;
  for(let at=0;at<data.length;at+=256){const key=(data[at]<<16)|(data[at+1]<<8)|data[at+2],n=(colors.get(key)||0)+1;colors.set(key,n);if(n>count){best=key;count=n;}}
  return [best>>16,(best>>8)&255,best&255];
}

type ScanGrid = { xs: number[]; ys: number[]; radius: number };

function scanGrid(image: ImageData, paper: number[]): ScanGrid | undefined {
  const { width, height, data } = image;
  const ink = (x: number, y: number) => paper.some((value, channel) => Math.abs(value - data[(y * width + x) * 4 + channel]) > 55);
  function lines(length: number, scans: number, at: (along: number, across: number) => boolean) {
    const runs: { axis: number; from: number; to: number }[] = [];
    for (let axis = 0; axis < scans; axis++) {
      let start = -1;
      for (let along = 0; along <= length; along++) {
        if (along < length && at(along, axis)) { if (start < 0) start = along; continue; }
        if (start >= 0 && along - start >= length * .12) runs.push({ axis, from: start, to: along - 1 });
        start = -1;
      }
    }
    return runs;
  }
  const h = lines(width, height, ink), v = lines(height, width, (y,x) => ink(x,y));
  if (h.length < 3 || v.length < 3 || h.length > 200 || v.length > 200) return;
  const horizontal = h.reduce((a,b)=> b.to-b.from > a.to-a.from ? b : a);
  const vertical = v.reduce((a,b)=> b.to-b.from > a.to-a.from ? b : a);
  const radius = Math.max(4, Math.ceil(Math.max(width,height)*.0025));
  const group = (items: typeof h, baseline: typeof horizontal) => {
    const axes = items.filter(run=>Math.abs(run.from-baseline.from)<=radius && Math.abs(run.to-baseline.to)<=radius)
      .map(run=>run.axis).sort((a,b)=>a-b);
    const bands:number[][]=[];
    for (const axis of axes) {
      const last = bands.at(-1);
      if (last && axis-last.at(-1)!<=radius) last.push(axis); else bands.push([axis]);
    }
    return bands.map(band=>Math.round((band[0]+band.at(-1)!)/2));
  };
  const xs=group(v,vertical), ys=group(h,horizontal);
  if(xs.length<3||ys.length<3||xs.length*ys.length>400||
    Math.abs(xs[0]-horizontal.from)>radius||Math.abs(xs.at(-1)!-horizontal.to)>radius||
    Math.abs(ys[0]-vertical.from)>radius||Math.abs(ys.at(-1)!-vertical.to)>radius) return;
  return { xs, ys, radius };
}

function sameInk(a: Box, b: Box, margin: number) {
  return a.x - margin < b.x + b.width && a.x + a.width + margin > b.x &&
    a.y - margin < b.y + b.height && a.y + a.height + margin > b.y;
}

export function applyScanReview<T extends Box & { text: string }>(
  selected: readonly T[], reviewed: readonly T[], corrections: readonly (string | null)[], scale: number,
) {
  if (corrections.length !== reviewed.length) throw new Error("DESIGN_OCR_CORRECTION_UNSAFE");
  const edits = new Map(reviewed.map((word, index) => [word, corrections[index]]));
  const retained = reviewed.filter(word => edits.get(word) === null);
  const changed = new Set<T>();
  const words: T[] = [];
  for (const word of selected) {
    const replacement = edits.get(word);
    if (replacement === null) continue;
    const text = replacement?.trim() ?? word.text;
    const corrected = text !== word.text;
    // Crop padding and rounding can overlap a word explicitly preserved as pixels.
    if (!text || retained.some(original => sameInk(word, original, 2 / scale))) {
      if (corrected) throw new Error("DESIGN_OCR_CORRECTION_UNSAFE");
      continue;
    }
    const next = corrected ? { ...word, text } : word;
    if (corrected) changed.add(next);
    words.push(next);
  }
  return { words, changed, retained };
}

export type ScanReview = {
  page: number;
  image: string;
  words: { text: string; x: number; y: number; width: number; height: number }[];
  unrecovered: number;
};
export type ReviewScan = (review: ScanReview, signal?: AbortSignal) => Promise<(string | null)[] | "keep-page">;

export async function reconstructDesignPage(bytes:Uint8Array,info:PdfInfo,graph:ElementGraph,worker:PdfWorker,locale:"fr"|"en",signal?:AbortSignal,region?:PdfRegion,reviewScan?:ReviewScan){
  signal?.throwIfAborted();
  const page=graph.page,fr=locale==="fr";
  if(info.fields.length)throw new Error("DESIGN_FORMS_UNSUPPORTED");
  const ocr=graph.scanned||graph.incomplete||graph.elements.some(e=>e.invisible||e.kind==="unknown");
  const recognized=ocr?await localOcr(bytes,page,fr,{complete:true,signal,
    preprocess: reviewScan ? canvas => {
      const context = canvas.getContext("2d")!;
      const image = context.getImageData(0,0,canvas.width,canvas.height);
      const paper = paperColor(image.data), grid = scanGrid(image,paper);
      if (!grid) return false;
      const {xs,ys,radius}=grid;
      const stroke = radius*2+1;
      context.fillStyle=`rgb(${paper.join(",")})`;
      for (const x of xs) context.fillRect(x-radius,ys[0]-radius,stroke,ys.at(-1)!-ys[0]+stroke);
      for (const y of ys) context.fillRect(xs[0]-radius,y-radius,xs.at(-1)!-xs[0]+stroke,stroke);
      return true;
    } : undefined}):undefined;
  const words=recognized?.words||graph.elements.filter(e=>e.kind==="text"&&!e.invisible&&e.text?.trim()).map(e=>({...e,text:e.text!,fontSize:Math.max(3,e.fontSize||10),confidence:100}));
  let selected=words.filter(e=>!region||(e.x>=region.x&&e.y>=region.y&&e.x+e.width<=region.x+region.width&&e.y+e.height<=region.y+region.height));
  if(!selected.length&&region)throw new Error("OCR_EMPTY");
  if(selected.length>2000)throw new Error("DESIGN_CONTENT_LIMIT");
  const {canvas,scale}=await renderLocalPage(bytes,page);
  try {
    signal?.throwIfAborted();
    const ctx=canvas.getContext("2d")!,pixels=ctx.getImageData(0,0,canvas.width,canvas.height),paper=paperColor(pixels.data);
    const recognizedPixels=new Uint8Array(canvas.width*canvas.height);
    for(const word of words){const x=Math.max(0,Math.floor(word.x*scale)-1),right=Math.min(canvas.width,Math.ceil((word.x+word.width)*scale)+1),bottom=Math.min(canvas.height,Math.ceil((word.y+word.height)*scale)+1);for(let y=Math.max(0,Math.floor(word.y*scale)-1);y<bottom;y++)recognizedPixels.fill(1,y*canvas.width+x,y*canvas.width+right);}
    const deferred=new Set<number>();
    for(const [index,word]of selected.entries()){
      const x=Math.max(0,Math.floor(word.x*scale)),y=Math.max(0,Math.floor(word.y*scale)),right=Math.min(canvas.width,Math.ceil((word.x+word.width)*scale)),bottom=Math.min(canvas.height,Math.ceil((word.y+word.height)*scale));
      const samples:number[][]=[];
      for(let px=x-4;px<=right+4;px+=2)samples.push([px,y-4],[px,bottom+4]);
      for(let py=y;py<=bottom;py+=2)samples.push([x-4,py],[right+4,py]);
      // A textured/pictorial background cannot be safely inferred from a word
      // box. Preserve intertwined lines as source artwork.
      // Neighboring recognized letters are not evidence of a textured paper
      // background. Exclude them, but keep all other artwork in this check.
      const backgroundSamples=samples.map(([px,py])=>Math.max(0,Math.min(canvas.height-1,py))*canvas.width+Math.max(0,Math.min(canvas.width-1,px))).filter(at=>!recognizedPixels[at]);
      const uniform=backgroundSamples.length>=4?backgroundSamples.filter(at=>paper.every((c,i)=>Math.abs(pixels.data[at*4+i]-c)<=16)).length/backgroundSamples.length:0;
      if(uniform<.9)deferred.add((word as {line?:number}).line??index);
    }
    selected=selected.filter((word,index)=>!deferred.has((word as {line?:number}).line??index));
    if(region&&!selected.length)throw new Error("DESIGN_RASTER_COMPLEX");
    let correctedWords = new Set<(typeof selected)[number]>();
    let retainedWords: typeof selected = [];
    if (recognized && reviewScan) {
      const uncertain = selected.filter(word => word.confidence < 80 || /\d/u.test(word.text));
      const unrecovered = Math.max(0, recognized.uncertain.length - uncertain.filter(word => word.confidence < 80).length) + deferred.size;
      const corrections = await reviewScan({ page, image: canvas.toDataURL("image/png"), unrecovered,
        words: uncertain.map(word => ({ text: word.text, x: word.x * scale / canvas.width,
          y: word.y * scale / canvas.height, width: word.width * scale / canvas.width, height: word.height * scale / canvas.height })),
      }, signal);
      if (corrections === "keep-page") {
        selected = [];
      } else {
        const result = applyScanReview(selected, uncertain, corrections, scale);
        selected = result.words;
        correctedWords = result.changed;
        retainedWords = result.retained;
      }
    }
    const grid = recognized && reviewScan ? scanGrid(pixels,paper) : undefined;
    let rebuildGrid = false;
    const cellAt = (word: (typeof selected)[number]) => {
      if (!grid) return undefined;
      const cx=(word.x+word.width/2)*scale,cy=(word.y+word.height/2)*scale;
      const column=grid.xs.findIndex((x,index)=>cx>=x&&cx<grid.xs[index+1]);
      const row=grid.ys.findIndex((y,index)=>cy>=y&&cy<grid.ys[index+1]);
      return column<0||row<0?undefined:`${row}:${column}`;
    };
    if (grid && selected.some(word=>cellAt(word)!==undefined)) {
      const {xs,ys,radius}=grid;
      const left=Math.max(0,xs[0]-radius), right=Math.min(canvas.width,xs.at(-1)!+radius+1);
      const top=Math.max(0,ys[0]-radius), bottom=Math.min(canvas.height,ys.at(-1)!+radius+1);
      const approved = new Uint8Array(canvas.width*canvas.height);
      for(const word of selected.filter(word=>cellAt(word)!==undefined)) {
        const x=Math.max(left,Math.floor(word.x*scale)-1), end=Math.min(right,Math.ceil((word.x+word.width)*scale)+1);
        for(let y=Math.max(top,Math.floor(word.y*scale)-1);y<Math.min(bottom,Math.ceil((word.y+word.height)*scale)+1);y++) {
          if (end>x) approved.fill(1,y*canvas.width+x,y*canvas.width+end);
        }
      }
      const xLine = Array.from({length:right-left},(_,offset)=>xs.some(x=>Math.abs(x-left-offset)<=radius));
      const yLine = Array.from({length:bottom-top},(_,offset)=>ys.some(y=>Math.abs(y-top-offset)<=radius));
      const gridArea = { x: left / scale, y: top / scale, width: (right-left) / scale, height: (bottom-top) / scale };
      rebuildGrid = !retainedWords.some(word => sameInk(word,gridArea,2/scale));
      for(let y=top;y<bottom&&rebuildGrid;y++) for(let x=left;x<right;x++) {
        const index=y*canvas.width+x;
        if (!xLine[x-left] && !yLine[y-top] && !approved[index] && paper.some((channel,i)=>Math.abs(pixels.data[index*4+i]-channel)>22)) {
          rebuildGrid=false;
          break;
        }
      }
      if (rebuildGrid) {
        ctx.fillStyle=`rgb(${paper.join(",")})`;
        ctx.fillRect(left,top,right-left,bottom-top);
      } else {
        // Leave the whole checked table area in its original raster form.
        const overlapsTable = (word: (typeof selected)[number]) => sameInk(word,gridArea,2/scale);
        if (selected.some(word=>correctedWords.has(word)&&overlapsTable(word))) throw new Error("DESIGN_OCR_CORRECTION_UNSAFE");
        selected=selected.filter(word=>!overlapsTable(word));
      }
    }
    for(const word of selected){
      const x=Math.max(0,Math.floor(word.x*scale)-1),y=Math.max(0,Math.floor(word.y*scale)-1),right=Math.min(canvas.width,Math.ceil((word.x+word.width)*scale)+1),bottom=Math.min(canvas.height,Math.ceil((word.y+word.height)*scale)+1);
      ctx.fillStyle=`rgb(${paper.join(",")})`;ctx.fillRect(x,y,right-x,bottom-y);
    }
    if(region&&!rasterRegionIsClear(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{x:region.x*scale,y:region.y*scale,width:region.width*scale,height:region.height*scale},paper))throw new Error("DESIGN_RASTER_COMPLEX");
    const assets:LocalAsset[]=[],changes:ElementChange[]=[];
    if (grid && rebuildGrid) {
      const {xs,ys}=grid;
      for(const x of xs) changes.push({action:"add",kind:"line",x:x/scale,y:ys[0]/scale,width:0,height:(ys.at(-1)!-ys[0])/scale,stroke:"#171820",strokeWidth:.7});
      for(const y of ys) changes.push({action:"add",kind:"line",x:xs[0]/scale,y:y/scale,width:(xs.at(-1)!-xs[0])/scale,height:0,stroke:"#171820",strokeWidth:.7});
    }
    let result;
    if(region) result=await worker.rebuild(bytes,page,await pngBytes(canvas));
    else {
      const cleaned=ctx.getImageData(0,0,canvas.width,canvas.height);
      const regions=selected.length?rasterComponents(cleaned.data,canvas.width,canvas.height,paper):[{x:0,y:0,width:canvas.width,height:canvas.height}];
      for(const [index,box]of regions.entries()){
        const crop=document.createElement("canvas");crop.width=box.width;crop.height=box.height;
        try {const context=crop.getContext("2d")!;context.drawImage(canvas,box.x,box.y,box.width,box.height,0,0,box.width,box.height);
          const asset:LocalAsset={id:`design-source-${page}-${index}`,name:"Local source artwork",width:box.width,height:box.height,rgba:new Uint8Array(context.getImageData(0,0,box.width,box.height).data),png:await pngBytes(crop)};
          const x=box.x/scale, y=box.y/scale;
          const dimensions=info.pages[page-1];
          const width=Math.min(box.width/scale,dimensions.width-x), height=Math.min(box.height/scale,dimensions.height-y);
          if (width<=0 || height<=0) throw new Error("DESIGN_RASTER_COMPLEX");
          assets.push(asset);changes.push({action:"add",kind:"image",assetId:asset.id,x,y,width,height});
        }finally{crop.width=0;crop.height=0;}
      }
      result=await worker.blankPage(bytes,page);
    }
    let text=selected;
    if(recognized){
      const lines=new Map<string,typeof selected>();
      for(const [index,word]of selected.entries()){const key=`${(word as {line?:number}).line??index}:${rebuildGrid ? cellAt(word) ?? "-" : "-"}`;lines.set(key,[...(lines.get(key)||[]),word]);}
      text=[...lines.values()].map(line=>{
        const x=Math.min(...line.map(w=>w.x)),y=Math.min(...line.map(w=>w.y)),width=Math.max(...line.map(w=>w.x+w.width))-x,height=Math.max(...line.map(w=>w.y+w.height))-y,text=line.map(w=>w.text).join(" ");
        ctx.font='100px "VibePdfOcr"';const unit=ctx.measureText(text).width/100;
        return {...line[0],x,y,width,height,text,fontSize:Math.max(3,Math.min(height*.85,width/Math.max(.01,unit)*.96))};
      });
    }
    changes.push(...text.map(word=>({action:"add" as const,kind:"text" as const,x:word.x,y:word.y,width:Math.min(info.pages[page-1].width-word.x,Math.max(word.width,word.fontSize*word.text.length)),height:Math.min(info.pages[page-1].height-word.y,Math.max(word.height,word.fontSize*1.4)),text:word.text,fontSize:word.fontSize,font:"sans" as const,fill:"#171820"})));
    for(let offset=0;offset<changes.length;offset+=200){signal?.throwIfAborted();const current=await worker.elements(result.bytes,page);result=await worker.apply(result.bytes,[{type:"edit_elements",page,revision:current.revision,changes:changes.slice(offset,offset+200)}],undefined,assets);}
    const uncertain=recognized?.uncertain.length||0;
    const tinyFragments=assets.filter(asset=>asset.width/scale<=16&&asset.height/scale<=24).length;
    const warning=fr?`Page ${page} reconstruite localement : les zones graphiques conservées deviennent des images ; le texte ${ocr?"reconnu par OCR":"extrait"} devient éditable en police Noto. Les liens et annotations perdent leur interactivité. Ce traitement n’est pas un caviardage sécurisé.${uncertain?` ${uncertain} mot(s) OCR incertain(s) : comparez l’aperçu à l’original.`:""}`:`Page ${page} rebuilt locally: preserved artwork becomes images; ${ocr?"OCR-recognized":"extracted"} text becomes editable in Noto. Links and annotations lose interactivity. This is not secure redaction.${uncertain?` ${uncertain} uncertain OCR word(s): compare the preview with the original.`:""}`;
    const retained=deferred.size?(fr?` ${deferred.size} ligne(s) trop imbriquée(s) conservée(s) dans les images source ; leur texte reste non éditable.`:` ${deferred.size} intertwined line(s) retained in source images; their text remains non-editable.`):"";
    const fragments=tinyFragments?(fr?` ${tinyFragments} petit(s) fragment(s) source non reconnu(s) restent des images : leur placement doit être vérifié dans l’aperçu.`:` ${tinyFragments} small unrecognized source fragment(s) remain images: check their placement in the preview.`):"";
    const table = grid ? rebuildGrid ? (fr?" Tableau simple reconstruit en cellules éditables.":" Simple table reconstructed with editable cells.")
      : (fr?" La grille et les valeurs du tableau ont été conservées en image.":" The table grid and its values were preserved as an image.") : "";
    return {...result,warning:warning+retained+fragments+table+(!selected.length?(fr?" Aucun texte converti : cette page reste une image, sans couche de texte éditable.":" No text was converted: this page remains an image, without an editable text layer."):"")};
  }finally{canvas.width=0;canvas.height=0;}
}

import type { PdfElement } from "./elements";

const controls=/[\x00-\x08\x0b\x0c\x0e-\x1f]/u;
const compact=(s:string)=>s.normalize("NFC").replace(/\s+/gu,"");
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");

/** Letter tracking in all-caps headings is not a word separator. Infer only
 * whitespace from glyph gaps; all non-whitespace characters stay identical. */
export function readingLineText(line:PdfElement[],fallback:string){
  const tokens=fallback.trim().split(/\s+/u);
  if(line.length<5||tokens.filter(t=>[...t].length===1).length/tokens.length<.6||line.some(e=>!/^[\p{Lu}\p{N}&/.:+-]$/u.test(e.text||"")))return fallback;
  const gaps=line.slice(1).map((e,i)=>e.x-line[i].x-line[i].width);
  if(gaps.some(g=>g<-.5)||line.some((e,i)=>i>0&&Math.abs(e.y-line[i-1].y)>(e.fontSize||12)*.4))return fallback;
  const ordered=gaps.filter(g=>g>=0).sort((a,b)=>a-b);if(!ordered.length)return fallback;
  const baseline=ordered[Math.floor((ordered.length-1)/2)],size=Math.max(...line.map(e=>e.fontSize||12));
  const threshold=Math.max(baseline*1.4,baseline+size*.16);
  const text=line.map((e,i)=>(i&&gaps[i-1]>threshold?" ":"")+e.text).join("");
  return compact(text)===compact(fallback)?text:fallback;
}

/** Cross-check malformed native ToUnicode glyphs against an independent parser.
 * Only exact surrounding text + matching page geometry can authorize a repair.
 */
export async function reconcileText(bytes:Uint8Array,number:number,elements:PdfElement[]) {
  if(!elements.some(e=>e.kind==="text"&&controls.test(e.text||""))) return elements;
  const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
  if(typeof window!=="undefined" || typeof self!=="undefined"&&typeof location!=="undefined") pdfjs.GlobalWorkerOptions.workerSrc=new URL("/vibepdf/vendor/pdf.worker.min.mjs",location.href).href;
  const pdf=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:true}).promise;
  try {
    const page=await pdf.getPage(number),viewport=page.getViewport({scale:1}),content=await page.getTextContent();
    const replacements=new Map<string,string>();
    for(const item of content.items) {
      if(!("str"in item)||!item.str) continue;
      const m=pdfjs.Util.transform(viewport.transform,item.transform),length=Math.hypot(m[0],m[1]);
      if(!length) continue;
      const ux=m[0]/length,uy=m[1]/length,vx=m[2]/length,vy=m[3]/length;
      const corners=[0,item.width].flatMap(w=>[-item.height*.3,item.height].map(h=>({x:m[4]+ux*w+vx*h,y:m[5]+uy*w+vy*h})));
      const left=Math.min(...corners.map(p=>p.x))-.5,right=Math.max(...corners.map(p=>p.x))+.5,top=Math.min(...corners.map(p=>p.y))-.5,bottom=Math.max(...corners.map(p=>p.y))+.5;
      const line=elements.filter(e=>e.kind==="text"&&e.text&&e.x>=left&&e.x+e.width<=right&&e.y+e.height/2>=top&&e.y+e.height/2<=bottom).sort((a,b)=>a.order-b.order);
      const raw=compact(line.map(e=>e.text).join(""));
      if(!controls.test(raw)) continue;
      const parts=raw.split(/[\x00-\x08\x0b\x0c\x0e-\x1f]/u);
      if(parts.length>9) continue;
      const match=new RegExp(`^${parts.map(escape).join("(.{0,8})")}$`,"u").exec(compact(item.str));
      if(!match) continue;
      const found=match.slice(1);let at=0;
      for(const e of line) if(controls.test(e.text!)) replacements.set(e.id,e.text!.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/gu,()=>found[at++]));
    }
    return elements.map(e=>replacements.has(e.id)?{...e,text:replacements.get(e.id)!}:e);
  } finally {await pdf.destroy();}
}

/** Recover real word spaces from PDF.js rather than treating letter spacing as spaces.
 * Exact non-whitespace text equality and one-to-one object coverage are mandatory.
 */
export async function designReadingLines(bytes:Uint8Array,number:number,elements:PdfElement[]) {
  const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
  if(typeof window!=="undefined" || typeof self!=="undefined"&&typeof location!=="undefined")pdfjs.GlobalWorkerOptions.workerSrc=new URL("/vibepdf/vendor/pdf.worker.min.mjs",location.href).href;
  const pdf=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:true}).promise;
  try {
    const page=await pdf.getPage(number),viewport=page.getViewport({scale:1}),content=await page.getTextContent();
    const operators=await page.getOperatorList();
    const clipped=operators.fnArray.some(op=>op===pdfjs.OPS.clip||op===pdfjs.OPS.eoClip);
    const reading:{text:string;ids:string[]}[]=[],used=new Set<string>();
    for(const item of content.items) {
      if(!("str"in item)||!item.str.trim())continue;
      const m=pdfjs.Util.transform(viewport.transform,item.transform),length=Math.hypot(m[0],m[1]);if(!length)continue;
      const ux=m[0]/length,uy=m[1]/length,vx=m[2]/length,vy=m[3]/length;
      const corners=[0,item.width].flatMap(w=>[-item.height*.3,item.height].map(h=>({x:m[4]+ux*w+vx*h,y:m[5]+uy*w+vy*h})));
      const left=Math.min(...corners.map(p=>p.x))-.5,right=Math.max(...corners.map(p=>p.x))+.5,top=Math.min(...corners.map(p=>p.y))-.5,bottom=Math.max(...corners.map(p=>p.y))+.5;
      const line=elements.filter(e=>e.kind==="text"&&!used.has(e.id)&&e.text?.trim()&&e.x>=left&&e.x+e.width<=right&&e.y+e.height/2>=top&&e.y+e.height/2<=bottom).sort((a,b)=>a.order-b.order);
      if(!line.length||compact(line.map(e=>e.text).join(""))!==compact(item.str))continue;
      const ids=line.map(e=>e.id);ids.forEach(id=>used.add(id));reading.push({text:readingLineText(line,item.str),ids});
    }
    return {reading,clipped};
  } finally {await pdf.destroy();}
}

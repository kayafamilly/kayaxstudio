import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } from "pdf-lib";
import { init, type WrappedPdfiumModule } from "@embedpdf/pdfium";
import { inspectPdf } from "./engine";
import { editElementsSchema, type ElementGraph, type PdfElement, type ElementEdit, type ElementChange, type LocalAsset } from "./elements";
import { MAX_PDF_BYTES } from "./contracts";
import { designManifestSchema, designSpecSchema, type DesignManifest, type DesignSpec, type DesignDiagnostic } from "./design-contracts";
import { layoutDesign, repairDesignLayout, compactText, type DesignMetrics } from "./design-layout";
import { reconcileText, designReadingLines } from "./text-extraction";
import { restoreDesignResources } from "./design-resources";
import { replaceableBackgroundIds } from "./design-backgrounds";
import { compileDesignFlow } from "./design-flow";

const heap = (api: WrappedPdfiumModule) => (api.pdfium as typeof api.pdfium & { HEAPU8: Uint8Array }).HEAPU8;
type Matrix = [number, number, number, number, number, number];
const identity: Matrix = [1,0,0,1,0,0];
const point = (m: Matrix, x: number, y: number) => ({ x:m[0]*x+m[2]*y+m[4], y:m[1]*x+m[3]*y+m[5] });
function rectangle(m: Matrix, x: number, y: number, width: number, height: number) {
  const corners = [point(m,x,y),point(m,x+width,y),point(m,x,y+height),point(m,x+width,y+height)];
  const left=Math.min(...corners.map(p=>p.x)),top=Math.min(...corners.map(p=>p.y));
  return {x:left,y:top,width:Math.max(...corners.map(p=>p.x))-left,height:Math.max(...corners.map(p=>p.y))-top};
}
function multiply(a: Matrix,b: Matrix): Matrix { return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]; }
function inverse(m: Matrix): Matrix { const d=m[0]*m[3]-m[1]*m[2]; if(Math.abs(d)<1e-9) throw new Error("RECONSTRUCTION_REQUIRED"); return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d]; }
let modulePromise: Promise<WrappedPdfiumModule> | null = null;
export function nativeModule(wasmBinary?: Uint8Array) {
  if (!modulePromise) modulePromise = init(wasmBinary ? { wasmBinary } : { locateFile: () => new URL("/vibepdf/vendor/pdfium.wasm", globalThis.location.href).href }).then(module => { module.PDFiumExt_Init(); return module; }).catch(error => { modulePromise=null; throw error; });
  return modulePromise;
}
export async function revisionOf(bytes: Uint8Array) { const hash=await crypto.subtle.digest("SHA-256",new Uint8Array(bytes)); return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join(""); }
/** Validate the original revision before applying distinct pages as one atomic result. */
export async function applyElementBatch(bytes: Uint8Array, operations: ElementEdit[], assets: LocalAsset[] = []) {
  const revision = await revisionOf(bytes);
  if (!operations.length || operations.length > 12 || new Set(operations.map(op => op.page)).size !== operations.length) throw new Error("INVALID_INPUT");
  for (const op of operations) if (editElementsSchema.parse(op).revision !== revision) throw new Error("STALE_DOCUMENT");
  let state = { bytes, info: await inspectPdf(bytes), checks: [] as string[] };
  for (const op of operations) {
    const next = await editElements(state.bytes, { ...op, revision: await revisionOf(state.bytes) }, assets);
    state = { ...next, checks: [...state.checks, ...next.checks] };
  }
  return state;
}
const fontData = new Map<string, Promise<Uint8Array>>();
function fontBytes(family: string) {
  const name = family === "serif" ? "NotoSerif-Regular.ttf" : "NotoSans-Regular.ttf";
  if(!fontData.has(name)) fontData.set(name,fetch(`/vibepdf/vendor/resources/${name}`).then(async r=>{if(!r.ok)throw new Error("FONT_UNAVAILABLE");return new Uint8Array(await r.arrayBuffer());}));
  return fontData.get(name)!;
}
export function setNativeFontForTests(family: string, bytes: Uint8Array) { fontData.set(family==="serif"?"NotoSerif-Regular.ttf":"NotoSans-Regular.ttf",Promise.resolve(bytes)); }

async function withPage<T>(bytes: Uint8Array, number: number, callback: (ctx: NativePage) => Promise<T> | T) {
  if(!bytes.length || bytes.length>MAX_PDF_BYTES)throw new Error("PDF_SIZE");
  const api=await nativeModule(); const mem=api.pdfium.wasmExports;
  const data=mem.malloc(bytes.length); heap(api).set(bytes,data);
  let doc=0,page=0;let context:NativePage|undefined;
  try {
    doc=api.FPDF_LoadMemDocument(data,bytes.length,""); if(!doc)throw new Error("INVALID_PDF");
    if(number<1||number>api.FPDF_GetPageCount(doc))throw new Error("PAGE_OUT_OF_RANGE");
    page=api.FPDF_LoadPage(doc,number-1); if(!page)throw new Error("INVALID_PDF");
    context=new NativePage(api,doc,page,number);return await callback(context);
  } finally { if(page)api.FPDF_ClosePage(page); context?.dispose(); if(doc)api.FPDF_CloseDocument(doc); mem.free(data); }
}

class NativePage {
  readonly toVisible: Matrix;
  readonly toRaw: Matrix;
  readonly width: number;
  readonly height: number;
  private readonly fonts = new Map<string,{font:number;data:number}>();
  readonly objects = new Map<string,{obj:number;parent:number;world:Matrix;element:PdfElement}>();
  incomplete = false;
  constructor(readonly api:WrappedPdfiumModule,readonly doc:number,readonly page:number,readonly number:number) {
    const p=this.alloc(32);
    try {
      let x=0,y=0,w=api.FPDF_GetPageWidthF(page),h=api.FPDF_GetPageHeightF(page);
      const hasMedia=api.FPDFPage_GetMediaBox(page,p+16,p+20,p+24,p+28);
      if(hasMedia){x=this.float(p+16);y=this.float(p+20);w=this.float(p+24)-x;h=this.float(p+28)-y;}
      if(api.FPDFPage_GetCropBox(page,p,p+4,p+8,p+12)){const l=Math.max(x,this.float(p)),b=Math.max(y,this.float(p+4)),r=Math.min(x+w,this.float(p+8)),t=Math.min(y+h,this.float(p+12));if(r>l&&t>b){x=l;y=b;w=r-l;h=t-b;}}
      const rotation=api.FPDFPage_GetRotation(page)%4;
      this.width=rotation%2?h:w;this.height=rotation%2?w:h;
      this.toVisible=rotation===1?[0,1,1,0,-y,-x]:rotation===2?[-1,0,0,1,x+w,-y]:rotation===3?[0,-1,-1,0,y+h,x+w]:[1,0,0,-1,-x,y+h];
      this.toRaw=inverse(this.toVisible);
    }finally{this.free(p);}
  }
  async font(family:string){
    const key=family==="serif"?"serif":"sans",cached=this.fonts.get(key);if(cached)return cached.font;
    const bytes=await fontBytes(key),data=this.alloc(bytes.length);heap(this.api).set(bytes,data);
    const font=this.api.FPDFText_LoadFont(this.doc,data,bytes.length,2,true);if(!font){this.free(data);throw new Error("FONT_UNAVAILABLE");}
    this.fonts.set(key,{font,data});return font;
  }
  dispose(){for(const {font,data} of this.fonts.values()){this.api.FPDFFont_Close(font);this.free(data);}this.fonts.clear();}
  alloc(n:number){return this.api.pdfium.wasmExports.malloc(n);}
  free(p:number){this.api.pdfium.wasmExports.free(p);}
  float(p:number){return this.api.pdfium.getValue(p,"float");}
  bounds(obj:number,world:Matrix){const p=this.alloc(16);try{if(!this.api.FPDFPageObj_GetBounds(obj,p,p+4,p+8,p+12))throw new Error("RECONSTRUCTION_REQUIRED");const [l,b,r,t]=[0,4,8,12].map(n=>this.float(p+n));const m=multiply(this.toVisible,world);const pts=[point(m,l,b),point(m,l,t),point(m,r,b),point(m,r,t)];const x=Math.min(...pts.map(p=>p.x)),y=Math.min(...pts.map(p=>p.y));return{x,y,width:Math.max(...pts.map(p=>p.x))-x,height:Math.max(...pts.map(p=>p.y))-y};}finally{this.free(p);}}
  matrix(obj:number):Matrix{const p=this.alloc(24);try{if(!this.api.FPDFPageObj_GetMatrix(obj,p))throw new Error("RECONSTRUCTION_REQUIRED");return [0,4,8,12,16,20].map(n=>this.float(p+n)) as Matrix;}finally{this.free(p);}}
  color(obj:number,stroke=false){const p=this.alloc(16);try{const ok=stroke?this.api.FPDFPageObj_GetStrokeColor(obj,p,p+4,p+8,p+12):this.api.FPDFPageObj_GetFillColor(obj,p,p+4,p+8,p+12);if(!ok)return{};const c=[0,4,8,12].map(n=>this.api.pdfium.getValue(p+n,"i32"));return{color:`#${c.slice(0,3).map(v=>v.toString(16).padStart(2,"0")).join("")}`,opacity:c[3]/255};}finally{this.free(p);}}
  isSolidRectangle(obj: number) {
    const count = this.api.FPDFPath_CountSegments(obj);
    if (![4,5,17,18].includes(count)) return false;
    const data = this.alloc(8);
    try {
      if (!this.api.FPDFPath_GetDrawMode(obj, data, data + 4)
        || !this.api.pdfium.getValue(data, "i32") || this.api.pdfium.getValue(data + 4, "i32")) return false;
      const vertices: {x:number;y:number;type:number}[] = [];
      const matrix = multiply(this.toVisible, this.matrix(obj));
      for (let i = 0; i < count; i++) {
        const segment = this.api.FPDFPath_GetPathSegment(obj, i);
        if (!segment || !this.api.FPDFPathSegment_GetPoint(segment, data, data + 4)) return false;
        const type = this.api.FPDFPathSegment_GetType(segment);
        if (i === 0 ? type !== 2 : type !== 0 && (count < 17 || type !== 1)) return false;
        vertices.push({...point(matrix, this.float(data), this.float(data + 4)),type});
      }
      const same = (a: number, b: number) => Math.abs(a - b) < .01;
      if (count >= 17) {
        const left = Math.min(...vertices.map(p=>p.x)), right = Math.max(...vertices.map(p=>p.x));
        const top = Math.min(...vertices.map(p=>p.y)), bottom = Math.max(...vertices.map(p=>p.y));
        const corner = Math.min(right-left,bottom-top) * .36;
        const first = vertices[0], last = vertices.at(-1)!;
        const lines = vertices.slice(1).flatMap((end,index) => end.type !== 0 ? [] : [{ start: vertices[index], end }])
          .filter(line => !same(line.start.x,line.end.x) || !same(line.start.y,line.end.y));
        const edges = [left,right].filter(x=>lines.some(line=>same(line.start.x,x)&&same(line.end.x,x)))
          .length + [top,bottom].filter(y=>lines.some(line=>same(line.start.y,y)&&same(line.end.y,y))).length;
        return corner > 0 && same(first.x,last.x) && same(first.y,last.y) && edges === 4 && lines.length === 4
          && vertices.filter(p=>p.type===1).length===12
          && vertices.every(p=>Math.min(p.x-left,right-p.x)<=corner && Math.min(p.y-top,bottom-p.y)<=corner);
      }
      if (count === 5) {
        const end = vertices.pop()!;
        if (!same(end.x, vertices[0].x) || !same(end.y, vertices[0].y)) return false;
      }
      const [a,b,c,d] = vertices;
      const horizontal = same(a.y,b.y) && same(b.x,c.x) && same(c.y,d.y) && same(d.x,a.x);
      const vertical = same(a.x,b.x) && same(b.y,c.y) && same(c.x,d.x) && same(d.y,a.y);
      return (horizontal || vertical) && !same(a.x,c.x) && !same(a.y,c.y);
    } finally { this.free(data); }
  }
  text(obj:number,textPage:number){if(!textPage){this.incomplete=true;return"";}const n=this.api.FPDFTextObj_GetText(obj,textPage,0,0);if(n>20002)this.incomplete=true;if(n<2||n>20002)return"";const p=this.alloc(n);try{this.api.FPDFTextObj_GetText(obj,textPage,p,n);return this.api.pdfium.UTF16ToString(p);}finally{this.free(p);}}
  inventory(){
    const textPage=this.api.FPDFText_LoadPage(this.page);let count=0;
    const visit=(parent:number,world:Matrix,prefix:string,depth:number)=>{
      const n=parent?this.api.FPDFFormObj_CountObjects(parent):this.api.FPDFPage_CountObjects(this.page);
      for(let i=0;i<n&&count<20000;i++){
        const obj=parent?this.api.FPDFFormObj_GetObject(parent,i):this.api.FPDFPage_GetObject(this.page,i);if(!obj){this.incomplete=true;continue;}
        const id=`p${this.number}:${prefix}${i}`,type=this.api.FPDFPageObj_GetType(obj);const kind=type===1?"text":type===2?"path":type===3?"image":type===5?"group":"unknown";
        let bounds;try{bounds=this.bounds(obj,world);}catch{this.incomplete=true;continue;}
        const clipped=kind!=="group"&&(bounds.x<-1||bounds.y<-1||bounds.x+bounds.width>this.width+1||bounds.y+bounds.height>this.height+1);
        if(clipped)this.incomplete=true;
        const fill=this.color(obj),stroke=this.color(obj,true);
        let fontSize:number|undefined;if(kind==="text"){const p=this.alloc(4);try{if(this.api.FPDFTextObj_GetFontSize(obj,p)){const m=multiply(world,this.matrix(obj));fontSize=this.float(p)*Math.hypot(m[2],m[3]);}}finally{this.free(p);}}
        const ocrGroup=this.group(obj),rawOcr=ocrGroup?.startsWith("vibepdf-ocr:raw:"),ocrBox=ocrGroup?.startsWith("vibepdf-ocr:")?ocrGroup.slice(rawOcr?16:12).split(":").map(Number):undefined;
        const invisible=kind==="text"&&([3,7].includes(this.api.FPDFTextObj_GetTextRenderMode(obj))||(fill.opacity===0&&Boolean(ocrGroup?.startsWith("vibepdf-ocr"))));
        if(invisible&&ocrBox?.length===4&&ocrBox.every(Number.isFinite)){const[x,y,width,height]=ocrBox;if(width>0&&height>0)bounds=rawOcr?rectangle(multiply(this.toVisible,world),x,y,width,height):{x,y,width,height};}
        const element:PdfElement={id,kind,...(invisible?{invisible:true}:{}),...bounds,order:count++,editable:kind!=="unknown"&&!parent&&!invisible,...(kind==="text"?{text:this.text(obj,textPage),fontSize}:{}),...(fill.color?{fill:fill.color,opacity:fill.opacity}:{}),...(stroke.color?{stroke:stroke.color}:{}),...(this.group(obj)?{group:this.group(obj)}:parent?{group:`p${this.number}:${prefix.slice(0,-1)}`}:{})};
        if(clipped){element.clipped=true;element.editable=false;}
        if(kind==="path" && !parent && !clipped && fill.opacity === 1 && bounds.width >= this.width * .18
          && bounds.height >= this.height * .025 && this.isSolidRectangle(obj)) element.solidRectangle = true;
        this.objects.set(id,{obj,parent,world,element});
        if(kind==="group") {if(depth<8)visit(obj,multiply(world,this.matrix(obj)),`${prefix}${i}.`,depth+1);else this.incomplete=true;}
      }
      if(count>=20000)this.incomplete=true;
    };
    try{visit(0,identity,"",0);}finally{if(textPage)this.api.FPDFText_ClosePage(textPage);}
    return [...this.objects.values()].map(o=>o.element);
  }
  group(obj:number){
    const p=this.alloc(256),out=this.alloc(4);
    try { for(let i=0;i<this.api.FPDFPageObj_CountMarks(obj);i++){const mark=this.api.FPDFPageObj_GetMark(obj,i);if(this.api.FPDFPageObjMark_GetName(mark,p,256,out)){const name=this.api.pdfium.UTF16ToString(p);if(name.startsWith("VibePDFGroup_"))return name.slice(13);}} } finally {this.free(p);this.free(out);}return undefined;
  }
  setGroup(obj:number,group:string){
    const p=this.alloc(256),out=this.alloc(4);try{for(let i=this.api.FPDFPageObj_CountMarks(obj)-1;i>=0;i--){const mark=this.api.FPDFPageObj_GetMark(obj,i);if(this.api.FPDFPageObjMark_GetName(mark,p,256,out)&&this.api.pdfium.UTF16ToString(p).startsWith("VibePDFGroup_"))this.api.FPDFPageObj_RemoveMark(obj,mark);}if(!this.api.FPDFPageObj_AddMark(obj,`VibePDFGroup_${group}`))throw new Error("VERIFICATION_FAILED");}finally{this.free(p);this.free(out);}
  }
  async duplicate(target:{obj:number;world:Matrix;element:PdfElement},bytes:Uint8Array,c:ElementChange,sourcePage=this.number){
    await withPage(bytes,sourcePage,src=>{
      const index=this.api.FPDF_GetPageCount(this.doc);
      if(!this.api.FPDF_ImportPages(this.doc,src.doc,String(sourcePage),index))throw new Error("RECONSTRUCTION_REQUIRED");
      const page=this.api.FPDF_LoadPage(this.doc,index);let obj=0,parent=0;
      try{
        const path=target.element.id.split(":")[1].split(".").map(Number);
        for(const i of path){parent=obj;obj=parent?this.api.FPDFFormObj_GetObject(parent,i):this.api.FPDFPage_GetObject(page,i);}
        if(!obj||!(parent?this.api.FPDFFormObj_RemoveObject(parent,obj):this.api.FPDFPage_RemoveObject(page,obj)))throw new Error("RECONSTRUCTION_REQUIRED");
        this.api.FPDFPageObj_Transform(obj,...multiply(multiply(this.toRaw,src.toVisible),target.world));
        if(c.group)this.setGroup(obj,c.group);
        this.api.FPDFPage_InsertObject(this.page,obj);
        this.transform({obj,world:identity,element:target.element},c);
      }finally{if(page)this.api.FPDF_ClosePage(page);this.api.FPDFPage_Delete(this.doc,index);}
    });
  }
  remove(target:{obj:number;parent:number}){const ok=target.parent?this.api.FPDFFormObj_RemoveObject(target.parent,target.obj):this.api.FPDFPage_RemoveObject(this.page,target.obj);if(!ok)throw new Error("RECONSTRUCTION_REQUIRED");this.api.FPDFPageObj_Destroy(target.obj);}
  style(obj:number,c:ElementChange){const set=(hex:string,stroke:boolean)=>{const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));const alpha=Math.round((c.opacity??1)*255);const ok=stroke?this.api.FPDFPageObj_SetStrokeColor(obj,rgb[0],rgb[1],rgb[2],alpha):this.api.FPDFPageObj_SetFillColor(obj,rgb[0],rgb[1],rgb[2],alpha);if(!ok)throw new Error("RECONSTRUCTION_REQUIRED");};if(c.fill)set(c.fill,false);if(c.stroke)set(c.stroke,true);if(c.strokeWidth!==undefined)this.api.FPDFPageObj_SetStrokeWidth(obj,c.strokeWidth);}
  transform(target:{obj:number;world:Matrix;element:PdfElement},c:ElementChange){const b=target.element;const x=c.x??b.x,y=c.y??b.y,w=c.width??b.width,h=c.height??b.height; if(x<0||y<0||x+w>this.width+0.1||y+h>this.height+0.1)throw new Error("ELEMENT_OUT_OF_BOUNDS");const sx=b.width>0?w/b.width:1,sy=b.height>0?h/b.height:1;const visual:Matrix=[sx,0,0,sy,x-b.x*sx,y-b.y*sy];const parentVisible=multiply(this.toVisible,target.world);const m=multiply(inverse(parentVisible),multiply(visual,parentVisible));this.api.FPDFPageObj_Transform(target.obj,...m);}
  async add(c:ElementChange,assets:LocalAsset[]){
    if(c.x===undefined||c.y===undefined)throw new Error("INVALID_INPUT");
    const x=c.x,y=c.y,w=c.width??100,h=c.height??40; if(x<0||y<0||x+w>this.width+0.1||y+h>this.height+0.1)throw new Error("ELEMENT_OUT_OF_BOUNDS");
    // Store OCR retouch boxes in raw page coordinates so rotation/crop cannot move the target.
    if(c.group?.startsWith("vibepdf-ocr:")&&!c.group.startsWith("vibepdf-ocr:raw:")) {
      const box=c.group.slice(12).split(":").map(Number);
      if(box.length===4&&box.every(Number.isFinite)) {
        const raw=rectangle(this.toRaw,box[0],box[1],box[2],box[3]);
        c={...c,group:`vibepdf-ocr:raw:${[raw.x,raw.y,raw.width,raw.height].map(n=>n.toFixed(2)).join(":")}`};
      }
    }
    if(c.points?.some(p=>p.x<0||p.y<0||p.x>w+0.01||p.y>h+0.01))throw new Error("ELEMENT_OUT_OF_BOUNDS");
    let obj=0;
    if(c.kind==="text"){
      if(!c.text?.trim())throw new Error("INVALID_INPUT");const size=c.fontSize??12,font=await this.font(c.font??"sans");
      const pending: number[] = [];
      try{
        const lines=c.text.split(/\r?\n/);
        for(let i=0;i<lines.length;i++){
          if(!lines[i])continue;obj=this.api.FPDFPageObj_CreateTextObj(this.doc,font,size);if(!obj)throw new Error("INVALID_INPUT");
          const text=this.alloc((lines[i].length+1)*2);try{this.api.pdfium.stringToUTF16(lines[i],text,(lines[i].length+1)*2);if(!this.api.FPDFText_SetText(obj,text))throw new Error("UNSUPPORTED_CHARACTERS");}finally{this.free(text);}
          const pos=point(this.toRaw,x,y+size+i*size*1.25);const m=this.toRaw;this.api.FPDFPageObj_Transform(obj,m[0],m[1],-m[2],-m[3],pos.x,pos.y);this.style(obj,{fill:c.fill??"#171820",...c});
          const initial=this.bounds(obj,identity),dx=x-initial.x,dy=y+i*size*1.25-initial.y;this.api.FPDFPageObj_Transform(obj,1,0,0,1,this.toRaw[0]*dx+this.toRaw[2]*dy,this.toRaw[1]*dx+this.toRaw[3]*dy);
          pending.push(obj);obj=0;
        }
        // Fit the whole block uniformly inside its declared box, preserving glyph proportions.
        const boxes=pending.map(textObj=>this.bounds(textObj,identity));
        const blockWidth=Math.max(0,...boxes.map(b=>b.x+b.width-x)),blockHeight=Math.max(0,...boxes.map(b=>b.y+b.height-y));
        const factor=Math.min(1,w/Math.max(.001,blockWidth),h/Math.max(.001,blockHeight));
        if(size*factor<3)throw new Error("TEXT_OUT_OF_BOUNDS");
        const fit=multiply(this.toRaw,multiply([factor,0,0,factor,x*(1-factor),y*(1-factor)],this.toVisible));
        for(let i=0;i<pending.length;i++){
          const textObj=pending[i];if(factor<1)this.api.FPDFPageObj_Transform(textObj,...fit);
          const b=this.bounds(textObj,identity);if(b.x+b.width>x+w+.1||b.y+b.height>y+h+.1)throw new Error("TEXT_OUT_OF_BOUNDS");
          if(c.group)this.setGroup(textObj,c.group);this.api.FPDFPage_InsertObject(this.page,textObj);pending[i]=0;
        }
      }finally{if(obj)this.api.FPDFPageObj_Destroy(obj);for(const textObj of pending)if(textObj)this.api.FPDFPageObj_Destroy(textObj);}return;
    }
    if(c.kind==="image"){
      const asset=assets.find(a=>a.id===c.assetId);if(!asset)throw new Error("ASSET_REQUIRED");
      // PNG is decoded to RGBA by the client; no images transit through Gemini.
      const rgba=(asset as LocalAsset & {rgba?:Uint8Array}).rgba;if(!rgba||rgba.length!==asset.width*asset.height*4)throw new Error("INVALID_IMAGE");
      const p=this.alloc(rgba.length);let bitmap=0;try{
        const bgra=new Uint8Array(rgba.length);for(let i=0;i<rgba.length;i+=4){bgra[i]=rgba[i+2];bgra[i+1]=rgba[i+1];bgra[i+2]=rgba[i];bgra[i+3]=rgba[i+3];}heap(this.api).set(bgra,p);
        bitmap=this.api.FPDFBitmap_CreateEx(asset.width,asset.height,4,p,asset.width*4);obj=this.api.FPDFPageObj_NewImageObj(this.doc);if(!bitmap||!obj||!this.api.FPDFImageObj_SetBitmap(0,0,obj,bitmap))throw new Error("INVALID_IMAGE");
        const a=point(this.toRaw,x,y+h),b=point(this.toRaw,x+w,y+h),d=point(this.toRaw,x,y);this.api.FPDFImageObj_SetMatrix(obj,b.x-a.x,b.y-a.y,d.x-a.x,d.y-a.y,a.x,a.y);
      }finally{if(bitmap)this.api.FPDFBitmap_Destroy(bitmap);this.free(p);}
    }else{
      const vertices=c.points??(c.kind==="line"?[{x:0,y:0},{x:w,y:h}]:[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]);
      if(c.kind==="ellipse"){
        const k=0.55228475,rx=w/2,ry=h/2;obj=this.api.FPDFPageObj_CreateNewPath(x+w,y+ry);
        this.api.FPDFPath_BezierTo(obj,x+w,y+ry+k*ry,x+rx+k*rx,y+h,x+rx,y+h);this.api.FPDFPath_BezierTo(obj,x+rx-k*rx,y+h,x,y+ry+k*ry,x,y+ry);this.api.FPDFPath_BezierTo(obj,x,y+ry-k*ry,x+rx-k*rx,y,x+rx,y);this.api.FPDFPath_BezierTo(obj,x+rx+k*rx,y,x+w,y+ry-k*ry,x+w,y+ry);
      }else{obj=this.api.FPDFPageObj_CreateNewPath(x+vertices[0].x,y+vertices[0].y);for(const p of vertices.slice(1))this.api.FPDFPath_LineTo(obj,x+p.x,y+p.y);}
      const closed=c.kind==="rectangle"||c.kind==="ellipse";if(closed)this.api.FPDFPath_Close(obj);
      this.api.FPDFPageObj_Transform(obj,...this.toRaw);this.style(obj,{...(closed?{fill:"#6457db"}:{stroke:"#171820",strokeWidth:2}),...c});this.api.FPDFPath_SetDrawMode(obj,closed||c.fill?2:0,Boolean(c.stroke||!closed));
    }
    if(!obj)throw new Error("INVALID_INPUT");if(c.group)this.setGroup(obj,c.group);this.api.FPDFPage_InsertObject(this.page,obj);
  }
  save(){if(!this.api.FPDFPage_GenerateContent(this.page))throw new Error("VERIFICATION_FAILED");const writer=this.api.PDFiumExt_OpenFileWriter();if(!writer)throw new Error("VERIFICATION_FAILED");let p=0;try{if(!this.api.PDFiumExt_SaveAsCopy(this.doc,writer))throw new Error("VERIFICATION_FAILED");const n=this.api.PDFiumExt_GetFileWriterSize(writer);if(!n||n>MAX_PDF_BYTES)throw new Error("PDF_SIZE");p=this.alloc(n);this.api.PDFiumExt_GetFileWriterData(writer,p,n);return heap(this.api).slice(p,p+n);}finally{if(p)this.free(p);this.api.PDFiumExt_CloseFileWriter(writer);}}
}

export async function inspectElements(bytes:Uint8Array,page:number):Promise<ElementGraph>{const revision=await revisionOf(bytes);return withPage(bytes,page,async ctx=>{const elements=await reconcileText(bytes,page,ctx.inventory());return{revision,page,elements,incomplete:ctx.incomplete,scanned:elements.some(e=>e.group==="vibepdf-background")||elements.some(e=>e.kind==="image")&&!elements.some(e=>e.kind==="text"&&!e.invisible&&!e.clipped&&e.text?.trim())};});}
export async function inspectDesignElements(bytes:Uint8Array,page:number):Promise<ElementGraph>{const graph=await inspectElements(bytes,page);const analysis=await designReadingLines(bytes,page,graph.elements);return {...graph,reading:analysis.reading,incomplete:graph.incomplete||analysis.clipped};}

export async function designMetrics(bytes: Uint8Array, manifest: DesignManifest, family: string,extraText=""): Promise<DesignMetrics> {
  return withPage(bytes, manifest.pages[0].number, async ctx => {
    const font = await ctx.font(family), out = ctx.alloc(4), widths: DesignMetrics = {};
    try {
      for (const char of new Set([...manifest.blocks.map(b=>b.text).join(" ")+" "+extraText])) {
        if (char === "\n" || char === "\r") continue;
        if (!ctx.api.FPDFFont_GetGlyphWidth(font, char.codePointAt(0)!, 1, out)) throw new Error("UNSUPPORTED_CHARACTERS");
        widths[char] = ctx.float(out);
      }
      return widths;
    } finally { ctx.free(out); }
  });
}

async function composeNewPages(bytes: Uint8Array, manifest: DesignManifest, spec: DesignSpec, layout: ReturnType<typeof layoutDesign>) {
  const output = manifest.output!;
  const originals = new Map<number, Map<string, { obj: number; world: Matrix; element: PdfElement }>>();
  const source = await PDFDocument.load(bytes, { updateMetadata: false });
  type Link = { blockId: string } & (
    { url: string } |
    { sourcePage: number } |
    { targetBlockId: string; zoom: number | null }
  );
  const links: Link[] = [];
  const sourceTransforms = new Map<number, Matrix>();
  const sourcePages = source.getPages();
  const name = PDFName.of;
  for (const page of manifest.pages) {
    await withPage(bytes, page.number, ctx => { sourceTransforms.set(page.number, ctx.toVisible); });
  }
  for (const page of manifest.pages) {
    const reading = await inspectElements(bytes, page.number);
    const backgrounds = manifest.replaceBackgrounds ? replaceableBackgroundIds(reading.elements, page) : new Set<string>();
    const covered = new Set<string>();
    const elements = new Map(reading.elements.map(element => [element.id, element]));
    for (const block of manifest.blocks.filter(block => block.page === page.number)) {
      const objects = block.sourceIds.map(id => {
        const element = elements.get(id);
        if (!element || covered.has(id)) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
        covered.add(id);
        return element;
      });
      if (block.kind === "text" && compactText(objects.map(element => element.text || "").join("")) !== compactText(block.text)) {
        throw new Error("DESIGN_INVENTORY_INCOMPLETE");
      }
    }
    await withPage(bytes, page.number, ctx => {
      ctx.inventory();
      if (ctx.incomplete || [...ctx.objects.values()].some(({ element }) =>
        element.kind !== "group" && element.group !== "vibepdf-design:decoration" &&
        (element.kind !== "text" || element.text?.trim()) && !covered.has(element.id) && !backgrounds.has(element.id))) {
        throw new Error("DESIGN_INVENTORY_INCOMPLETE");
      }
      const annotations = sourcePages[page.number - 1].node.Annots();
      for (const entry of annotations?.asArray() || []) {
        const annotation = source.context.lookup(entry, PDFDict);
        if (annotation.get(name("Subtype")) !== name("Link")) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        const rect = annotation.lookup(name("Rect"), PDFArray);
        if (rect.size() !== 4) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        const [left, bottom, right, top] = rect.asArray().map(value => source.context.lookup(value, PDFNumber).asNumber());
        const box = rectangle(ctx.toVisible, left, bottom, right - left, top - bottom);
        // The rectangle covers the clickable content, even when it sits
        // over a larger background path such as a coloured CV header.
        const anchors = manifest.blocks.filter(block => block.page === page.number &&
          box.x <= block.x + 2 && box.y <= block.y + 2 &&
          box.x + box.width >= block.x + block.width - 2 && box.y + box.height >= block.y + block.height - 2);
        const [anchor] = anchors;
        if (anchors.length !== 1 || annotation.has(name("QuadPoints"))) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        const action = annotation.lookupMaybe(name("A"), PDFDict);
        const uri = action?.lookupMaybe(name("URI"), PDFString, PDFHexString)?.decodeText();
        if (action?.get(name("S")) === name("URI") && uri && /^(https?:\/\/|mailto:)/i.test(uri)) {
          links.push({ blockId: anchor.id, url: uri });
          continue;
        }
        const dest = action?.get(name("S")) === name("GoTo") ? action.get(name("D")) : annotation.get(name("Dest"));
        const destination = dest && source.context.lookup(dest);
        const pageRef = destination instanceof PDFArray ? destination.get(0) : undefined;
        const target = pageRef instanceof PDFRef ? sourcePages.findIndex(candidate => candidate.ref === pageRef) + 1 : 0;
        if (!target || !(destination instanceof PDFArray)) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        if (destination.get(1) === name("Fit")) {
          links.push({ blockId: anchor.id, sourcePage: target });
          continue;
        }
        // Page-relative locations must follow the actual source block, not the first block on the page.
        const x = destination.get(2), y = destination.get(3), zoom = destination.get(4);
        const transform = sourceTransforms.get(target);
        if (destination.get(1) !== name("XYZ") || !(x instanceof PDFNumber) || !(y instanceof PDFNumber) || !transform) {
          throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        }
        const location = point(transform, x.asNumber(), y.asNumber());
        const destinationBlocks = manifest.blocks.filter(block => block.page === target &&
          location.x >= block.x - 2 && location.x <= block.x + block.width + 2 &&
          location.y >= block.y - 2 && location.y <= block.y + block.height + 2);
        if (destinationBlocks.length !== 1) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        links.push({ blockId: anchor.id, targetBlockId: destinationBlocks[0].id,
          zoom: zoom instanceof PDFNumber ? zoom.asNumber() : null });
      }
      originals.set(page.number, new Map(ctx.objects));
    });
  }
  const document = await PDFDocument.create();
  const title = source.getTitle(), author = source.getAuthor(), subject = source.getSubject();
  if (title) document.setTitle(title);
  if (author) document.setAuthor(author);
  if (subject) document.setSubject(subject);
  for (const scene of layout.scenes) document.addPage([output.width, output.height]);
  let working: Uint8Array = await document.save();
  const blocks = new Map(manifest.blocks.map(block => [block.id, block]));
  const placements = new Map<string, number>();
  const graphicPositions = new Map<string, (typeof layout.scenes)[number]["graphics"][number]>();
  for (const scene of layout.scenes) {
    working = await withPage(working, scene.number, async ctx => {
      for (const change of scene.additions.filter(change => change.kind !== "text")) await ctx.add(change, []);
      for (const placement of scene.graphics) {
        const block = blocks.get(placement.id)!;
        const sx = placement.width / block.width, sy = placement.height / block.height;
        for (const id of placement.sourceIds) {
          const target = originals.get(block.page)?.get(id);
          if (!target) throw new Error("STALE_DOCUMENT");
          const element = target.element;
          await ctx.duplicate(target, bytes, {
            action: "duplicate", id, group: `vibepdf-design:${block.id}`,
            x: placement.x + (element.x - block.x) * sx,
            y: placement.y + (element.y - block.y) * sy,
            width: element.width * sx, height: element.height * sy,
          }, block.page);
        }
        placements.set(block.id, scene.number);
        graphicPositions.set(block.id, placement);
      }
      for (const change of scene.additions.filter(change => change.kind === "text")) {
        await ctx.add(change, []);
        if (change.group) placements.set(change.group.slice(15), scene.number);
      }
      return ctx.save();
    });
  }
  const diagnostics: DesignDiagnostic[] = [];
  const linkBounds = new Map<string, ReturnType<typeof rectangle>>();
  const origins = new Map(layout.scenes.map(scene => [scene.number, [...new Set(scene.graphics.map(graphic => blocks.get(graphic.id)!.page))]]));
  working = await restoreDesignResources(bytes, working, layout.scenes.map(scene=>scene.number), origins);
  for (const scene of layout.scenes) {
    const graph = await inspectElements(working, scene.number);
    for (const block of manifest.blocks.filter(block => placements.get(block.id) === scene.number)) {
      const objects = graph.elements.filter(element => element.group === `vibepdf-design:${block.id}`);
      if (objects.length && links.some(link => link.blockId === block.id || ("targetBlockId" in link && link.targetBlockId === block.id))) {
        const x = Math.min(...objects.map(element => element.x));
        const y = Math.min(...objects.map(element => element.y));
        linkBounds.set(block.id, { x, y,
          width: Math.max(...objects.map(element => element.x + element.width)) - x,
          height: Math.max(...objects.map(element => element.y + element.height)) - y });
      }
      const invalid = block.kind === "text"
        ? compactText(objects.sort((a, b) => a.y - b.y || a.x - b.x).map(element => element.text || "").join("")) !== compactText(block.text)
        : objects.length !== block.sourceIds.length;
      if (block.cells) {
        const position = graphicPositions.get(block.id)!;
        const sx = position.width / block.width, sy = position.height / block.height;
        for (const cell of block.cells) {
          const x = position.x + (cell.x-block.x)*sx, y = position.y + (cell.y-block.y)*sy;
          const contents = objects.filter(element => element.kind === "text" &&
            element.x >= x-.1 && element.y >= y-.1 &&
            element.x + element.width <= x+cell.width*sx+.1 && element.y+element.height <= y+cell.height*sy+.1);
          const value = contents.sort((a,b)=>a.y-b.y || a.x-b.x).map(element=>element.text || "").join("");
          if (compactText(value) !== compactText(cell.text)) diagnostics.push({ code: "COVERAGE", page: scene.number, blockIds: [block.id] });
        }
      }
      if (invalid) diagnostics.push({ code: "COVERAGE", page: scene.number, blockIds: [block.id] });
      if (objects.some(element => element.kind === "text" && (element.fontSize || 0) < 8.99)) diagnostics.push({ code: "READABILITY", page: scene.number, blockIds: [block.id] });
      if (objects.some(element => element.x < -.1 || element.y < -.1 ||
        element.x + element.width > output.width + .1 || element.y + element.height > output.height + .1)) {
        diagnostics.push({ code: "OVERFLOW", page: scene.number, blockIds: [block.id] });
      }
    }
  }
  if (placements.size !== blocks.size) diagnostics.push({ code: "COVERAGE" });
  if (links.length && !diagnostics.length) {
    const linked = await PDFDocument.load(working, { updateMetadata: false });
    for (const link of links) {
      const number = placements.get(link.blockId), bounds = linkBounds.get(link.blockId);
      if (!number || !bounds) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
      const page = linked.getPage(number - 1);
      const top = page.getHeight() - bounds.y;
      let destination;
      if ("targetBlockId" in link) {
        const target = placements.get(link.targetBlockId);
        const targetBounds = linkBounds.get(link.targetBlockId);
        if (!target || !targetBounds) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        const targetPage = linked.getPage(target - 1);
        destination = { Dest: [targetPage.ref, "XYZ", targetBounds.x, targetPage.getHeight() - targetBounds.y, link.zoom] };
      } else if ("sourcePage" in link) {
        const targets = new Set(manifest.blocks.filter(block => block.page === link.sourcePage).map(block => placements.get(block.id)));
        const target = [...targets][0];
        if (targets.size !== 1 || !target) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        destination = { Dest: [linked.getPage(target - 1).ref, "Fit"] };
      } else {
        destination = { A: { S: "URI", URI: PDFHexString.fromText(link.url) } };
      }
      const annotation = linked.context.obj({
        Type: "Annot", Subtype: "Link", Border: [0, 0, 0],
        Rect: [bounds.x, top - bounds.height, bounds.x + bounds.width, top], ...destination,
      });
      page.node.addAnnot(linked.context.register(annotation));
    }
    working = await linked.save();
  }
  const info = await inspectPdf(working);
  if (info.pageCount !== layout.scenes.length || info.pages.some(page =>
    Math.abs(page.width - output.width) > .1 || Math.abs(page.height - output.height) > .1)) throw new Error("VERIFICATION_FAILED");
  return diagnostics.length ? { diagnostics } : { bytes: working, info, diagnostics, spec, checks: ["design_coverage", "design_readability", "design_dimensions"] };
}

function externalLinkUri(annotation: PDFDict) {
  const action = annotation.lookupMaybe(PDFName.of("A"),PDFDict);
  const uri = action?.lookupMaybe(PDFName.of("URI"),PDFString,PDFHexString)?.decodeText();
  return action?.get(PDFName.of("S")) === PDFName.of("URI") && uri && /^(https?:\/\/|mailto:)/i.test(uri) ? uri : undefined;
}

/** Compose on the original pages. The original buffer is never changed. */
export async function composeDesign(bytes: Uint8Array, input: DesignManifest, proposal: DesignSpec, audit?: (bytes:Uint8Array)=>void) {
  const manifest = designManifestSchema.parse(input), requested = designSpecSchema.parse(proposal);
  if (await revisionOf(bytes) !== manifest.revision) throw new Error("STALE_DOCUMENT");
  const before = await inspectPdf(bytes);
  if (before.fields.length || manifest.output && before.signed) throw new Error("DESIGN_FORMS_UNSUPPORTED");
  if (manifest.output && (manifest.pages.length !== before.pageCount ||
      manifest.pages.some((page, index) => {
        const source = before.pages[index];
        return page.number !== source.number || page.x !== 0 || page.y !== 0 ||
          Math.abs(page.width - source.width) > .1 || Math.abs(page.height - source.height) > .1;
      }))) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
  const metrics = await designMetrics(bytes, manifest, requested.font,requested.styles?.map(s=>s.text||"").join(" "));
  const compiled=compileDesignFlow(manifest,requested,metrics);
  if(compiled.diagnostics.length)return {diagnostics:compiled.diagnostics};
  const spec = repairDesignLayout(manifest,compiled.spec,metrics);
  const layout = layoutDesign(manifest, spec, metrics);
  if (layout.diagnostics.length) return { diagnostics: layout.diagnostics };
  if (manifest.output) {
    return composeNewPages(bytes, manifest, spec, layout);
  }
  const annotated = manifest.scope === "region" ? undefined : await PDFDocument.load(bytes,{updateMetadata:false});
  const annotationName = PDFName.of;
  const pageLinks = new Map<number, { toRaw: Matrix; links: { id: string; uri: string }[] }>();
  let working = bytes;
  for (const scene of layout.scenes) {
    const sourceGraph=await inspectElements(working,scene.number);
    const sourceArea=manifest.pages.find(page=>page.number===scene.number)!;
    const backgrounds=manifest.replaceBackgrounds ? replaceableBackgroundIds(sourceGraph.elements,sourceArea) : new Set<string>();
    const sourceTextById=new Map(sourceGraph.elements.map(e=>[e.id,e.text||""]));
    working = await withPage(working, scene.number, async ctx => {
      ctx.inventory();
      const annotations = annotated?.getPage(scene.number - 1).node.Annots();
      if (annotated && annotations?.size()) {
        const links = annotations.asArray().map(ref => {
          const annotation = annotated.context.lookup(ref);
          if (!(annotation instanceof PDFDict) || annotation.get(annotationName("Subtype")) !== annotationName("Link")
            || annotation.has(annotationName("QuadPoints")) || annotation.has(annotationName("AP"))) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
          const uri = externalLinkUri(annotation);
          const rect = annotation.lookupMaybe(annotationName("Rect"),PDFArray);
          const coords = rect?.asArray().map(item => annotated.context.lookup(item));
          if (!uri || coords?.length !== 4 || !coords.every(item => item instanceof PDFNumber)) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
          const [left,bottom,right,top] = coords.map(item=>(item as PDFNumber).asNumber());
          const box = rectangle(ctx.toVisible,left,bottom,right-left,top-bottom);
          const candidates = manifest.blocks.filter(block => block.page === scene.number
            && box.x <= block.x + 2 && box.y <= block.y + 2
            && box.x + box.width >= block.x + block.width - 2 && box.y + box.height >= block.y + block.height - 2);
          if (candidates.length !== 1) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
          return { id: candidates[0].id, uri };
        });
        pageLinks.set(scene.number,{toRaw:ctx.toRaw,links});
      }
      const originals = [...ctx.objects.values()];
      const ids = new Set(scene.sourceIds);
      if (ids.size!==scene.sourceIds.length) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
      if (scene.sourceIds.some(id=>!ctx.objects.has(id))) throw new Error("STALE_DOCUMENT");
      if (manifest.scope!=="region" && originals.some(o=>o.element.kind!=="group"&&o.element.group!=="vibepdf-design:decoration"&&(o.element.text?.trim()||o.element.kind!=="text")&&!ids.has(o.element.id)&&!backgrounds.has(o.element.id))) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
      for (const block of manifest.blocks.filter(b=>b.page===scene.number&&b.kind==="text")) {
        const sourceText=block.sourceIds.map(id=>sourceTextById.get(id)||"").join("");
        if(compactText(sourceText)!==compactText(block.text)) throw new Error("DESIGN_INVENTORY_INCOMPLETE");
      }
      if (manifest.scope === "region" && originals.some(o=>ids.has(o.element.id)&&o.parent)) throw new Error("RECONSTRUCTION_REQUIRED");
      const regionDecorations=new Set<number>();
      if(manifest.scope==="region"){
        const area=manifest.pages.find(page=>page.number===scene.number)!;
        const contains=(outer:{x:number;y:number;width:number;height:number},inner:{x:number;y:number;width:number;height:number})=>outer.x<=inner.x+.05&&outer.y<=inner.y+.05&&outer.x+outer.width>=inner.x+inner.width-.05&&outer.y+outer.height>=inner.y+inner.height-.05;
        const overlaps=(box:{x:number;y:number;width:number;height:number})=>Math.min(box.x+box.width,area.x+area.width)-Math.max(box.x,area.x)>.05&&Math.min(box.y+box.height,area.y+area.height)-Math.max(box.y,area.y)>.05;
        const firstSource=Math.min(...originals.filter(o=>ids.has(o.element.id)).map(o=>o.element.order));
        for(const target of originals){
          const element=target.element;
          if(ids.has(element.id)||element.kind==="group"||!overlaps(element))continue;
          // Old decorations wholly owned by this region are replaced with it.
          if(element.kind!=="text"&&element.group==="vibepdf-design:decoration"&&contains(area,element)){regionDecorations.add(target.obj);continue;}
          // A containing object already behind all selected content is its
          // underlay. Replacement is confined to the explicitly selected area.
          if(element.kind!=="text"&&element.order<firstSource&&contains(element,area))continue;
          throw new Error("DESIGN_REGION_OVERLAP");
        }
        for(let index=0;index<ctx.api.FPDFPage_GetAnnotCount(ctx.page);index++){
          const annotation=ctx.api.FPDFPage_GetAnnot(ctx.page,index),rect=ctx.alloc(16);
          try{
            if(!annotation||!ctx.api.FPDFAnnot_GetRect(annotation,rect))throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
            const left=ctx.float(rect),top=ctx.float(rect+4),right=ctx.float(rect+8),bottom=ctx.float(rect+12);
            if(overlaps(rectangle(ctx.toVisible,left,bottom,right-left,top-bottom)))throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
          }finally{ctx.free(rect);if(annotation)ctx.api.FPDFPage_CloseAnnot(annotation);}
        }
      }
      // Capture the current page before inserting copies, whose IDs depend on original order.
      const source = working;
      const retained=new Set<number>();
      for (const change of scene.additions.filter(c=>c.kind!=="text")) await ctx.add(change, []);
      for (const placement of scene.graphics) {
        const block = manifest.blocks.find(b=>b.id===placement.id)!;
        for (const id of placement.sourceIds) {
          const target = ctx.objects.get(id)!;
          const sx = placement.width/block.width, sy = placement.height/block.height;
          const change:ElementChange={ action: "duplicate", id, x: placement.x+(target.element.x-block.x)*sx, y: placement.y+(target.element.y-block.y)*sy, width: target.element.width*sx, height: target.element.height*sy, group: `vibepdf-design:${block.id}` };
          if(!target.parent) {
            // Reuse native objects/resources, including their graphics states.
            ctx.transform(target,change);ctx.setGroup(target.obj,change.group!);
            if(!ctx.api.FPDFPage_RemoveObject(ctx.page,target.obj)) throw new Error("VERIFICATION_FAILED");
            ctx.api.FPDFPage_InsertObject(ctx.page,target.obj);retained.add(target.obj);
          } else await ctx.duplicate(target, source,change);
        }
      }
      const removal = manifest.scope === "region" ? originals.filter(o=>ids.has(o.element.id)||regionDecorations.has(o.obj)) : originals.filter(o=>!o.parent);
      for (const target of removal) if(!retained.has(target.obj)) ctx.remove(target);
      for (const change of scene.additions.filter(c=>c.kind==="text")) await ctx.add(change, []);
      return ctx.save();
    });
  }
  const diagnostics: DesignDiagnostic[] = [];
  const linkRects = new Map<number, number[][]>();
  working=await restoreDesignResources(bytes,working,manifest.pages.map(p=>p.number));
  for (const page of manifest.pages) {
    const graph = await inspectElements(working,page.number);
    const linkInfo = pageLinks.get(page.number);
    if (linkInfo) linkRects.set(page.number,linkInfo.links.map(link => {
      const objects = graph.elements.filter(element=>element.group === `vibepdf-design:${link.id}`);
      if (!objects.length) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
      const x = Math.min(...objects.map(element=>element.x)), y = Math.min(...objects.map(element=>element.y));
      const right = Math.max(...objects.map(element=>element.x+element.width));
      const bottom = Math.max(...objects.map(element=>element.y+element.height));
      const raw = rectangle(linkInfo.toRaw,x,y,right-x,bottom-y);
      return [raw.x,raw.y,raw.x+raw.width,raw.y+raw.height];
    }));
    for (const block of manifest.blocks.filter(b=>b.page===page.number)) {
      const objects = graph.elements.filter(e=>e.group===`vibepdf-design:${block.id}`);
      if (block.kind === "text") {
        const actual = objects.sort((a,b)=>a.y-b.y||a.x-b.x).map(e=>e.text||"").join("");
        if (compactText(actual)!==compactText(block.text)) diagnostics.push({ code: "COVERAGE", page: page.number, blockIds: [block.id] });
        if (objects.some(e=>(e.fontSize||0)<8.99)) diagnostics.push({ code: "READABILITY", page: page.number, blockIds: [block.id] });
      } else if (objects.length!==block.sourceIds.length) diagnostics.push({ code: "COVERAGE", page: page.number, blockIds: [block.id] });
      if (objects.some(e=>e.x<page.x-.1||e.y<page.y-.1||e.x+e.width>page.x+page.width+.1||e.y+e.height>page.y+page.height+.1)) diagnostics.push({ code: "OVERFLOW", page: page.number, blockIds: [block.id] });
    }
  }
  if (!diagnostics.length && pageLinks.size) {
    const linked = await PDFDocument.load(working,{updateMetadata:false});
    for (const [number,{links}] of pageLinks) {
      const annotations = linked.getPage(number-1).node.Annots();
      if (annotations?.size() !== links.length) throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
      for (const [index,link] of links.entries()) {
        const annotation = annotations.lookup(index,PDFDict);
        if (annotation.get(annotationName("Subtype")) !== annotationName("Link") || externalLinkUri(annotation) !== link.uri) {
          throw new Error("DESIGN_ANNOTATIONS_UNSUPPORTED");
        }
        annotation.set(annotationName("Rect"),linked.context.obj(linkRects.get(number)![index]));
      }
    }
    working = await linked.save({updateFieldAppearances:false});
  }
  const info = await inspectPdf(working);
  if (info.pageCount!==before.pageCount||info.pages.some((p,i)=>Math.abs(p.width-before.pages[i].width)>.1||Math.abs(p.height-before.pages[i].height)>.1)) throw new Error("VERIFICATION_FAILED");
  if (diagnostics.length) {audit?.(working);return { diagnostics };}
  return { bytes: working, info, checks: ["design_coverage", "design_readability", "design_dimensions"], diagnostics, spec };
}
export async function editElements(bytes:Uint8Array,input:ElementEdit,assets:LocalAsset[]=[]){
  const op=editElementsSchema.parse(input);if(await revisionOf(bytes)!==op.revision)throw new Error("STALE_DOCUMENT");
  const result=await withPage(bytes,op.page,async ctx=>{
    ctx.inventory();const seen=new Set<string>();let backIndex=0;
    for(const c of op.changes){
      if(c.action==="add"){await ctx.add(c,assets);continue;}
      if(!c.id||seen.has(c.id))throw new Error("INVALID_ELEMENT");const target=ctx.objects.get(c.id);if(!target||(!target.element.editable&&(c.action!=="duplicate"||target.element.invisible)))throw new Error("RECONSTRUCTION_REQUIRED");seen.add(c.id);
      if(c.group&&!["group","duplicate","delete"].includes(c.action))ctx.setGroup(target.obj,c.group);
      if(c.action==="delete"){ctx.remove(target);continue;}
      if(c.action==="duplicate"){
        await ctx.duplicate(target,bytes,c);continue;
      }
      if(c.action==="group"){if(!c.group)throw new Error("INVALID_INPUT");ctx.setGroup(target.obj,c.group);continue;}
      if(c.action==="reorder"){
        if(target.parent)throw new Error("RECONSTRUCTION_REQUIRED");if(!ctx.api.FPDFPage_RemoveObject(ctx.page,target.obj))throw new Error("RECONSTRUCTION_REQUIRED");const at=c.order==="back"?backIndex++:ctx.api.FPDFPage_CountObjects(ctx.page);if(!ctx.api.FPDFPage_InsertObjectAtIndex(ctx.page,target.obj,at))throw new Error("RECONSTRUCTION_REQUIRED");continue;
      }
      if(c.text!==undefined||c.fontSize!==undefined||c.font!==undefined){
        if(target.element.kind!=="text")throw new Error("INVALID_ELEMENT");const b=target.element,before=ctx.api.FPDFPage_CountObjects(ctx.page);let index=0;while(index<before&&ctx.api.FPDFPage_GetObject(ctx.page,index)!==target.obj)index++;await ctx.add({...c,kind:"text",text:c.text??b.text,x:c.x??b.x,y:c.y??b.y,width:c.width??Math.max(b.width,20),height:c.height??Math.max(b.height,(c.fontSize??b.fontSize??12)*1.3),fontSize:c.fontSize??b.fontSize??12,fill:c.fill??b.fill,opacity:c.opacity??b.opacity,group:c.group??b.group},assets);const added=Array.from({length:ctx.api.FPDFPage_CountObjects(ctx.page)-before},(_,i)=>ctx.api.FPDFPage_GetObject(ctx.page,before+i));ctx.remove(target);for(const [i,obj] of added.entries()){if(!ctx.api.FPDFPage_RemoveObject(ctx.page,obj)||!ctx.api.FPDFPage_InsertObjectAtIndex(ctx.page,obj,index+i))throw new Error("VERIFICATION_FAILED");}
      }else{ctx.transform(target,c);ctx.style(target.obj,{opacity:target.element.opacity,...c,...(c.opacity!==undefined&&!c.fill?{fill:target.element.fill??"#171820"}:{})});}
    }
    return ctx.save();
  });
  return{bytes:result,info:await inspectPdf(result),checks:["edit_elements"]};
}

import { openViewer } from "./viewer";
import type { ElementChange } from "./elements";
import { ocrWordFontSize } from "./ocr-geometry";
import { recognizeLocalImage,waitForOcrSignal } from "./ocr-worker-client";

let ocrFont: Promise<FontFace> | undefined;
function loadOcrFont() {
  if (!ocrFont) ocrFont = new FontFace("VibePdfOcr", "url(/vibepdf/vendor/resources/NotoSans-Regular.ttf)").load().then(font => { document.fonts.add(font); return font; }).catch(error => { ocrFont = undefined; throw error; });
  return ocrFont;
}

export async function renderLocalPage(bytes: Uint8Array, number: number, maxScale=2,signal?:AbortSignal) {
  signal?.throwIfAborted();
  const pdf = await openViewer(bytes);
  try {
    const page = await pdf.getPage(number), base = page.getViewport({ scale: 1 });
    const scale = Math.min(maxScale, 2400 / Math.max(base.width, base.height));
    const canvas = document.createElement("canvas"), viewport = page.getViewport({ scale });
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    const task=page.render({canvas,viewport}),cancel=()=>task.cancel();
    signal?.addEventListener('abort',cancel,{once:true});
    try{if(signal?.aborted)cancel();await task.promise;signal?.throwIfAborted();}
    catch(error){canvas.width=0;canvas.height=0;throw error;}
    finally{signal?.removeEventListener('abort',cancel);}
    return { canvas, scale };
  } finally { await pdf.destroy(); }
}
export async function localOcr(bytes: Uint8Array, page: number, fr: boolean, options: { complete?: boolean; signal?: AbortSignal; preprocess?: (canvas: HTMLCanvasElement) => boolean } = {}) {
  options.signal?.throwIfAborted();
  const { canvas, scale } = await renderLocalPage(bytes, page,3,options.signal);
  try {
    const sparse = options.preprocess?.(canvas);
    const result = await recognizeLocalImage(await pngBytes(canvas),fr,options.signal,sparse);
    // Word boxes avoid treating adjacent columns, icons and labels as one giant text line.
    const sourceLines=result.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines))||[];
    const lines=sourceLines.flatMap((line,lineIndex)=>(line.words?.length?line.words:[line]).map(word=>({text:word.text,confidence:word.confidence,bbox:word.bbox,lineHeight:(line.bbox.y1-line.bbox.y0)/scale,lineIndex})));
    const ctx = canvas.getContext("2d")!;
    await waitForOcrSignal(loadOcrFont(),options.signal);
    const changes: ElementChange[] = [];
    const words: {text:string;confidence:number;x:number;y:number;width:number;height:number;fontSize:number;line:number}[]=[];
    const uncertain: string[] = [];
    if(options.complete&&lines.length>2000)throw new Error("DESIGN_CONTENT_LIMIT");
    if (!options.complete&&lines.length > 200) uncertain.push(fr ? "OCR limité aux 200 premiers mots de cette page." : "OCR limited to the first 200 words on this page.");
    for (const line of options.complete?lines:lines.slice(0, 200)) {
      if (!line.text.trim()) continue;
      const { x0, y0, x1, y1 } = line.bbox;
      const x=x0/scale,y=y0/scale,width=(x1-x0)/scale,height=(y1-y0)/scale;
      const text = line.text.trim(), availableHeight = canvas.height / scale - y - 1;
      ctx.font = '100px "VibePdfOcr"';
      const measured=ctx.measureText(text);
      // Tesseract boxes contain ink, not advance spacing. Using advance width
      // shrinks narrow punctuation (especially colons) below the 3pt guard.
      const inkWidth=measured.actualBoundingBoxLeft+measured.actualBoundingBoxRight;
      const unitWidth = (Number.isFinite(inkWidth)&&inkWidth>0?inkWidth:measured.width) / 100;
      const availableWidth = Math.min(width, canvas.width / scale - x - 1);
      // Match the same Noto metrics as PDFium; OCR box height alone overflows wide lines.
      const fontSize = ocrWordFontSize(height,line.lineHeight,availableWidth,unitWidth,availableHeight);
      // Keep unfit/noisy recognitions in the source pixels. Complete design
      // preserves those pixels as artwork instead of dropping them or blocking
      // otherwise readable text on the whole page.
      if (fontSize < 3 || options.complete && line.confidence < 30) { uncertain.push(text); continue; }
      if (line.confidence < 80) uncertain.push(text);
      words.push({text,confidence:line.confidence,x,y,width:availableWidth,height:Math.min(height,availableHeight),fontSize,line:line.lineIndex});
      // Keep original pixels. Only a later confirmed edit clears its own target rectangle.
      changes.push({ action: "add", kind: "text", text, x, y, width: availableWidth, height: Math.min(height * 1.4, availableHeight), fontSize, fill:"#171820", opacity: 0, group: `vibepdf-ocr:${[x, y, width, height].map(n => n.toFixed(2)).join(":")}` });
    }
    if (!changes.length&&!options.complete) throw new Error("OCR_EMPTY");
    return { background: await pngBytes(canvas), changes, uncertain,words };
  } finally { canvas.width=0;canvas.height=0; }
}
export async function pngBytes(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("PREVIEW_FAILED")), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

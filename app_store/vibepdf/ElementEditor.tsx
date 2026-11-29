"use client";
import { useEffect, useRef, useState, type RefObject, type PointerEvent } from "react";
import type { PdfWorker } from "./worker-client";
import { overlaps, type ElementGraph, type PdfElement, type ElementChange, type LocalAsset } from "./elements";
import type { PdfRegion } from "./contracts";

export type EditorContext = { revision: string; elements: PdfElement[]; selection?: PdfRegion; scoped?: boolean };
const btn = "rounded-lg border border-black/15 bg-white px-2 py-1.5 text-[11px] disabled:opacity-30";
type Props = { previewOnly?: boolean; bytes: Uint8Array; page: number; dimensions: { width: number; height: number }; workerRef: RefObject<PdfWorker | null>; fr: boolean; disabled: boolean; assets: RefObject<LocalAsset[]>; onSelect?: () => void; onContext: (value: EditorContext | null) => void; onPrepare: (changes: ElementChange[]) => Promise<void>; onReconstruct: (ocr: boolean) => Promise<void>; onPrivateAsset: () => void; onError: (code: string) => void };
export function ElementEditor({ previewOnly=false, bytes, page, dimensions, workerRef, fr, disabled, assets, onSelect, onContext, onPrepare, onReconstruct, onPrivateAsset, onError }: Props) {
  const [loadedGraph, setLoadedGraph] = useState<{bytes:Uint8Array;graph:ElementGraph}|null>(null);
  const graph = loadedGraph?.bytes === bytes && loadedGraph.graph.page === page ? loadedGraph.graph : null;
  const [ids, setIds] = useState<string[]>([]);
  const [region, setRegion] = useState<PdfRegion>();
  const [mode, setMode] = useState("select");
  const [manual, setManual] = useState(false);
  const [ink, setInk] = useState<{x:number;y:number}[]>([]);
  const [draft, setDraft] = useState<{ x: number; y: number; width: number; height: number }>();
  const [text, setText] = useState(""); const [size, setSize] = useState(12); const [color, setColor] = useState("#171820"); const [font, setFont] = useState<"sans"|"serif"|"">("");
  const [dirty, setDirty] = useState<string[]>([]);
  const mark = (field:string) => setDirty(fields=>fields.includes(field)?fields:[...fields,field]);
  const imageInput = useRef<HTMLInputElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number; kind: string; target?: PdfElement; points: { x: number; y: number }[] } | null>(null);
  const selected = graph?.elements.filter(e => ids.includes(e.id)) || [];
  useEffect(() => {
    let active = true;
    void workerRef.current!.elements(bytes, page).then(value => { if (active) { setLoadedGraph({bytes,graph:value}); setIds([]); setRegion(undefined); } }).catch(error => { if (active) onError(error.message); });
    return () => { active = false; };
  }, [bytes, page, workerRef, onError]);
  useEffect(() => { onContext(graph?.page === page ? { revision: graph.revision, elements: graph.elements.filter(e => e.kind !== "group" && (!ids.length && !region || ids.includes(e.id))).slice(0,300).map(e=>({...e,...(e.text?{text:e.text.slice(0,3000)}:{})})), selection: region, scoped: Boolean(ids.length || region) } : null); }, [graph, ids, region, onContext, page]);
  function choose(next: string[]) { setIds(next);setDirty([]);setFont(""); const e = graph?.elements.find(e => e.id === next[0]); if (e) { setText(e.text || ""); setSize(Math.max(3, Math.min(500, e.fontSize || 12))); setColor(e.fill || "#171820"); } }
  const edits:ElementChange[] = selected.flatMap(e=>{
    const c:ElementChange={action:"update",id:e.id,...(dirty.includes("fill")?{fill:color}:{}),...(e.kind==="text"?{...(dirty.includes("text")&&selected.length===1?{text}:{}),...(dirty.includes("fontSize")?{fontSize:size}:{}),...(dirty.includes("font")&&font?{font}:{})}:{})};
    return Object.keys(c).length>2?[c]:[];
  });
  function position(event: PointerEvent<HTMLDivElement>) { const r = event.currentTarget.getBoundingClientRect(); return { x: Math.max(0, Math.min(dimensions.width, (event.clientX-r.left)/r.width*dimensions.width)), y: Math.max(0, Math.min(dimensions.height, (event.clientY-r.top)/r.height*dimensions.height)) }; }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !graph || !event.isPrimary || event.button !== 0) return;
    const p = position(event); event.currentTarget.setPointerCapture(event.pointerId);
    let target: PdfElement | undefined;
    if (mode === "select") {
      target = [...graph.elements].reverse().find(e => e.kind !== "group" && p.x >= e.x-2 && p.x <= e.x+e.width+2 && p.y >= e.y-2 && p.y <= e.y+e.height+2);
      setRegion(undefined);
      if (target) { const group = manual ? target.group : undefined; choose(group ? graph.elements.filter(e => e.group === group).map(e => e.id) : [target.id]); }
      else choose([]);
    }
    const resize = target && ids.includes(target.id) && p.x > target.x+target.width-10 && p.y > target.y+target.height-10;
    pointer.current = { id: event.pointerId, ...p, kind: !manual ? "zone" : mode === "select" ? resize ? "resize" : target ? "move" : "zone" : mode, target, points: [p] };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current; if (!start || start.id !== event.pointerId) return;
    const p = position(event); const dx=p.x-start.x, dy=p.y-start.y;
    if (start.kind === "move" && start.target) { const t=start.target; setDraft({ x: Math.max(0, Math.min(dimensions.width-t.width,t.x+dx)), y: Math.max(0, Math.min(dimensions.height-t.height,t.y+dy)), width:t.width, height:t.height }); }
    else if (start.kind === "resize" && start.target) { const t=start.target; const ratio=t.height/Math.max(t.width,0.01);const width=Math.max(3,Math.min(dimensions.width-t.x,(dimensions.height-t.y)/Math.max(ratio,0.001),t.width+dx));setDraft({ x:t.x,y:t.y,width,height:width*ratio }); }
    else { setDraft({ x:Math.min(start.x,p.x), y:Math.min(start.y,p.y), width:Math.abs(dx), height:Math.abs(dy) }); if(start.kind === "path" && start.points.length<2000){start.points.push(p);setInk([...start.points]);} }
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    const start=pointer.current; if (!start || start.id!==event.pointerId) return;
    pointer.current=null;setInk([]);const box=draft;setDraft(undefined);
    if (!box || (box.width<2&&box.height<2)) { onSelect?.(); return; }
    if (start.kind === "zone") { setRegion({ page,...box }); choose(graph!.elements.filter(e=>e.kind!=="group"&&overlaps(e,box)).map(e=>e.id)); onSelect?.(); return; }
    if (start.kind === "move" && start.target) { const dx=box.x-start.target.x,dy=box.y-start.target.y;void onPrepare((selected.length?selected:[start.target]).map(e=>({action:"update",id:e.id,x:e.x+dx,y:e.y+dy})));return; }
    if(start.kind==="resize"&&start.target){void onPrepare([{action:"update",id:start.target.id,...box}]);return;}
    if(start.kind==="path"){
      const x=Math.min(...start.points.map(p=>p.x)),y=Math.min(...start.points.map(p=>p.y));
      void onPrepare([{action:"add",kind:"path",x,y,width:Math.max(...start.points.map(p=>p.x))-x,height:Math.max(...start.points.map(p=>p.y))-y,points:start.points.map(p=>({x:p.x-x,y:p.y-y})),stroke:color,strokeWidth:2}]);
    }else if(["rectangle","ellipse","line"].includes(start.kind))void onPrepare([{action:"add",kind:start.kind as "rectangle",...box,...(start.kind==="line"?{points:[{x:start.x-box.x,y:start.y-box.y},{x:position(event).x-box.x,y:position(event).y-box.y}]}:{}),fill:start.kind==="line"?undefined:color,stroke:color,strokeWidth:2}]);
  }
  async function image(file?: File) {
    if(!file)return;
    try{
      if(file.size>10*1024*1024||!/^image\/(png|jpeg|webp)$/.test(file.type)||assets.current.length>=30)throw new Error("INVALID_IMAGE");
      const bitmap=await createImageBitmap(file);if(bitmap.width*bitmap.height>12_000_000){bitmap.close();throw new Error("INVALID_IMAGE");}
      const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext("2d")!;ctx.drawImage(bitmap,0,0);bitmap.close();
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("INVALID_IMAGE")),"image/png"));
      const asset:LocalAsset={id:crypto.randomUUID(),name:file.name.slice(0,100),width:canvas.width,height:canvas.height,png:new Uint8Array(await blob.arrayBuffer()),rgba:new Uint8Array(ctx.getImageData(0,0,canvas.width,canvas.height).data)};
      if(assets.current.reduce((n,a)=>n+a.png.length+a.rgba.length,0)+asset.png.length+asset.rgba.length>100*1024*1024)throw new Error("INVALID_IMAGE");
      assets.current.push(asset);onPrivateAsset();const width=Math.min(150,dimensions.width/2),height=Math.min(dimensions.height/2,width*asset.height/asset.width);
      await onPrepare([{action:"add",kind:"image",assetId:asset.id,x:20,y:20,width:height*asset.width/asset.height,height}]);
    }catch(error){onError(error instanceof Error?error.message:"INVALID_IMAGE");}
  }
  return <>
    <div data-testid="element-editor" data-ready={Boolean(graph)} className="absolute left-0 top-0 w-full touch-none" style={{aspectRatio:`${dimensions.width}/${dimensions.height}`,pointerEvents:disabled?"none":"auto"}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{pointer.current=null;setDraft(undefined);setInk([]);}} aria-label={fr?"Sélection des éléments PDF":"PDF element selection"}>
      {selected.map(e=><div key={e.id} className="pointer-events-none absolute border-2 border-[#6457db] bg-[#6457db]/5" style={{left:`${e.x/dimensions.width*100}%`,top:`${e.y/dimensions.height*100}%`,width:`${e.width/dimensions.width*100}%`,height:`${e.height/dimensions.height*100}%`}}><span className="absolute -bottom-1.5 -right-1.5 h-3 w-3 border border-white bg-[#6457db]" /></div>)}
      {ink.length>0 && draft && <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}><polyline points={ink.map(p=>`${p.x},${p.y}`).join(" ")} fill="none" stroke={color} strokeWidth="2" /></svg>}
      {(draft||region)&&<div className="pointer-events-none absolute border border-dashed border-[#6457db] bg-[#6457db]/10" style={{left:`${(draft||region)!.x/dimensions.width*100}%`,top:`${(draft||region)!.y/dimensions.height*100}%`,width:`${(draft||region)!.width/dimensions.width*100}%`,height:`${(draft||region)!.height/dimensions.height*100}%`}} />}
    </div>
    <div className="relative z-10 mt-3 flex max-w-[720px] flex-wrap gap-2 rounded-xl border border-black/10 bg-[#fbfaf8] p-3 shadow-lg" onPointerDown={e=>e.stopPropagation()}>
      <p className="w-full text-xs text-black/55">{fr ? "Cliquez ou glissez sur le PDF, puis dites ce que vous voulez changer dans le chat. Sans sélection, l’agent lit la page visible." : "Click or drag on the PDF, then describe your change in chat. With no selection, the agent reads the visible page."}</p>
      {!previewOnly && <details className="w-full" onToggle={event=>{setManual(event.currentTarget.open);if(!event.currentTarget.open)setMode("select");}}><summary className="cursor-pointer text-[11px] text-black/45">{fr ? "Outils manuels (facultatifs)" : "Manual tools (optional)"}</summary><div className="mt-3 flex flex-wrap items-center gap-2">
      <select aria-label={fr?"Outil d’édition":"Editing tool"} className={btn} value={mode} onChange={e=>setMode(e.target.value)} disabled={disabled}>{[["select",fr?"Sélectionner":"Select"],["zone","Zone"],["rectangle","Rectangle"],["ellipse","Ellipse"],["line",fr?"Ligne":"Line"],["path",fr?"Dessiner":"Draw"]].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
      <button className={btn} disabled={disabled||!graph} onClick={()=>{setRegion({page,x:0,y:0,...dimensions});choose(graph!.elements.filter(e=>e.kind!=="group").map(e=>e.id));}}>{fr?"Toute la page":"Whole page"}</button>
      <input aria-label={fr?"Texte de l’élément":"Element text"} className={`${btn} w-40`} value={text} onChange={e=>{setText(e.target.value);mark("text");}} placeholder={fr?"Votre texte":"Your text"} disabled={disabled} />
      <input aria-label={fr?"Taille du texte":"Font size"} className={`${btn} w-16`} type="number" min={3} max={500} value={size} onChange={e=>{setSize(Number(e.target.value)||12);mark("fontSize");}} disabled={disabled} />
      <select aria-label={fr?"Police du texte":"Text font"} className={btn} value={font} onChange={e=>{setFont(e.target.value as "sans"|"serif"|"");mark("font");}} disabled={disabled}><option value="">{fr?"Conserver la police":"Keep font"}</option><option value="sans">Noto Sans</option><option value="serif">Noto Serif</option></select>
      <input aria-label={fr?"Couleur":"Color"} type="color" value={color} onChange={e=>{setColor(e.target.value);mark("fill");}} disabled={disabled} />
      <button className={btn} disabled={disabled||!text.trim()||!graph} onClick={()=>void onPrepare([{action:"add",kind:"text",x:20,y:20,width:dimensions.width-40,height:Math.min(100,dimensions.height-40),text,fontSize:size,font:font||"sans",fill:color}])}>{fr?"Ajouter du texte":"Add text"}</button>
      <button className={btn} disabled={disabled||!edits.length} onClick={()=>void onPrepare(edits)}>{fr?"Modifier":"Edit"}</button>
      <button className={btn} disabled={disabled||!selected.length} onClick={()=>void onPrepare(selected.map(e=>({action:"delete",id:e.id})))}>{fr?"Supprimer":"Delete"}</button>
      <button className={btn} disabled={disabled||!selected.length} onClick={()=>{const groups=new Map<string,string>();for(const e of selected)if(e.group&&!groups.has(e.group))groups.set(e.group,crypto.randomUUID());void onPrepare(selected.map(e=>({action:"duplicate",id:e.id,x:Math.min(dimensions.width-e.width,e.x+15),y:Math.min(dimensions.height-e.height,e.y+15),...(e.group?{group:groups.get(e.group)}:{})})));}}>{fr?"Dupliquer":"Duplicate"}</button>
      <button className={btn} disabled={disabled||selected.length<2} onClick={()=>{const group=crypto.randomUUID();void onPrepare(selected.map(e=>({action:"group",id:e.id,group})));}}>{fr?"Grouper":"Group"}</button>
      <button className={btn} disabled={disabled||!selected.length} onClick={()=>void onPrepare(selected.map(e=>({action:"reorder",id:e.id,order:"front"})))}>{fr?"Premier plan":"Bring forward"}</button>
      <button className={btn} disabled={disabled||!selected.length} onClick={()=>void onPrepare(selected.map(e=>({action:"reorder",id:e.id,order:"back"})))}>{fr?"Arrière-plan":"Send backward"}</button>
      <button className={btn} disabled={disabled||!graph} onClick={()=>imageInput.current?.click()}>{fr?"Image locale":"Local image"}</button><input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={fr?"Insérer une image locale":"Insert local image"} onChange={e=>{void image(e.target.files?.[0]);e.target.value="";}} />
      <button className={btn} disabled={disabled} onClick={()=>void onReconstruct(true)}>{fr?"OCR local":"Local OCR"}</button>
      <button className={btn} disabled={disabled} onClick={()=>void onReconstruct(false)}>{fr?"Reconstruire la page":"Rebuild page"}</button>
      </div></details>}
      {selected.length>300&&<p className="w-full text-[10px] text-amber-800">{fr?"Les 300 premiers éléments sélectionnés sont partagés avec l’agent. Réduisez la sélection pour cibler les suivants.":"Only the first 300 selected elements are shared with the agent. Narrow the selection to target others."}</p>}
      {graph&&graph.elements.length>=3000&&<p className="w-full text-[10px] text-amber-800">{fr?"Inventaire limité à 3 000 objets sur cette page complexe. La reconstruction locale reste disponible.":"Inventory is limited to 3,000 objects on this complex page. Local page reconstruction is available."}</p>}
      <p className="w-full text-[10px] text-black/50">{selected.length ? `${selected.length} ${fr?"élément(s) ciblé(s), partagés avec l’agent":"targeted element(s), shared with agent"}` : fr?"La page visible est disponible pour l’agent. Une sélection précise sa cible.":"The visible page is available to the agent. Select to narrow its target."} {graph?.scanned&&(fr?"Page scannée : OCR nécessaire pour retrouver le texte.":"Scanned page: OCR needed to recover text.")}</p>
    </div>
  </>;
}

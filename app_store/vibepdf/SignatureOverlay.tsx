"use client";
import { useRef, type PointerEvent } from "react";
import { fitSignature, type LocalSignature, type SignaturePlacement } from "./signature";

export function SignatureControls({ fr, signature, placement, pages, signed, disabled, onChange, onConfirm, onCancel, onRedraw }: { fr: boolean; signature: LocalSignature; placement: SignaturePlacement; pages: { width: number; height: number }[]; signed: boolean; disabled: boolean; onChange: (value: SignaturePlacement) => void; onConfirm: () => void; onCancel: () => void; onRedraw: () => void }) {
  const ratio = signature.height / signature.width;
  const maximum = Math.min(pages[placement.page - 1].width, pages[placement.page - 1].height / ratio);
  const button = "rounded-xl border border-[#6457db]/20 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-35";
  return <div className="space-y-3 border-b border-[#6457db]/20 bg-[#ece8fc]/60 p-4" role="region" aria-label={fr ? "Placement de la signature" : "Signature placement"}>
    <p className="text-xs leading-5">{fr ? "Déplacez la signature et tirez sa poignée pour ajuster sa taille. Les flèches du clavier permettent aussi de la déplacer." : "Drag the signature and its corner handle to resize. You can also move it with the arrow keys."}</p>
    {signed && <p className="text-xs text-amber-900">{fr ? "Ce PDF contient un champ de signature. Toute modification peut invalider une signature existante." : "This PDF has a signature field. Editing may invalidate an existing signature."}</p>}
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <label className="flex items-center gap-2">Page <select aria-label={fr ? "Page de la signature" : "Signature page"} value={placement.page} disabled={disabled} onChange={event => { const number = Number(event.target.value); onChange(fitSignature(pages[number - 1], ratio, { ...placement, page: number })); }} className="rounded-lg border border-black/15 bg-white p-2">{pages.map((_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}</select></label>
      <label className="flex items-center gap-2">{fr ? "Taille" : "Size"}<input aria-label={fr ? "Taille de la signature" : "Signature size"} type="range" min={Math.min(1, maximum)} max={maximum} step="any" value={placement.width} disabled={disabled} onChange={event => onChange(fitSignature(pages[placement.page - 1], ratio, { ...placement, width: Number(event.target.value) }))} className="w-28 accent-[#6457db]" /></label>
      <button type="button" disabled={disabled} onClick={onRedraw} className={button}>{fr ? "Redessiner" : "Redraw"}</button>
      <button type="button" disabled={disabled} onClick={onCancel} className={button}>{fr ? "Annuler le placement" : "Cancel placement"}</button>
      <button type="button" disabled={disabled} onClick={onConfirm} className={`${button} !bg-[#6457db] text-white`}>{fr ? "Confirmer l’emplacement" : "Confirm placement"}</button>
    </div>
  </div>;
}

export function SignatureOverlay({ signature, placement, dimensions, onChange, disabled, fr }: { signature: LocalSignature; placement: SignaturePlacement; dimensions: { width: number; height: number }; onChange: (value: SignaturePlacement) => void; disabled: boolean; fr: boolean }) {
  const gesture = useRef<{ id: number; kind: "move" | "resize"; clientX: number; clientY: number; placement: SignaturePlacement; scaleX: number; scaleY: number } | null>(null);
  const ratio = signature.height / signature.width;
  function begin(event: PointerEvent<HTMLDivElement>, kind: "move" | "resize") {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); event.currentTarget.focus();
    const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { id: event.pointerId, kind, clientX: event.clientX, clientY: event.clientY, placement, scaleX: dimensions.width / bounds.width, scaleY: dimensions.height / bounds.height };
  }
  return <div role="group" tabIndex={disabled ? -1 : 0} aria-label={fr ? "Déplacer la signature" : "Move signature"}
    className="absolute touch-none cursor-move bg-[#6457db]/5 outline outline-2 outline-dashed outline-[#6457db] focus:ring-2 focus:ring-[#6457db]"
    style={{ left: `${placement.x / dimensions.width * 100}%`, top: `${placement.y / dimensions.height * 100}%`, width: `${placement.width / dimensions.width * 100}%`, height: `${placement.width * ratio / dimensions.height * 100}%` }}
    onPointerDown={event => begin(event, (event.target as HTMLElement).dataset.resize ? "resize" : "move")}
    onPointerMove={event => {
      const started = gesture.current;
      if (!started || started.id !== event.pointerId || disabled) return;
      const dx = (event.clientX - started.clientX) * started.scaleX, dy = (event.clientY - started.clientY) * started.scaleY;
      onChange(fitSignature(dimensions, ratio, started.kind === "move" ? { ...started.placement, x: started.placement.x + dx, y: started.placement.y + dy } : { ...started.placement, width: started.placement.width + (Math.abs(dx) >= Math.abs(dy / ratio) ? dx : dy / ratio) }));
    }}
    onPointerUp={event => { if (gesture.current?.id === event.pointerId) { gesture.current = null; event.currentTarget.releasePointerCapture(event.pointerId); } }}
    onPointerCancel={() => { gesture.current = null; }} onLostPointerCapture={() => { gesture.current = null; }}
    onKeyDown={event => {
      if (disabled || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); const delta = event.shiftKey ? 10 : 1;
      onChange(fitSignature(dimensions, ratio, { ...placement, x: placement.x + (event.key === "ArrowLeft" ? -delta : event.key === "ArrowRight" ? delta : 0), y: placement.y + (event.key === "ArrowUp" ? -delta : event.key === "ArrowDown" ? delta : 0) }));
    }}>
    {/* A local, ephemeral blob URL cannot use Next's server image optimizer. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={signature.url} alt={fr ? "Signature manuscrite dessinée" : "Drawn handwritten signature"} draggable={false} className="pointer-events-none h-full w-full select-none" />
    <span data-resize="true" aria-hidden="true" className="absolute -bottom-2 -right-2 h-5 w-5 touch-none cursor-nwse-resize rounded-md border-2 border-white bg-[#6457db]" />
  </div>;
}

"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { LocalSignature, SignatureDraft } from "./signature";

export function SignatureDialog({ fr, saved, draft, onUse, onCancel }: { fr: boolean; saved: LocalSignature | null; draft: SignatureDraft; onUse: (signature: LocalSignature) => void; onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; x: number; y: number; points: { x: number; y: number }[] } | null>(null);
  const [ink, setInk] = useState(() => draft.strokes.some(points => points.length > 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    active.current = true;
    dialog.current?.showModal();
    const ctx = canvas.current?.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 1000, 400);
      ctx.strokeStyle = "#151722"; ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const points of draft.strokes) {
        if (points.length < 2) continue;
        ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach(point => ctx.lineTo(point.x, point.y)); ctx.stroke();
      }
    }
    return () => { active.current = false; previous?.focus(); };
  }, [draft]);
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1000, (event.clientX - bounds.left) * 1000 / bounds.width)), y: Math.max(0, Math.min(400, (event.clientY - bounds.top) * 400 / bounds.height)) };
  }
  function draw(event: PointerEvent<HTMLCanvasElement>) {
    const previous = stroke.current;
    if (!previous || previous.id !== event.pointerId) return;
    const next = point(event);
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || Math.hypot(next.x - previous.x, next.y - previous.y) < 0.5) return;
    ctx.strokeStyle = "#151722"; ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(next.x, next.y); ctx.stroke();
    previous.points.push(next);
    stroke.current = { id: event.pointerId, ...next, points: previous.points }; setInk(true);
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (stroke.current?.id !== event.pointerId) return;
    if (event.type === "pointerup") draw(event);
    stroke.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function accept() {
    if (!ink || saving || !canvas.current) return;
    setSaving(true); setError(false);
    try {
      const ctx = canvas.current.getContext("2d")!;
      const pixels = ctx.getImageData(0, 0, 1000, 400).data;
      let left = 1000, top = 400, right = -1, bottom = -1;
      for (let y = 0; y < 400; y++) for (let x = 0; x < 1000; x++) {
        if (pixels[(y * 1000 + x) * 4 + 3]) { left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y); }
      }
      if (right < left) { setInk(false); return; }
      left = Math.max(0, left - 12); top = Math.max(0, top - 12); right = Math.min(999, right + 12); bottom = Math.min(399, bottom + 12);
      const cropped = document.createElement("canvas");
      cropped.width = right - left + 1; cropped.height = bottom - top + 1;
      cropped.getContext("2d")!.drawImage(canvas.current, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
      const blob = await new Promise<Blob>((resolve, reject) => cropped.toBlob(value => value ? resolve(value) : reject(new Error("SIGNATURE_FAILED")), "image/png"));
      const png = new Uint8Array(await blob.arrayBuffer());
      if (active.current) { onUse({ png, url: URL.createObjectURL(blob), width: cropped.width, height: cropped.height }); draft.clear(); }
    } catch { if (active.current) setError(true); }
    finally { if (active.current) setSaving(false); }
  }
  const button = "rounded-xl border border-black/15 px-4 py-2.5 text-xs font-semibold disabled:opacity-35";
  return <dialog ref={dialog} aria-labelledby="signature-title" onCancel={event => { event.preventDefault(); onCancel(); }} className="m-auto w-[calc(100%_-_2rem)] max-w-xl rounded-2xl bg-[#fbfaf8] p-5 text-[#171820] shadow-xl backdrop:bg-black/45">
    <h2 id="signature-title" className="text-lg font-semibold">{fr ? "Dessiner votre signature" : "Draw your signature"}</h2>
    <p className="mt-2 text-xs leading-5 text-black/55">{fr ? "Dessinez au doigt sur écran tactile, au stylet, à la souris ou au pavé tactile." : "Draw with a finger on a touchscreen, a pen, a mouse or a trackpad."}</p>
    <canvas ref={canvas} width={1000} height={400} aria-label={fr ? "Zone de dessin de la signature" : "Signature drawing area"} className="mt-5 block aspect-[5/2] w-full touch-none rounded-xl border border-black/20 bg-white"
      onPointerDown={event => { if (!event.isPrimary || event.button !== 0 || saving) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); const start = point(event), points = draft.begin(start); stroke.current = { id: event.pointerId, ...start, points }; }}
      onPointerMove={draw} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={() => { stroke.current = null; }} />
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" className={button} disabled={!ink || saving} onClick={() => { canvas.current?.getContext("2d")?.clearRect(0, 0, 1000, 400); stroke.current = null; draft.clear(); setInk(false); }}>{fr ? "Effacer" : "Clear"}</button>
      {saved && <button type="button" className={button} disabled={saving} onClick={() => { draft.clear(); onUse(saved); }}>{fr ? "Réutiliser ma signature" : "Reuse my signature"}</button>}
    </div>
    <p className="mt-4 text-[11px] leading-5 text-black/50">{fr ? "Signature manuscrite dessinée. Conservée uniquement dans cet onglet, jamais envoyée à Gemini." : "Drawn handwritten signature. Kept only in this tab, never sent to Gemini."}</p>
    {error && <p role="alert" className="mt-3 text-xs text-amber-900">{fr ? "Impossible de préparer la signature. Réessayez ou redessinez-la." : "Could not prepare the signature. Retry or draw it again."}</p>}
    <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={button} disabled={saving} onClick={onCancel}>{fr ? "Annuler" : "Cancel"}</button><button type="button" className={`${button} bg-[#6457db] text-white`} disabled={!ink || saving} onClick={() => void accept()}>{saving ? fr ? "Préparation…" : "Preparing…" : fr ? "Utiliser cette signature" : "Use this signature"}</button></div>
  </dialog>;
}

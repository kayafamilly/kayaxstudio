"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Download, FlaskConical, ScanLine, Upload, Check, LoaderCircle } from "lucide-react";
import type { Locale } from "@/lib/site";
import type { Detection, Label } from "./contracts";

const titles = {
  fr: { real: "Probablement réelle", generated: "Probablement générée par IA", edited: "Modification partielle suspectée", uncertain: "Origine indéterminée" },
  en: { real: "Likely a real photograph", generated: "Likely AI generated", edited: "Possible local AI editing", uncertain: "Origin undetermined" },
};
const messages: Record<string, [string, string]> = {
  INVALID_IMAGE: ["Choisissez une image JPEG, PNG ou WebP de 5 Mo maximum, non animée, entre 64 pixels et 16 mégapixels.", "Choose a non-animated JPEG, PNG or WebP image, at most 5 MB, between 64 pixels and 16 megapixels."],
  PAYLOAD_TOO_LARGE: ["L’image dépasse la limite de 5 Mo.", "The image exceeds the 5 MB limit."],
  DAILY_LIMIT: ["La limite de tests du jour est atteinte. Réessayez demain.", "Today's test limit has been reached. Try again tomorrow."],
  DETECTOR_BUSY: ["Une analyse est déjà en cours. Réessayez dans quelques instants.", "Another analysis is running. Try again shortly."],
  PROVIDER_QUOTA: ["Les crédits ou le quota OpenRouter sont épuisés.", "OpenRouter credits or rate limits have been reached."],
  PROVIDER_UNAVAILABLE: ["OpenRouter n’a pas pu terminer l’analyse. Vous pouvez réessayer.", "OpenRouter could not complete the analysis. You can try again."],
  INVALID_PROVIDER_RESPONSE: ["La réponse du modèle est inexploitable. Aucun verdict n’a été inventé.", "The model returned an invalid response. No verdict was produced."],
  LOCAL_ENGINE_UNAVAILABLE: ["Le moteur local n’est pas disponible. Vérifiez le service UnivFD.", "The local engine is unavailable. Check the UnivFD service."],
  NOT_CONFIGURED: ["La configuration du moteur ou d’OpenRouter est incomplète.", "The engine or OpenRouter configuration is incomplete."],
  SIGN_IN_REQUIRED: ["Reconnectez-vous pour poursuivre les tests.", "Sign in again to continue testing."],
  TESTER_REQUIRED: ["Ce compte n’est pas autorisé pour les tests privés.", "This account is not authorized for private testing."],
  SERVICE_UNAVAILABLE: ["L’analyse a échoué. Réessayez plus tard.", "Analysis failed. Try again later."],
};
const signals: Record<string, [string, string]> = {
  metadata_ai_declaration: ["Les métadonnées originales contiennent une déclaration explicite de génération ou de retouche IA.", "The original metadata contains an explicit AI generation or editing declaration."],
  pixel_generated: ["Le détecteur local observe des traces compatibles avec une génération.", "The local detector finds signals consistent with generation."],
  pixel_real: ["UnivFD a peu réagi. Cela ne prouve pas que l’image est une photo réelle.", "UnivFD responded weakly. This does not establish a real photograph."],
  pixel_low_response: ["UnivFD a peu réagi. Cela ne prouve pas que l’image est une photo réelle.", "UnivFD responded weakly. This does not establish a real photograph."],
  pixel_ambiguous: ["Le détecteur local ne tranche pas clairement.", "The local detector does not clearly distinguish the origin."],
  regional_disagreement: ["Les scores varient fortement entre certaines régions.", "Scores differ substantially between some regions."],
  camera_metadata: ["Le fichier déclare un appareil photo dans ses métadonnées ; cette déclaration peut être modifiée.", "Camera metadata is present; this declaration can be modified."],
  signed_ai_declaration: ["Une provenance validée et approuvée déclare une génération IA.", "Validated, trusted provenance declares AI generation."],
};
const warnings: Record<string, [string, string]> = {
  metadata_declaration_unverified: ["Déclaration du fichier : une métadonnée peut être modifiée. L’identité du signataire n’est pas approuvée ou la déclaration n’est pas signée.", "File declaration: metadata can be changed. The signer identity is not trusted or the declaration is unsigned."],
  authenticity_unverified: ["L’authenticité n’est pas établie : cette version manque des images générées par IA.", "Authenticity is not established: this version misses AI-generated images."],
  uncalibrated: ["MVP expérimental : les scores ne sont pas des probabilités de vérité calibrées.", "Experimental MVP: scores are not calibrated authenticity probabilities."],
  regions_experimental: ["Les régions sont des indices issus de recadrages, pas une segmentation pixel validée.", "Regions are crop-based clues, not validated pixel segmentation."],
  c2pa_unavailable: ["La vérification C2PA n’est pas disponible sur ce serveur.", "C2PA verification is unavailable on this server."],
  c2pa_invalid: ["La provenance C2PA n’a pas pu être validée.", "C2PA provenance could not be validated."],
  insufficient_agreement: ["Les indices ne convergent pas assez pour proposer une origine.", "The signals do not agree enough to suggest an origin."],
  reference_corpus_small: ["Le corpus de référence est encore trop petit pour une comparaison représentative.", "The reference corpus is still too small for representative comparison."],
};
const button = "inline-flex items-center justify-center gap-2 rounded-full bg-[#4c5cff] px-6 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40";

export function DetectorApp({ locale, ready, localTesting = false }: { locale: Locale; ready: boolean; localTesting?: boolean }) {
  const fr = locale === "fr";
  const index = fr ? 0 : 1;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<Detection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [overlay, setOverlay] = useState(false);
  const [truth, setTruth] = useState<Exclude<Label, "uncertain"> | "">("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => abort.current?.abort(), []);

  function choose(next: File | undefined) {
    if (busy || saving || !next) return;
    setError(""); setResult(null); setSaved(false); setNote(""); setTruth(""); setOverlay(false);
    if (!next.size || next.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(next.type)) { setFile(null); setPreview(""); setError(messages.INVALID_IMAGE[index]); return; }
    setFile(next); setPreview(URL.createObjectURL(next));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || busy || saving) return;
    setBusy(true); setError(""); setResult(null); setSaved(false); setTruth(""); setNote(""); setOverlay(false);
    const controller = new AbortController(); abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 300000);
    try {
      const data = new FormData(); data.set("image", file);
      const response = await fetch("/api/vibedetector/analyze", { method: "POST", body: data, signal: controller.signal });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      setResult(value as Detection);
    } catch (e) { setError((messages[e instanceof Error ? e.message : ""] || messages.SERVICE_UNAVAILABLE)[index]); }
    finally { clearTimeout(timeout); setBusy(false); abort.current = null; }
  }
  async function feedback(event: FormEvent) {
    event.preventDefault();
    if (!result || saving || !truth) return;
    setSaving(true); setError("");
    const controller = new AbortController(); abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch("/api/vibedetector/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: result.id, truth, note }), signal: controller.signal });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      setSaved(true);
    } catch (e) { setError((messages[e instanceof Error ? e.message : ""] || messages.SERVICE_UNAVAILABLE)[index]); }
    finally { clearTimeout(timeout); setSaving(false); abort.current = null; }
  }
  return <main className="min-h-screen bg-[#f4f1ea] px-5 pb-20 pt-28 text-[#0d0e12] sm:px-8">
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4"><Link href={`/${locale}/labs`} className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />kayaXlabs</Link><a href="/api/vibedetector/export" download className="inline-flex items-center gap-2 rounded-full border border-black/15 px-4 py-2 text-sm"><Download size={16} />{fr ? "Exporter mes tests" : "Export my tests"}</a></div>
      <div className="mb-10 mt-10 max-w-3xl"><p className="eyebrow flex items-center gap-2 text-[#4c5cff]"><FlaskConical size={16} />{localTesting ? fr ? "MVP · tests locaux sans quota" : "MVP · unlimited local testing" : fr ? "MVP · tests privés" : "MVP · private testing"}</p><h1 className="mt-4 font-display text-5xl tracking-[-0.06em] sm:text-7xl">VibeDetector</h1><p className="mt-5 text-lg leading-relaxed text-black/60">{fr ? "Une photo réelle, une image générée, une retouche ? Lisez d’abord les déclarations du fichier, puis confrontez les indices et testez le détecteur avec des images dont vous connaissez l’origine." : "A real photo, generated image or local edit? Compare the signals and test the detector with images whose origin you know."}</p></div>
      {!ready && <p role="status" className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm">{fr ? "Le lecteur local reste à démarrer. Rechargez cette page une fois le service prêt." : "The local reader still needs to start. Reload once the service is ready."}</p>}
      {error && <p role="alert" className="mb-6 rounded-2xl bg-red-50 p-5 text-sm text-red-800">{error}</p>}
      <div className="grid gap-7 lg:grid-cols-2">
        <section className="rounded-[2rem] bg-white p-6 sm:p-8">
          <form onSubmit={event => void submit(event)}>
            <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }} className={`flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-black/25 p-6 text-center ${busy || saving ? "opacity-50" : "cursor-pointer hover:border-[#4c5cff]"}`}><Upload className="text-[#4c5cff]" /><span className="font-semibold">{file?.name || (fr ? "Déposez une image ou choisissez un fichier" : "Drop an image or choose a file")}</span><span className="text-xs text-black/50">JPEG, PNG, WebP · 5 Mo · 16 MP</span><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy || saving} onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {preview && <div className="mt-6 overflow-hidden rounded-2xl bg-[#eeeae3]"><div className="relative mx-auto w-fit max-w-full">
              {/* eslint-disable-next-line @next/next/no-img-element -- Local object URL; no remote optimization. */}
              <img src={preview} alt={fr ? "Image à analyser" : "Image for analysis"} className="block max-h-[32rem] max-w-full object-contain" />
              {overlay && result?.regions.map((region, i) => <div key={i} aria-hidden="true" className="pointer-events-none absolute border border-white/60" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%`, background: region.score >= 0.8 ? "rgba(245,158,11,0.35)" : "transparent" }} />)}
            </div></div>}
            <p className="mt-5 text-xs leading-relaxed text-black/50">{fr ? "L’image est analysée sur le serveur et, si une analyse visuelle est nécessaire, une copie sans EXIF est transmise via OpenRouter. Elle n’est pas conservée par kayaXstudio. Le résultat et votre retour restent 30 jours pour les tests." : "The image is analyzed on the server and, if visual analysis is needed, a copy without EXIF is sent through OpenRouter. kayaXstudio does not retain the image. Results and feedback are kept for 30 days for testing."}</p>
            <button className={`${button} mt-6 w-full`} disabled={!file || busy || saving || !ready}>{busy ? <LoaderCircle size={18} className="animate-spin" /> : <ScanLine size={18} />}{busy ? fr ? "Analyse en cours…" : "Analyzing…" : fr ? "Analyser l’image" : "Analyze image"}</button>
            {busy && <p role="status" className="mt-3 text-center text-xs text-black/50">{fr ? "Le traitement CPU peut prendre plusieurs minutes. Vous pouvez laisser cet onglet ouvert." : "CPU processing may take several minutes. Keep this tab open."}</p>}
          </form>
        </section>
        <section aria-live="polite" aria-busy={busy} className="rounded-[2rem] bg-[#0d0e12] p-6 text-[#f4f1ea] sm:p-8">
          {!result ? <div className="flex h-full min-h-72 flex-col justify-center"><ScanLine size={36} className="text-[#8e96ff]" /><h2 className="mt-6 font-display text-3xl tracking-[-0.04em]">{fr ? "Trois regards sur l’image" : "Three views of the image"}</h2><p className="mt-4 text-sm leading-relaxed text-white/60">{fr ? "Les métadonnées originales sont lues en premier. Sans déclaration explicite, UnivFD examine les pixels et les régions. Gemini Embedding 2 compare les références disponibles. Clef confronte l’image aux indices pour proposer une origine ou signaler l’incertitude." : "Original metadata is checked first. Without an explicit declaration, UnivFD examines pixels and regions. Gemini Embedding 2 compares available references. Clef weighs the image and signals to suggest an origin or report uncertainty."}</p></div> : <>
            <p className="eyebrow text-[#8e96ff]">{result.basis === "metadata" ? fr ? "Lecture des métadonnées originales" : "Original metadata inspection" : fr ? "Hypothèse expérimentale" : "Experimental hypothesis"}</p><h2 className="mt-4 font-display text-4xl leading-tight tracking-[-0.05em]">{result.basis === "metadata" ? result.verdict === "edited" ? fr ? "Retouche IA déclarée dans le fichier" : "AI editing declared in the file" : fr ? "Génération IA déclarée dans le fichier" : "AI generation declared in the file" : titles[locale][result.verdict]}</h2>
            <p className="mt-4 text-xs text-white/45">{result.width} × {result.height} · {(result.elapsedMs / 1000).toFixed(1)} s · {result.referenceCount} {fr ? "références disponibles" : "available references"}</p>
            <ul className="mt-7 space-y-3 text-sm leading-relaxed text-white/80">{result.signals.map(s => <li key={s}>{signals[s]?.[index] || s}</li>)}</ul>
            <div className="mt-6 space-y-3 rounded-2xl bg-white/5 p-4 text-xs leading-relaxed text-white/55">{result.warnings.map(w => <p key={w}>{warnings[w]?.[index] || w}</p>)}</div>
            {result.regions.length > 0 && <label className="mt-6 flex items-start gap-3 text-sm"><input type="checkbox" checked={overlay} onChange={e => setOverlay(e.target.checked)} className="mt-1 accent-[#8e96ff]" />{fr ? "Afficher les régions suspectes en orange" : "Show suspicious regions in orange"}</label>}
            <details className="mt-6 text-xs text-white/55"><summary className="cursor-pointer">{fr ? "Diagnostics bruts pour les tests" : "Raw testing diagnostics"}</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black/20 p-3">{JSON.stringify({ ...result.diagnostics, models: [result.model, result.embeddingModel], neighbors: result.neighbors }, null, 2)}</pre></details>
          </>}
        </section>
      </div>
      {result && <form onSubmit={e => void feedback(e)} className="mt-7 rounded-[2rem] border border-black/10 bg-white p-6 sm:p-8"><h2 className="font-display text-2xl tracking-[-0.04em]">{fr ? "Quelle est son origine connue ?" : "What is its known origin?"}</h2><p className="mt-2 text-sm text-black/55">{fr ? "Indiquez uniquement une origine que vous connaissez. Ce retour ne rejoint pas automatiquement le corpus de référence." : "Only label images whose origin you know. This feedback is not automatically added to the reference corpus."}</p><div className="mt-5 flex flex-wrap gap-3">{(["real", "generated", "edited"] as const).map(label => <label key={label} className="flex cursor-pointer items-center gap-2 rounded-full border border-black/15 px-4 py-2 text-sm"><input type="radio" disabled={saving} name="truth" value={label} checked={truth === label} onChange={() => { setTruth(label); setSaved(false); }} />{label === "real" ? fr ? "Photo réelle" : "Real photo" : label === "generated" ? fr ? "Générée par IA" : "AI generated" : fr ? "Retouchée par IA" : "AI edited"}</label>)}</div><label className="mt-5 block text-sm">{fr ? "Note facultative (sans information personnelle)" : "Optional note (no personal information)"}<textarea disabled={saving} className="mt-2 block w-full rounded-xl border border-black/15 p-3" maxLength={500} rows={2} value={note} onChange={e => { setNote(e.target.value); setSaved(false); }} /></label><button className={`${button} mt-4`} disabled={saving || saved || !truth}>{saved && <Check size={16} />}{saved ? fr ? "Retour enregistré" : "Feedback saved" : saving ? fr ? "Enregistrement…" : "Saving…" : fr ? "Enregistrer mon retour" : "Save feedback"}</button></form>}
    </div>
  </main>;
}

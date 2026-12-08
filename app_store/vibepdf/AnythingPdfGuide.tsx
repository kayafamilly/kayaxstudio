"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, FilePlus2, Search, Send, X } from "lucide-react";
import { operations } from "../../desktop/engine/anythingpdf/operations.mjs";
import type { FileBridge } from "./FileTools";

const steps = [
  {
    icon: FilePlus2, fr: "Ajoutez vos fichiers", en: "Add your files",
    bodyFr: "Joignez un fichier ou un dossier, ou déposez-le dans la fenêtre. Pour retoucher un PDF déjà ouvert, vous pouvez partir directement de l’éditeur.",
    bodyEn: "Attach a file or folder, or drop it into the window. To edit a PDF that is already open, start from the editor.",
    exampleFr: "Convertis ces photos en un PDF A4.", exampleEn: "Combine these photos into one A4 PDF.",
  },
  {
    icon: Send, fr: "Dites ce que vous voulez", en: "Describe what you want",
    bodyFr: "Écrivez votre demande dans le chat. Précisez le format, les pages ou la taille souhaitée. L’agent peut enchaîner plusieurs opérations.",
    bodyEn: "Write your request in the chat. Specify the format, pages, or target size. The agent can chain several operations.",
    exampleFr: "Fusionne ces PDF, numérote les pages et vise 5 Mo.", exampleEn: "Merge these PDFs, number the pages, and aim for 5 MB.",
  },
  {
    icon: Check, fr: "Vérifiez, puis exportez", en: "Review, then export",
    bodyFr: "Relisez le plan ou l’aperçu avant de valider. Ouvrez le résultat dans AnythingFile, utilisez-le pour une nouvelle demande ou exportez-le.",
    bodyEn: "Review the plan or preview before approving. Open the result in AnythingFile, use it for another request, or export it.",
    exampleFr: "Dans le PDF ouvert, remplace le titre et garde la mise en page.", exampleEn: "Replace the title in the open PDF and keep the layout.",
  },
] as const;

const catalog = Object.entries(operations);
const groups = [
  { fr: "PDF", en: "PDF", tools: catalog.slice(0, 15) },
  { fr: "Images et scans", en: "Images and scans", tools: catalog.slice(15, 25) },
  { fr: "Documents et données", en: "Documents and data", tools: catalog.slice(25, 31) },
  { fr: "Signatures et Factur-X", en: "Signatures and Factur-X", tools: catalog.slice(31, 35) },
  { fr: "Audio et vidéo", en: "Audio and video", tools: catalog.slice(35) },
];
const editor = {
  fr: ["Poser des questions, résumer ou rechercher dans un PDF", "Ajouter, remplacer, déplacer ou supprimer du texte et des éléments", "Refondre une zone, une page ou un document entier", "Organiser, numéroter et extraire les pages", "Ajouter un filigrane ou modifier les métadonnées", "Remplir ou aplatir un formulaire interactif", "Placer une signature manuscrite"],
  en: ["Ask questions, summarize, or search a PDF", "Add, replace, move, or remove text and elements", "Redesign a region, a page, or an entire document", "Organize, number, or extract pages", "Add a watermark or edit metadata", "Fill or flatten an interactive form", "Place a handwritten signature"],
};
const secondary = "rounded-xl border border-[#dedaf4] bg-white px-3 py-2 text-sm font-medium text-[#312766] hover:bg-[#f3efff]";
const primary = "inline-flex items-center gap-2 rounded-xl bg-[#5142bb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#44349e]";
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function AnythingPdfGuide({ fr, bridge, disabled, onUsePrompt }: {
  fr: boolean; bridge: FileBridge; disabled: boolean; onUsePrompt?: (prompt: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const title = useId();
  const [mode, setMode] = useState<"tour" | "catalog">("tour");
  const [index, setIndex] = useState(0);
  const [query, setQuery] = useState("");
  const lang = fr ? "fr" : "en";
  const step = steps[index];
  const Icon = step.icon;
  const search = normalize(query);
  const matches = (label: string) => normalize(label).includes(search);
  const sections = [
    ...groups.map(group => ({ name: group[lang], labels: group.tools
      .filter(([id, tool]) => matches(`${tool.fr} ${tool.en} ${id.replaceAll("_", " ")}`))
      .map(([, tool]) => tool[lang]) })),
    { name: fr ? "Éditeur et agent PDF" : "PDF editor and agent", labels: editor[lang].filter(matches) },
  ].filter(group => group.labels.length);

  useEffect(() => {
    let active = true;
    void bridge.invoke("guide-status").then(seen => {
      if (active && !seen && !dialog.current?.open) dialog.current?.showModal();
    }).catch(() => {});
    return () => { active = false; };
  }, [bridge]);

  useEffect(() => {
    if (!dialog.current?.open || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = panel.current?.animate([
      { opacity: 0, transform: "translateY(9px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 240, easing: "ease-out" });
    return () => animation?.cancel();
  }, [index, mode]);

  function open(next: typeof mode) {
    setMode(next);
    setIndex(0);
    setQuery("");
    dialog.current?.showModal();
  }

  return <>
    <button className={secondary} type="button" disabled={disabled} onClick={() => open("catalog")}>
      <BookOpen className="mr-1 inline" size={16} aria-hidden="true" />{fr ? "Guide et capacités" : "Guide and capabilities"}
    </button>
    <dialog ref={dialog} aria-labelledby={title} onClose={() => { void bridge.invoke("guide-complete").catch(() => {}); }}
      className="m-auto max-h-[90dvh] w-[min(44rem,calc(100%_-_2rem))] overflow-auto overscroll-contain rounded-3xl border border-[#e3ddfa] bg-[#fcfbff] p-0 text-[#211b39] shadow-2xl backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-[#211b39]/55">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e8e3f8] bg-[#fcfbff] px-5 py-3 sm:px-7">
        <span className="text-sm font-semibold text-[#5142bb]">AnythingFile</span>
        <button className={secondary} type="button" aria-label={fr ? "Fermer le guide" : "Close guide"} onClick={() => dialog.current?.close()}><X size={17} /></button>
      </div>
      {mode === "tour" ? <section ref={panel} className="p-5 sm:p-7">
        <div className="rounded-2xl bg-gradient-to-br from-[#ece5ff] to-[#f6ecfa] p-5 sm:p-8">
          <span className="inline-flex rounded-xl bg-[#5142bb] p-3 text-white"><Icon size={24} aria-hidden="true" /></span>
          <p className="mt-4 text-sm font-semibold text-[#5142bb]">{fr ? "Étape" : "Step"} {index + 1} / {steps.length}</p>
          <h2 id={title} className="mt-1 text-3xl font-bold tracking-tight">{step[lang]}</h2>
          <p className="mt-3 max-w-lg leading-relaxed text-[#443b5d]" aria-live="polite">{fr ? step.bodyFr : step.bodyEn}</p>
        </div>
        <div className="mt-4 rounded-xl border border-[#e3ddfa] bg-white p-4">
          <p className="text-xs font-semibold text-[#5142bb]">{fr ? "Exemple de demande" : "Example request"}</p>
          <p className="mt-1 text-sm">{fr ? step.exampleFr : step.exampleEn}</p>
          {onUsePrompt && <button type="button" className="mt-2 text-sm font-semibold text-[#5142bb] underline" onClick={() => {
            dialog.current?.close();
            onUsePrompt(fr ? step.exampleFr : step.exampleEn);
          }}>{fr ? "Mettre cet exemple dans le chat" : "Put this example in the chat"}</button>}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={secondary} onClick={() => setMode("catalog")}>{fr ? "Voir toutes les capacités" : "See all capabilities"}</button>
          <div className="flex gap-2">
            {index > 0 && <button type="button" className={secondary} aria-label={fr ? "Étape précédente" : "Previous step"} onClick={() => setIndex(index - 1)}><ArrowLeft size={17} /></button>}
            <button type="button" className={primary} onClick={() => index + 1 < steps.length ? setIndex(index + 1) : dialog.current?.close()}>
              {index + 1 < steps.length ? fr ? "Suivant" : "Next" : fr ? "Commencer" : "Get started"}<ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section> : <section ref={panel} className="p-5 sm:p-7">
        <h2 id={title} className="text-3xl font-bold tracking-tight">{fr ? "Toutes les capacités" : "All capabilities"}</h2>
        <label className="mt-4 block text-sm font-medium">
          {fr ? "Rechercher une capacité" : "Search capabilities"}
          <span className="mt-1 flex items-center gap-2 rounded-xl border border-[#d8d0ef] bg-white px-3">
            <Search size={17} aria-hidden="true" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} className="min-w-0 flex-1 bg-transparent py-2 outline-none focus-visible:ring-2 focus-visible:ring-[#5142bb]" />
          </span>
        </label>
        <div className="mt-5 grid items-start gap-3 sm:grid-cols-2">
          {sections.map(group => <section key={group.name} className="rounded-2xl border border-[#e8e3f8] bg-white p-4">
            <h3 className="font-semibold text-[#5142bb]">{group.name}</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm">{group.labels.map(text => <li key={text}>{text}</li>)}</ul>
          </section>)}
        </div>
        {!sections.length && <p role="status" className="mt-3 text-sm">{fr ? "Aucune capacité ne correspond à la recherche." : "No capabilities match your search."}</p>}
        <button type="button" className={secondary + " mt-5"} onClick={() => { setIndex(0); setMode("tour"); }}>{fr ? "Revoir la visite" : "Replay the tour"}</button>
      </section>}
    </dialog>
  </>;
}

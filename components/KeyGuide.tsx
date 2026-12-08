"use client";

import { useState, type FormEvent } from "react";
import { Check, ClipboardPaste, Copy, ExternalLink, KeyRound } from "lucide-react";
import type { Locale } from "@/lib/site";

export const aiStudioUrl = "https://aistudio.google.com/api-keys";
const keyPattern = /^AIza[0-9A-Za-z_-]{30,}$/;

/**
 * The Google key guide shared by the site and Desktop: three gestures, plain words.
 * 1. Open Google. 2. Create and copy the key. 3. Paste it here: the clipboard is read on click.
 */
export function KeyGuide({ locale, onSaved, onUnauthorized }: {
  locale: Locale; onSaved: (keyHint: string | null) => void; onUnauthorized?: () => void;
}) {
  const fr = locale === "fr";
  const [opened, setOpened] = useState(false);
  const [manual, setManual] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(value: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/key", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: value.trim() }),
      });
      if (response.status === 401) { onUnauthorized?.(); return; }
      const result = await response.json().catch(() => ({})) as { keyHint?: string; error?: string };
      if (!response.ok) {
        setManual(true);
        setError(result.error === "INVALID_API_KEY"
          ? fr ? "Google refuse cette clé. Retournez sur Google, copiez-la à nouveau, puis réessayez." : "Google refused this key. Go back to Google, copy it again, then try once more."
          : fr ? "La clé n’a pas pu être vérifiée. Réessayez dans un instant." : "The key could not be checked. Try again in a moment.");
        return;
      }
      setKey("");
      onSaved(result.keyHint || null);
    } catch {
      setError(fr ? "Pas de connexion Internet. Réessayez dans un instant." : "No internet connection. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function paste() {
    setError("");
    let text = "";
    try { text = (await navigator.clipboard.readText()).trim(); } catch {
      // Some browsers refuse clipboard access: the field below does the same job.
      setManual(true);
      setError(fr ? "Collez votre clé dans le champ ci-dessous (Ctrl + V)." : "Paste your key in the box below (Ctrl + V).");
      return;
    }
    if (!text) {
      setManual(true);
      setError(fr ? "Rien à coller. Copiez d’abord votre clé sur Google (étape 2), ou collez-la dans le champ." : "Nothing to paste. First copy your key on Google (step 2), or paste it in the box.");
      return;
    }
    if (!keyPattern.test(text)) {
      setManual(true);
      setKey(text);
      setError(fr ? "Ce texte ne ressemble pas à une clé Google. Une clé commence par « AIza »." : "This text does not look like a Google key. A key starts with “AIza”.");
      return;
    }
    await save(text);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(key);
  }

  const steps = fr ? [
    { icon: ExternalLink, title: "Ouvrez Google", body: "Google fournit l’IA. C’est gratuit, sans carte bancaire. Connectez-vous avec votre compte Google (Gmail)." },
    { icon: Copy, title: "Créez et copiez votre clé", body: "Cliquez sur « Create API key », puis sur l’icône copier à côté de la clé." },
    { icon: ClipboardPaste, title: "Collez-la ici", body: "Revenez ici et cliquez sur « Coller ma clé ». C’est tout." },
  ] : [
    { icon: ExternalLink, title: "Open Google", body: "Google provides the AI. It is free, no card needed. Sign in with your Google (Gmail) account." },
    { icon: Copy, title: "Create and copy your key", body: "Click “Create API key”, then the copy icon next to the key." },
    { icon: ClipboardPaste, title: "Paste it here", body: "Come back here and click “Paste my key”. That’s it." },
  ];

  return <div className="space-y-4">
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map(({ icon: Icon, title, body }, index) => <li key={title} className={`rounded-2xl border p-4 ${index === (opened ? 1 : 0) ? "border-[#4c5cff] bg-[#eef0ff]" : "border-black/10 bg-white"}`}>
        <span className="flex items-center gap-2 text-xs font-bold text-[#4c5cff]"><span className="grid h-6 w-6 place-items-center rounded-full bg-[#4c5cff] text-white">{index + 1}</span><Icon size={15} /></span>
        <h3 className="mt-3 font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-black/65">{body}</p>
      </li>)}
    </ol>
    <div className="flex flex-wrap gap-3">
      <a href={aiStudioUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}
        className="inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white hover:bg-[#4c5cff]">
        {fr ? "Obtenir ma clé gratuite" : "Get my free key"}<ExternalLink size={15} />
      </a>
      <button type="button" onClick={() => void paste()} disabled={busy}
        className="inline-flex items-center gap-2 rounded-full bg-[#4c5cff] px-5 py-3 text-sm font-bold text-white hover:bg-[#3546e8] disabled:opacity-50">
        {busy ? <><Check size={15} />{fr ? "Vérification…" : "Checking…"}</> : <><ClipboardPaste size={15} />{fr ? "Coller ma clé" : "Paste my key"}</>}
      </button>
    </div>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {manual ? <form onSubmit={submit} className="flex flex-wrap gap-2">
      <label className="sr-only" htmlFor="google-key">{fr ? "Votre clé Google" : "Your Google key"}</label>
      <input id="google-key" type="password" autoComplete="off" required minLength={20} maxLength={512} value={key} onChange={(event) => setKey(event.target.value)}
        placeholder={fr ? "Collez votre clé ici (AIza…)" : "Paste your key here (AIza…)"} className="min-w-0 flex-1 rounded-xl border border-black/20 bg-white px-4 py-3 text-sm" />
      <button type="submit" disabled={busy} className="rounded-full border border-black/20 px-5 py-3 text-sm font-semibold disabled:opacity-50">{fr ? "Valider" : "Confirm"}</button>
    </form> : <button type="button" onClick={() => setManual(true)} className="text-sm font-semibold text-black/60 underline">{fr ? "Coller la clé à la main" : "Paste the key by hand"}</button>}
    <p className="flex items-start gap-2 text-xs leading-5 text-black/60"><KeyRound size={14} className="mt-0.5 shrink-0" />{fr ? "Votre clé reste privée. Vous pouvez la changer ou la retirer dans Réglages." : "Your key stays private. You can change or remove it in Settings."}</p>
  </div>;
}

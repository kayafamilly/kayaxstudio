"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, ExternalLink, KeyRound, MousePointer2, ShieldCheck, Sparkles } from "lucide-react";
import type { Locale } from "@/lib/site";
import { authClient } from "@/lib/auth-client";

const aiStudioUrl = "https://aistudio.google.com/api-keys";
const steps = ["open", "create", "copy", "connect"] as const;

export function OnboardingExperience({ locale, fromGmailVibe = false, fromVibePdf = false, fromDesktop = false }: { locale: Locale; fromGmailVibe?: boolean; fromVibePdf?: boolean; fromDesktop?: boolean }) {
  const fr = locale === "fr";
  const targetApp = fromVibePdf ? "VibePDF" : fromGmailVibe ? "GmailVibe" : "TestMe";
  const targetUrl = fromVibePdf ? `/${locale}/labs/vibepdf` : fromGmailVibe ? `/${locale}/labs/gmailvibe` : `/${locale}/labs`;
  const { data: session, isPending } = authClient.useSession();
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  const [key, setKey] = useState("");
  const [keyHint, setKeyHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session?.user) return;
    fetch("/api/account", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ keyHint: string | null }> : null)
      .then((account) => setKeyHint(account?.keyHint || null))
      .catch(() => undefined);
  }, [session?.user]);

  async function saveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.trim() }),
      });
      const result = await response.json() as { keyHint?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "KEY_FAILED");
      setKeyHint(result.keyHint || null);
      setKey("");
      setSaved(true);
    } catch {
      setError(fr ? "Ce code ne fonctionne pas. Copie à nouveau ta clé sur Google, puis réessaie." : "This code did not work. Copy your key from Google again and try once more.");
    } finally {
      setBusy(false);
    }
  }

  if (isPending) {
    return <main className="min-h-[70vh] bg-[#f4f1ea] pt-40 text-[#0d0e12]"><div className="editorial-container"><p className="eyebrow text-[#4c5cff]">kayaXlabs</p><p className="mt-5 font-display text-3xl">{fr ? "On prépare ton guide…" : "Getting your guide ready…"}</p></div></main>;
  }

  if (!session?.user) {
    return <main className="min-h-[70vh] bg-[#f4f1ea] pt-40 text-[#0d0e12]"><div className="editorial-container"><h1 className="max-w-2xl font-display text-5xl tracking-[-0.06em]">{fr ? "Connecte-toi pour continuer." : "Sign in to continue."}</h1><Link href={`/${locale}/account?mode=login${fromDesktop ? "&from=desktop" : fromVibePdf ? "&from=vibepdf" : fromGmailVibe ? "&from=gmailvibe" : ""}`} className="mt-8 inline-flex rounded-full bg-[#0d0e12] px-6 py-3 font-semibold text-white">{fr ? "Me connecter" : "Sign in"}</Link></div></main>;
  }

  const content = fr ? [
    { label: "Ouvrir", title: "Ouvre la page Google.", body: "Clique sur le bouton. Si Google te demande de te connecter, utilise ton compte Google. Tu arriveras directement au bon endroit.", action: "Aller sur Google" },
    { label: "Créer", title: "Crée ta clé.", body: "Clique sur « Créer une clé API ». Si Google te demande un nom, écris par exemple « kayaXlabs ». S’il propose un choix, garde celui déjà affiché. Tu vois déjà une clé ? Passe à l’étape suivante.", action: "J’ai ma clé" },
    { label: "Copier", title: "Copie le code.", body: "Clique sur l’icône de copie à côté de ta clé, ou sur « Copier la clé ». Ce code est personnel : ne le partage pas.", action: "J’ai copié le code" },
    { label: "Connecter", title: "Colle le code ici.", body: `Reviens sur kayaXstudio, colle le code dans le champ à droite, puis clique sur « Connecter et commencer ». Tu pourras alors essayer ${targetApp}.`, action: "Connecter et commencer" },
  ] : [
    { label: "Open", title: "Open the Google page.", body: "Click the button. If Google asks you to sign in, use your Google account. You’ll land in the right place.", action: "Go to Google" },
    { label: "Create", title: "Create your key.", body: "Click “Create API key”. If Google asks for a name, try “kayaXlabs”. If it shows a choice, keep the one already selected. Already see a key? Go to the next step.", action: "I have my key" },
    { label: "Copy", title: "Copy the code.", body: "Click the copy icon next to your key, or “Copy key”. This code is private: don’t share it.", action: "I copied the code" },
    { label: "Connect", title: "Paste the code here.", body: `Come back to kayaXstudio, paste the code into the box on the right, then click “Connect and start”. You can then try ${targetApp}.`, action: "Connect and start" },
  ];

  return <main className="min-h-screen overflow-hidden bg-[#f4f1ea] pt-28 text-[#0d0e12]">
    <div className="editorial-container pb-24">
      {fromDesktop
        ? <a href={`/${locale}/account/settings?desktop=return`} className="inline-flex items-center gap-2 text-xs font-semibold text-black/60 hover:text-black"><ArrowLeft size={14} />{fr ? "Retour à TestMe Desktop" : "Back to TestMe Desktop"}</a>
        : <Link href={targetUrl} className="inline-flex items-center gap-2 text-xs font-semibold text-black/50 hover:text-black"><ArrowLeft size={14} />{fromGmailVibe || fromVibePdf ? targetApp : fr ? "Retour aux Labs" : "Back to Labs"}</Link>}
      {fromDesktop && keyHint && <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-4">
        <p className="text-sm font-semibold">{fr ? "Votre clé Google AI Studio est prête." : "Your Google AI Studio key is ready."}</p>
        <a href={`/${locale}/account/settings?desktop=return`} className="rounded-full bg-[#4c5cff] px-4 py-2 text-sm font-semibold text-white">{fr ? "Reprendre l’entretien" : "Return to interview"}</a>
      </div>}

      <div className="relative mt-10 overflow-hidden rounded-[2.25rem] bg-[#0d0e12] px-6 py-8 text-white sm:px-10 sm:py-10 lg:px-12">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-44 h-96 w-96 rounded-full bg-[#4c5cff]/40 blur-[100px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-44 left-1/3 h-72 w-72 rounded-full bg-[#9aa2ff]/20 blur-[90px]" />
        <div className="relative flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <div className="max-w-3xl"><p className="eyebrow flex items-center gap-2 text-[#aab0ff]"><Sparkles size={14} />kayaXlabs / {fr ? "premiers pas" : "getting started"}</p><h1 className="mt-5 font-display text-[clamp(2.7rem,6vw,5.7rem)] leading-[0.98] tracking-[-0.065em]">{fr ? <>Active l’IA <span className="text-[#9fa8ff]">pour les Labs.</span></> : <>Turn on AI <span className="text-[#9fa8ff]">for the Labs.</span></>}</h1><p className="mt-5 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-base">{fr ? `Les tests kayaXstudio sont gratuits. Pour essayer ${targetApp}, active ton accès à l’IA de Google. Google te donnera un code personnel appelé « clé API ». Ouvre la page Google, suis les étapes ci-dessous, puis colle ce code ici. Tu seras prêt à tester l’app.` : `Trying kayaXstudio apps is free on our side. To try ${targetApp}, turn on your Google AI access. Google will give you a personal code called an “API key”. Open the Google page, follow the steps below, then paste the code here. You’ll be ready to try the app.`}</p></div>
          <a href={aiStudioUrl} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#0d0e12] transition-transform hover:-translate-y-0.5 hover:bg-[#e7e9ff]">{fr ? "Créer ma clé sur Google" : "Get my key from Google"}<ExternalLink size={16} /></a>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[0.82fr_1.18fr]">
        <section className="flex flex-col rounded-[2rem] border border-black/10 bg-white p-6 shadow-[0_20px_80px_-50px_rgba(13,14,18,0.18)] sm:p-8" aria-label={fr ? "Étapes du guide" : "Guide steps"}>
          <div className="flex items-center justify-between gap-3"><p className="eyebrow text-[#4c5cff]">{fr ? "Suis ces 4 étapes" : "Follow these 4 steps"}</p><span className="text-xs font-semibold text-black/45">{String(step + 1).padStart(2, "0")} / 04</span></div>
          <div className="mt-6 grid grid-cols-4 gap-2" role="tablist" aria-label={fr ? "Choisir une étape" : "Choose a step"}>{steps.map((id, index) => <button key={id} type="button" role="tab" aria-selected={step === index} onClick={() => setStep(index)} className="group flex min-w-0 flex-col items-center gap-2 text-center"><span className={`h-1.5 w-full rounded-full transition-colors ${index <= step ? "bg-[#4c5cff]" : "bg-black/10 group-hover:bg-black/25"}`} /><span className={`text-[0.65rem] font-bold sm:text-xs ${step === index ? "text-[#4c5cff]" : "text-black/45"}`}>{content[index].label}</span></button>)}</div>
          <AnimatePresence mode="wait" initial={false}><motion.div key={step} initial={false} animate={{ opacity: 1, y: 0 }} exit={reduceMotion ? undefined : { opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="flex flex-1 flex-col" aria-live="polite">
            <div className="mt-9 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef0ff] text-[#4c5cff]">{step === 0 ? <ExternalLink size={22} /> : step === 1 ? <KeyRound size={22} /> : step === 2 ? <Copy size={22} /> : <CheckCircle2 size={22} />}</div>
            <h2 className="mt-5 max-w-sm font-display text-[clamp(2rem,3vw,3rem)] leading-[1.02] tracking-[-0.055em]">{content[step].title}</h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-black/60 sm:text-base">{content[step].body}</p>
            {step === 1 && <button type="button" onClick={() => setStep(2)} className="mt-4 self-start text-sm font-semibold text-[#4c5cff] underline underline-offset-4">{fr ? "Tu as déjà une clé ? Passe à la copie" : "Already have a key? Skip to copying"}</button>}
            {step === 0 && <p className="mt-5 rounded-2xl bg-[#f4f1ea] p-4 text-xs leading-relaxed text-black/55">{fr ? "Google s’ouvre dans un nouvel onglet. Reviens ici quand tu auras copié le code." : "Google opens in a new tab. Come back here once you’ve copied the code."}</p>}
            {step === 3 && <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-black/50"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#4c5cff]" />{fr ? "Ta clé reste privée. Tu peux la changer ou la retirer dans Paramètres." : "Your key stays private. You can change or remove it in Settings."}</p>}
          </motion.div></AnimatePresence>
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-black/10 pt-6">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="inline-flex items-center gap-2 rounded-full border border-black/15 px-5 py-3 text-sm font-semibold hover:border-[#4c5cff]"><ArrowLeft size={15} />{fr ? "Précédent" : "Back"}</button>}
            {step === 0 ? <a href={aiStudioUrl} target="_blank" rel="noopener noreferrer" onClick={() => setStep(1)} className="inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white hover:bg-[#4c5cff]">{content[step].action}<ExternalLink size={15} /></a> : step < 3 ? <button type="button" onClick={() => setStep(step + 1)} className="inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white hover:bg-[#4c5cff]">{content[step].action}<ArrowRight size={15} /></button> : <a href="#connect-key" className="inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white hover:bg-[#4c5cff]">{fr ? "Aller au champ à remplir" : "Go to the box to fill in"}<ArrowRight size={15} /></a>}
          </div>
        </section>

        <section className="min-w-0" aria-label={fr ? "Aperçu interactif" : "Interactive preview"}>
          <div className="mb-3 flex items-center justify-between gap-3 px-1"><p className="eyebrow text-black/45">{fr ? "Regarde où cliquer" : "See where to click"}</p><span className="hidden items-center gap-1 text-xs text-black/45 sm:inline-flex"><MousePointer2 size={13} />{fr ? "Clique sur les zones éclairées" : "Click the highlighted areas"}</span></div>
          <AnimatePresence mode="wait" initial={false}><motion.div key={step} initial={false} animate={{ opacity: 1, scale: 1 }} exit={reduceMotion ? undefined : { opacity: 0, scale: 0.985 }} transition={{ duration: 0.24 }}>
            {step < 3 ? <StudioPreview step={step} fr={fr} onNext={() => setStep(Math.min(step + 1, 3))} /> : <div id="connect-key" className="flex min-h-[480px] flex-col justify-center overflow-hidden rounded-[2rem] border border-black/10 bg-[#e9ebff] p-5 sm:p-9">
              <div className="mx-auto w-full max-w-lg rounded-[1.75rem] bg-white p-6 shadow-[0_28px_80px_-35px_rgba(76,92,255,0.4)] sm:p-8"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef0ff] text-[#4c5cff]"><KeyRound size={19} /></span><div><p className="text-xs font-bold uppercase tracking-[0.13em] text-[#4c5cff]">kayaXlabs</p><h3 className="font-display text-2xl tracking-[-0.04em]">{fr ? "Colle ta clé ici" : "Paste your key here"}</h3></div></div>
                {saved ? <div className="mt-9"><CheckCircle2 size={42} className="text-emerald-600" /><h4 className="mt-4 font-display text-3xl tracking-[-0.05em]">{fr ? "C’est prêt !" : "You’re all set!"}</h4><p className="mt-2 text-sm text-black/60">{fr ? `Ton accès à l’IA est activé pour ${targetApp}. Tu peux maintenant l’essayer.` : `AI is ready for ${targetApp}. You can try it now.`}</p><Link href={targetUrl} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white">{fromVibePdf ? fr ? "Ouvrir VibePDF" : "Open VibePDF" : fromGmailVibe ? fr ? "Ouvrir GmailVibe" : "Open GmailVibe" : fr ? "Retour aux Labs" : "Back to Labs"}<ArrowRight size={16} /></Link></div> : <form onSubmit={saveKey} className="mt-8"><label htmlFor="gemini-key" className="block text-sm font-semibold">{fr ? "Le code que tu as copié sur Google" : "The code you copied from Google"}</label><input id="gemini-key" type="password" autoComplete="off" required minLength={20} value={key} onChange={(event) => setKey(event.target.value)} placeholder={fr ? "Colle ton code ici" : "Paste your code here"} className="mt-3 w-full rounded-2xl border border-black/15 bg-[#f7f7fb] px-4 py-4 text-sm outline-none focus:border-[#4c5cff]" /><button type="submit" disabled={busy} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#4c5cff] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#3546e8] disabled:opacity-50"><Check size={17} />{busy ? fr ? "On vérifie ton code…" : "Checking your code…" : content[step].action}</button>{error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}</form>}
                {keyHint && !saved && <p className="mt-4 text-xs text-black/45">{fr ? "Tu as déjà une clé enregistrée" : "You already have a saved key"} ···· {keyHint}</p>}
              </div>
            </div>}
          </motion.div></AnimatePresence>
          <p className="mt-4 px-1 text-xs leading-relaxed text-black/45">{fr ? "Cet écran te montre où cliquer. Pour créer ta vraie clé, utilise l’onglet Google ouvert avec le bouton." : "This screen shows you where to click. To create your real key, use the Google tab opened by the button."}</p>
        </section>
      </div>

      <div className="mt-8 flex flex-col justify-between gap-4 rounded-[1.5rem] border border-black/10 bg-white/60 p-5 text-xs leading-relaxed text-black/55 sm:flex-row sm:items-center sm:px-7"><p className="max-w-3xl">{fr ? "Les tests sont gratuits chez kayaXstudio. Google propose un accès gratuit limité ; selon les réglages de ton compte, Google peut aussi te facturer. Vérifie ce point sur Google avant de créer ta clé." : "Trying the apps is free on kayaXstudio. Google offers limited free access; depending on your account settings, Google may also charge you. Check this on Google before creating your key."}</p><Link href={`/${locale}/labs/privacy`} className="shrink-0 font-semibold text-[#4c5cff] underline underline-offset-4">{fr ? "Confidentialité" : "Privacy"}</Link></div>
    </div>
  </main>;
}

function StudioPreview({ step, fr, onNext }: { step: number; fr: boolean; onNext: () => void }) {
  const highlight = "border-[#9fa8ff] bg-[#4c5cff]/20 shadow-[0_0_0_4px_rgba(76,92,255,0.25),0_0_30px_rgba(76,92,255,0.3)]";
  return <div className="relative min-h-[480px] overflow-hidden rounded-[2rem] border border-[#2d2f35] bg-[#18191d] text-[#eef0f8] shadow-[0_28px_90px_-42px_rgba(13,14,18,0.65)]">
    <div className="flex h-11 items-center gap-2 border-b border-white/10 bg-[#202126] px-4"><span className="h-2 w-2 rounded-full bg-[#ff7772]" /><span className="h-2 w-2 rounded-full bg-[#f7c76a]" /><span className="h-2 w-2 rounded-full bg-[#73c58c]" /><span className="ml-3 min-w-0 flex-1 truncate rounded-md bg-[#2e3037] px-3 py-1 text-center text-[0.65rem] text-white/50">aistudio.google.com/api-keys</span><ExternalLink size={12} className="ml-1 text-white/40" /></div>
    <div className="flex min-h-[436px]"><aside className="hidden w-36 shrink-0 border-r border-white/10 p-3 text-[0.65rem] sm:block"><p className="mb-6 text-sm font-semibold tracking-tight text-white">Google AI Studio</p><p className="px-2 text-white/45">Dashboard</p><p className="mt-5 px-2 text-[0.55rem] uppercase tracking-[0.15em] text-white/30">{fr ? "Projet" : "Project"}</p><button type="button" onClick={onNext} className={`mt-2 w-full rounded-lg border px-2 py-2 text-left font-semibold ${step === 0 ? highlight : "border-transparent bg-white/10"}`}>⚿ &nbsp; {fr ? "Clés API" : "API Keys"}</button><p className="mt-2 px-2 text-white/45">▣ &nbsp; {fr ? "Projets" : "Projects"}</p><p className="mt-8 px-2 text-white/35">{fr ? "Utilisation" : "Usage"}</p></aside>
      <div className="min-w-0 flex-1 p-4 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-[#9fa8ff]">Google AI Studio</p><h3 className="font-display text-xl tracking-[-0.04em] sm:text-2xl">{fr ? "Clés API" : "API Keys"}</h3></div><button type="button" onClick={onNext} className={`rounded-xl border px-3 py-2 text-[0.65rem] font-bold transition-transform hover:scale-[1.03] sm:text-xs ${step === 0 ? highlight : "border-white/10 bg-[#32343a]"}`}>＋ {fr ? "Créer une clé API" : "Create API key"}</button></div>
        <div className="mt-8 flex items-center gap-2 text-[0.65rem] text-white/55"><span>{fr ? "Grouper par" : "Group by"}</span><span className="rounded-full bg-white/10 px-3 py-1.5 text-white/90">● {fr ? "Clé API" : "API key"}</span><span className="rounded-full border border-white/10 px-3 py-1.5">{fr ? "Projet" : "Project"}</span></div>
        <div className="mt-8 grid grid-cols-[1fr_1fr_auto] gap-3 border-b border-white/10 pb-3 text-[0.62rem] text-white/40"><span>{fr ? "Clé" : "Key"}</span><span>{fr ? "Projet" : "Project"}</span><span>{fr ? "Copier" : "Copy"}</span></div>
        <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-3 border-b border-white/10 py-4 text-xs"><span className="truncate text-[#9fa8ff]">···7K9P</span><span className="truncate text-white/75">{fr ? "Mon projet Gemini" : "My Gemini Project"}</span><button type="button" onClick={onNext} aria-label={fr ? "Afficher la copie de la clé dans la démonstration" : "Show key copying in the demo"} className={`rounded-lg border p-2 ${step === 2 ? highlight : "border-transparent"}`}><Copy size={14} /></button></div>
        <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-3 py-4 text-xs"><span className="truncate text-[#9fa8ff]">···2M4R</span><span className="truncate text-white/75">{fr ? "Projet personnel" : "Personal project"}</span><Copy size={14} className="text-white/45" /></div>
      </div></div>
    {step > 0 && <div className="absolute inset-11 flex items-center justify-center bg-[#07080b]/65 p-4 backdrop-blur-[3px]"><div className="w-full max-w-[420px] rounded-[1.25rem] border border-white/10 bg-[#25262b] p-5 shadow-2xl sm:p-6">{step === 1 ? <><p className="font-semibold">{fr ? "Créer une clé" : "Create a key"}</p><label className="mt-5 block text-[0.7rem] text-white/65">{fr ? "Donnez un nom à votre clé" : "Name your key"}<span className="mt-2 block rounded-lg border border-white/10 bg-[#1c1d21] px-3 py-2.5 text-sm text-white/90">kayaXlabs</span></label><label className="mt-4 block text-[0.7rem] text-white/65">{fr ? "Choisissez un projet" : "Choose a project"}<span className="mt-2 block rounded-lg bg-[#32343a] px-3 py-2.5 text-sm text-white/90">{fr ? "Mon projet Gemini" : "My Gemini Project"}⌄</span></label><button type="button" onClick={onNext} className={`mt-6 ml-auto block rounded-xl border px-4 py-2.5 text-xs font-bold ${highlight}`}>{fr ? "Créer une clé" : "Create a key"}</button></> : <><p className="font-semibold">{fr ? "Détails de la clé API" : "API key details"}</p><p className="mt-5 text-[0.7rem] text-white/55">{fr ? "Clé API · exemple fictif" : "API key · fictional example"}</p><div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#1c1d21] px-3 py-3"><span className="truncate font-mono text-xs text-white/65">•••• •••• •••• 7K9P</span><button type="button" onClick={onNext} aria-label={fr ? "Copier dans la démonstration" : "Copy in the demo"} className={`rounded-lg border p-2 ${highlight}`}><Copy size={15} /></button></div><p className="mt-4 text-xs text-white/45">{fr ? "Copiez la vraie clé dans Google AI Studio." : "Copy the real key in Google AI Studio."}</p><button type="button" onClick={onNext} className={`mt-6 ml-auto block rounded-xl border px-4 py-2.5 text-xs font-bold ${highlight}`}>{fr ? "Copier la clé" : "Copy key"}</button></>}</div></div>}
    <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-white/15 bg-[#101114]/85 px-3 py-1.5 text-[0.6rem] font-bold uppercase tracking-[0.12em] text-[#aab0ff]">{fr ? "Simulation" : "Demo"}</div>
  </div>;
}

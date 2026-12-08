"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import type { Locale } from "@/lib/site";
import { authClient } from "@/lib/auth-client";
import { KeyGuide } from "./KeyGuide";

export function OnboardingExperience({ locale, fromGmailVibe = false, fromVibePdf = false, fromDesktop = false }: { locale: Locale; fromGmailVibe?: boolean; fromVibePdf?: boolean; fromDesktop?: boolean }) {
  const fr = locale === "fr";
  const targetApp = fromVibePdf ? "AnythingFile" : fromGmailVibe ? "GmailVibe" : "TestMe";
  const targetUrl = fromVibePdf ? `/${locale}/labs/vibepdf` : fromGmailVibe ? `/${locale}/labs/gmailvibe` : `/${locale}/labs`;
  const backUrl = fromDesktop ? `/${locale}/account/settings?desktop=return` : targetUrl;
  const { data: session, isPending } = authClient.useSession();
  const [keyHint, setKeyHint] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!session?.user) return;
    fetch("/api/account", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ keyHint: string | null }> : null)
      .then((account) => setKeyHint(account?.keyHint || null))
      .catch(() => undefined);
  }, [session?.user]);

  if (isPending) {
    return <main className="min-h-[70vh] bg-[#f4f1ea] pt-40 text-[#0d0e12]"><div className="editorial-container"><p className="mt-5 font-display text-3xl">{fr ? "Chargement…" : "Loading…"}</p></div></main>;
  }

  if (!session?.user) {
    return <main className="min-h-[70vh] bg-[#f4f1ea] pt-40 text-[#0d0e12]"><div className="editorial-container"><h1 className="max-w-2xl font-display text-5xl tracking-[-0.06em]">{fr ? "Connectez-vous pour continuer." : "Sign in to continue."}</h1><Link href={`/${locale}/account?mode=login${fromDesktop ? "&from=desktop" : fromVibePdf ? "&from=vibepdf" : fromGmailVibe ? "&from=gmailvibe" : ""}`} className="mt-8 inline-flex rounded-full bg-[#0d0e12] px-6 py-3 font-semibold text-white">{fr ? "Me connecter" : "Sign in"}</Link></div></main>;
  }

  return <main className="min-h-screen bg-[#f4f1ea] pt-28 text-[#0d0e12]">
    <div className="editorial-container pb-24">
      <Link href={backUrl} className="inline-flex items-center gap-2 text-xs font-semibold text-black/60 hover:text-black"><ArrowLeft size={14} />{fr ? `Retour à ${targetApp}` : `Back to ${targetApp}`}</Link>
      <div className="relative mt-8 overflow-hidden rounded-[2.25rem] bg-[#0d0e12] px-6 py-8 text-white sm:px-10 sm:py-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-44 h-96 w-96 rounded-full bg-[#4c5cff]/40 blur-[100px]" />
        <p className="relative flex items-center gap-2 text-sm font-semibold text-[#aab0ff]"><Sparkles size={14} />{fr ? "Premiers pas" : "Getting started"}</p>
        <h1 className="relative mt-4 font-display text-[clamp(2.4rem,5vw,4.6rem)] leading-[0.98] tracking-[-0.06em]">{fr ? "Ajoutez votre clé Google gratuite." : "Add your free Google key."}</h1>
        <p className="relative mt-4 max-w-2xl text-base leading-relaxed text-white/70">{fr ? `${targetApp} utilise l’IA de Google. Elle est gratuite : il vous faut juste une clé, comme un code d’accès. Trois gestes suffisent.` : `${targetApp} uses Google’s AI. It is free: you just need a key, like an access code. Three steps are enough.`}</p>
      </div>
      <section className="mt-8 rounded-[2rem] border border-black/10 bg-white/70 p-6 sm:p-8" aria-label={fr ? "Guide de la clé Google" : "Google key guide"}>
        {saved ? <div>
          <CheckCircle2 size={42} className="text-emerald-600" />
          <h2 className="mt-4 font-display text-3xl tracking-[-0.05em]">{fr ? "C’est prêt !" : "You’re all set!"}</h2>
          <p className="mt-2 text-sm text-black/65">{fr ? `L’IA est activée pour ${targetApp}.` : `AI is on for ${targetApp}.`}</p>
          <Link href={backUrl} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-bold text-white">{fr ? `Ouvrir ${targetApp}` : `Open ${targetApp}`}<ArrowRight size={16} /></Link>
        </div> : <>
          {keyHint && <p className="mb-4 text-sm text-black/60">{fr ? "Vous avez déjà une clé enregistrée" : "You already have a saved key"} ···· {keyHint}</p>}
          <KeyGuide locale={locale} onSaved={(hint) => { setKeyHint(hint); setSaved(true); }} />
        </>}
      </section>
      <p className="mt-6 text-xs text-black/55"><Link href={`/${locale}/labs/privacy`} className="font-semibold text-[#4c5cff] underline underline-offset-4">{fr ? "Confidentialité" : "Privacy"}</Link></p>
    </div>
  </main>;
}

"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { desktopAccountName, desktopAccountQuery } from "@/lib/desktop-account";
import type { Locale } from "@/lib/site";
import { KeyGuide } from "./KeyGuide";

const button = "inline-flex rounded-full bg-[#0d0e12] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50";

export function DesktopKeyGuide({ locale, app, required }: { locale: Locale; app: string; required: boolean }) {
  const fr = locale === "fr";
  const home = `/${locale}/account`;
  const returnUrl = home + "?desktop=return";
  const loginUrl = `${home}?mode=login&${desktopAccountQuery(app)}`;
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const keyGuide = user ? `kayax-desktop-key-guide:${user.id}` : "";
  const [loaded, setLoaded] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user?.emailVerified) return;
    const controller = new AbortController();
    setLoaded(false);
    setStatusError(false);
    void fetch("/api/account", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE");
      const account = await response.json() as { keyHint: string | null };
      if (controller.signal.aborted) return;
      let skipped = false;
      try { skipped = localStorage.getItem(keyGuide) === "later"; } catch { /* The guide is usable without storage. */ }
      if (!required && (account.keyHint || skipped)) window.location.replace(returnUrl);
      else setLoaded(true);
    }).catch(() => {
      if (!controller.signal.aborted) setStatusError(true);
    });
    return () => controller.abort();
  }, [user?.emailVerified, keyGuide, required, returnUrl]);

  return <main className="min-h-screen bg-[#f4f1ea] p-8 text-[#0d0e12] sm:p-14">
    <section className="mx-auto max-w-3xl rounded-[2rem] border border-black/10 bg-white/75 p-7 sm:p-10">
      <p className="text-sm font-semibold text-[#4c5cff]">kayaXstudio Desktop</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight">{fr ? "Ajoutez votre clé Google gratuite" : "Add your free Google key"}</h1>
      {isPending || (user?.emailVerified && !loaded && !statusError) ? (
        <p role="status" className="mt-5">{fr ? "Vérification du compte…" : "Checking your account…"}</p>
      ) : !user?.emailVerified ? (
        <a href={loginUrl} className={`${button} mt-6`}>{fr ? "Se connecter" : "Sign in"}</a>
      ) : statusError ? (
        <><p role="alert" className="mt-5">{fr ? "Votre compte est momentanément indisponible." : "Your account is temporarily unavailable."}</p>
          <button type="button" className={`${button} mt-5`} onClick={() => window.location.reload()}>{fr ? "Réessayer" : "Try again"}</button></>
      ) : saved ? (
        <><p role="status" className="mt-5">{fr ? "Votre clé est connectée." : "Your key is connected."}</p>
          <a href={returnUrl} className={`${button} mt-5`}>{fr ? `Revenir à ${desktopAccountName(app)}` : `Return to ${desktopAccountName(app)}`}</a></>
      ) : (
        <>
          <p className="mt-5 text-sm leading-6 text-black/75">{fr ? "Les apps utilisent l’IA de Google. Elle est gratuite : il vous faut juste une clé, comme un code d’accès. Trois gestes suffisent." : "The apps use Google’s AI. It is free: you just need a key, like an access code. Three steps are enough."}</p>
          <div className="mt-6"><KeyGuide locale={locale} onSaved={() => setSaved(true)} onUnauthorized={() => window.location.assign(loginUrl)} /></div>
          <a href={returnUrl} className="mt-6 inline-block text-sm font-semibold underline" onClick={() => {
            try { localStorage.setItem(keyGuide, "later"); } catch { /* Navigation is still available. */ }
          }}>{fr ? "Plus tard" : "Later"}</a>
          <p className="mt-2 text-xs text-black/65">{fr ? "Vous pourrez utiliser les outils sans IA et ajouter votre clé plus tard." : "You can use the tools without AI and add your key later."}</p>
        </>
      )}
    </section>
  </main>;
}

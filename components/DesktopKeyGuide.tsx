"use client";

import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { desktopAccountName, desktopAccountQuery } from "@/lib/desktop-account";
import type { Locale } from "@/lib/site";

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
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/key", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.trim() }),
      });
      if (response.status === 401) { window.location.assign(loginUrl); return; }
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        setError(result.error === "INVALID_API_KEY"
          ? fr ? "Cette clé a été refusée par Google. Vérifiez la clé copiée dans Google AI Studio." : "Google rejected this key. Check the key you copied from Google AI Studio."
          : fr ? "La clé n’a pas pu être vérifiée. Réessayez dans un instant." : "The key could not be verified. Try again in a moment.");
        return;
      }
      setKey("");
      setSaved(true);
    } catch {
      setError(fr ? "Connexion indisponible. Réessayez dans un instant." : "Connection unavailable. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-[#f4f1ea] p-8 text-[#0d0e12] sm:p-14">
    <section className="mx-auto max-w-xl rounded-[2rem] border border-black/10 bg-white/75 p-7 sm:p-10">
      <p className="text-sm font-semibold text-[#4c5cff]">kayaXstudio Desktop</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight">{fr ? "Configurer votre clé Google AI Studio" : "Set up your Google AI Studio key"}</h1>
      {isPending || (user?.emailVerified && !loaded && !statusError) ? (
        <p role="status" className="mt-5">{fr ? "Vérification du compte…" : "Checking your account…"}</p>
      ) : !user?.emailVerified ? (
        <a href={loginUrl} className={`${button} mt-6`}>{fr ? "Se connecter avec une adresse email validée" : "Sign in with a verified email address"}</a>
      ) : statusError ? (
        <><p role="alert" className="mt-5">{fr ? "Votre compte est momentanément indisponible." : "Your account is temporarily unavailable."}</p>
          <button type="button" className={`${button} mt-5`} onClick={() => window.location.reload()}>{fr ? "Réessayer" : "Try again"}</button></>
      ) : saved ? (
        <><p role="status" className="mt-5">{fr ? "Votre clé est connectée." : "Your key is connected."}</p>
          <a href={returnUrl} className={`${button} mt-5`}>{fr ? `Revenir à ${desktopAccountName(app)}` : `Return to ${desktopAccountName(app)}`}</a></>
      ) : (
        <>
          <p className="mt-5 text-sm leading-6 text-black/75">{fr ? "Votre clé personnelle permet d’utiliser les fonctions Gemini. Créez-la dans Google AI Studio, puis copiez-la dans le champ ci-dessous." : "Your personal key enables Gemini features. Create it in Google AI Studio, then copy it into the field below."}</p>
          <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm font-semibold text-[#383dc4] underline">{fr ? "Créer ma clé dans Google AI Studio" : "Create my key in Google AI Studio"}</a>
          <form onSubmit={save} className="mt-7 space-y-3">
            <label className="block text-sm font-semibold" htmlFor="desktop-gemini-key">{fr ? "Votre clé API" : "Your API key"}</label>
            <input id="desktop-gemini-key" className="w-full rounded-xl border border-black/20 bg-white px-4 py-3" type="password" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} minLength={20} maxLength={512} required />
            <button className={button} type="submit" disabled={busy}>{busy ? fr ? "Vérification…" : "Checking…" : fr ? "Connecter ma clé" : "Connect my key"}</button>
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          </form>
          <a href={returnUrl} className="mt-6 inline-block text-sm font-semibold underline" onClick={() => {
            try { localStorage.setItem(keyGuide, "later"); } catch { /* Navigation is still available. */ }
          }}>{fr ? "Plus tard" : "Later"}</a>
          <p className="mt-2 text-xs text-black/65">{fr ? "Vous pourrez utiliser les outils locaux et ajouter votre clé quand vous aurez besoin de Gemini." : "You can use local tools and add your key when you need Gemini."}</p>
        </>
      )}
    </section>
  </main>;
}

"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Mail, ThumbsUp, Trash2 } from "lucide-react";
import type { Locale } from "@/lib/site";
import { authClient } from "@/lib/auth-client";
import { desktopAccountQuery } from "@/lib/desktop-account";

type Screen = "account" | "settings";
type OwnReview = { id: string; app: string; quote: string; author: string; createdAt: number };
type AccountData = {
  user: { name: string; email: string; acquisitionSource: string; newsletterConsent: boolean };
  keyHint: string | null;
  trialUsed: boolean;
  likedProjects: string[];
  reviews: OwnReview[];
};

const field = "w-full rounded-2xl border border-black/15 bg-white/70 px-5 py-3.5 text-sm outline-none focus:border-[#4c5cff]";
const primary = "inline-flex items-center justify-center gap-2 rounded-full bg-[#0d0e12] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4c5cff] disabled:opacity-45";
const secondary = "inline-flex items-center justify-center gap-2 rounded-full border border-black/15 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-[#4c5cff] hover:text-[#4c5cff] disabled:opacity-45";

async function accountDestination(home: string, fromGmailVibe = false, fromVibePdf = false, fromDesktop = false): Promise<string> {
  if (fromDesktop) return `${home}/onboarding?from=desktop`;
  const app = fromVibePdf ? "vibepdf" : fromGmailVibe ? "gmailvibe" : "";
  try {
    const response = await fetch("/api/account", { cache: "no-store" });
    if (!response.ok) return `${home}/settings`;
    const account = await response.json() as { keyHint: string | null };
    return account.keyHint ? app ? `${home.slice(0, -"/account".length)}/labs/${app}` : `${home}/settings` : `${home}/onboarding${app ? `?from=${app}` : ""}`;
  } catch {
    return `${home}/settings`;
  }
}

export function AccountExperience({ locale, screen, initialMode = "signup", fromGmailVibe = false, fromVibePdf = false, fromDesktop = false, fromDesktopLocal = false, desktopApp, resumeDesktop = false }: { locale: Locale; screen: Screen; initialMode?: "signup" | "login" | "forgot" | "reset"; fromGmailVibe?: boolean; fromVibePdf?: boolean; fromDesktop?: boolean; fromDesktopLocal?: boolean; desktopApp?: string; resumeDesktop?: boolean }) {
  const fr = locale === "fr";
  const router = useRouter();
  const home = `/${locale}/account`;
  const nativeDesktop = desktopApp !== undefined;
  const fromQuery = nativeDesktop ? `?${desktopAccountQuery(desktopApp)}` : fromDesktopLocal ? "?from=desktop-local" : fromDesktop ? "?from=desktop" : fromVibePdf ? "?from=vibepdf" : fromGmailVibe ? "?from=gmailvibe" : "";
  const desktopReturn = `${home}/settings?desktop=return`;
  const desktopGuide = `${home}/onboarding${fromQuery}`;
  const desktopVerification = nativeDesktop ? `${home}/desktop-verified${fromQuery}` : undefined;
  const { data: session, isPending } = authClient.useSession();
  const [mode, setMode] = useState<"signup" | "login" | "forgot" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [source, setSource] = useState<"instagram" | "internet" | "youtube" | "friends" | "other">("instagram");
  const [newsletter, setNewsletter] = useState(false);
  const [account, setAccount] = useState<AccountData | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (screen !== "account" || !session?.user) return;
    if (nativeDesktop) {
      if (session.user.emailVerified) window.location.replace(desktopGuide);
      return;
    }
    if (fromDesktopLocal) {
      if (session.user.emailVerified) window.location.replace(desktopReturn);
      return;
    }
    let active = true;
    void accountDestination(home, fromGmailVibe, fromVibePdf, fromDesktop).then((destination) => { if (active) router.replace(destination); });
    return () => { active = false; };
  }, [screen, session?.user, home, router, fromGmailVibe, fromVibePdf, fromDesktop, fromDesktopLocal, desktopReturn, desktopGuide, nativeDesktop]);

  useEffect(() => {
    if (!session?.user || screen === "account") return;
    fetch("/api/account", { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE"); return response.json() as Promise<AccountData>; })
      .then(setAccount)
      .catch(() => setError(fr ? "Votre compte est momentanément indisponible." : "Your account is temporarily unavailable."));
  }, [session?.user, screen, fr]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      if (mode === "signup") {
        const callbackURL = desktopVerification ?? (fromDesktopLocal ? `${home}?mode=login&from=desktop-local` : `${home}/onboarding${fromQuery}`);
        const result = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, acquisitionSource: source, newsletterConsent: newsletter, callbackURL });
        if (result.error) throw new Error(result.error.message || "SIGNUP_FAILED");
        setMessage(fr ? "Compte créé. Ouvrez l’email de validation envoyé par kayaXstudio, puis revenez ici." : "Account created. Open the verification email from kayaXstudio, then come back here.");
      } else if (mode === "login") {
        const result = await authClient.signIn.email({ email: email.trim(), password, callbackURL: desktopVerification });
        if (result.error) {
          if (result.error.code === "EMAIL_NOT_VERIFIED") setMessage(fr ? "Validez votre adresse email avec le lien que nous venons d’envoyer." : "Verify your email with the link we just sent.");
          else throw new Error(result.error.message || "LOGIN_FAILED");
        } else if (nativeDesktop) window.location.replace(desktopGuide);
        else if (fromDesktopLocal) window.location.replace(desktopReturn);
        else router.push(await accountDestination(home, fromGmailVibe, fromVibePdf, fromDesktop));
      } else if (mode === "forgot") {
        const result = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${home}?mode=reset${fromQuery.replace("?", "&")}` });
        if (result.error) throw new Error(result.error.message || "RESET_FAILED");
        setMessage(fr ? "Si ce compte existe, un email de réinitialisation vient d’être envoyé." : "If this account exists, a password reset email has been sent.");
      } else {
        const token = new URLSearchParams(window.location.search).get("token") || "";
        if (!token) throw new Error("MISSING_TOKEN");
        const result = await authClient.resetPassword({ token, newPassword: password });
        if (result.error) throw new Error(result.error.message || "RESET_FAILED");
        setMode("login"); setPassword("");
        setMessage(fr ? "Mot de passe modifié. Vous pouvez vous connecter." : "Password changed. You can sign in.");
      }
    } catch {
      setError(fr ? "L’opération n’a pas abouti. Vérifiez les informations et réessayez." : "That did not work. Check your details and try again.");
    } finally { setBusy(false); }
  }

  async function removeKey() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/account/key", { method: "DELETE" });
      if (!response.ok) throw new Error("KEY_REMOVE_FAILED");
      setAccount((previous) => previous ? { ...previous, keyHint: null } : previous);
    } catch { setError(fr ? "Impossible de supprimer la clé pour le moment." : "Could not remove the key right now."); }
    finally { setBusy(false); }
  }

  async function changeNewsletter() {
    if (!account) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newsletterConsent: !account.user.newsletterConsent }) });
      if (!response.ok) throw new Error("NEWSLETTER_FAILED");
      setAccount({ ...account, user: { ...account.user, newsletterConsent: !account.user.newsletterConsent } });
    } catch { setError(fr ? "L’abonnement n’a pas pu être modifié. Réessayez." : "Could not update your subscription. Please try again."); }
    finally { setBusy(false); }
  }

  async function removeReview(id: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/account/reviews/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("REVIEW_DELETE_FAILED");
      setAccount((previous) => previous ? { ...previous, reviews: previous.reviews.filter((review) => review.id !== id) } : previous);
    } catch { setError(fr ? "Cet avis n’a pas pu être retiré." : "Could not remove this review."); }
    finally { setBusy(false); }
  }

  if (screen !== "account" && !isPending && !session?.user) {
    return <main className="editorial-container min-h-[70vh] pt-36"><h1 className="font-display text-5xl">{fr ? "Connectez-vous pour continuer" : "Sign in to continue"}</h1><Link className={`${primary} mt-8`} href={`${home}?mode=login${nativeDesktop ? "&" + desktopAccountQuery(desktopApp) : ""}`}>{fr ? "Connexion" : "Sign in"}</Link></main>;
  }

  return <main className="min-h-screen bg-[#f4f1ea] pt-32 text-[#0d0e12]"><div className="editorial-container pb-24">
    {nativeDesktop ? <a href={`${home}?desktop=return`} className="text-xs font-semibold text-black/50 hover:text-black">← {fr ? "Retour à Desktop" : "Back to Desktop"}</a> :
      <Link href={`/${locale}/labs`} className="text-xs font-semibold text-black/50 hover:text-black">← {fr ? "Retour aux Labs" : "Back to Labs"}</Link>}
    {screen === "account" ? <div className="mt-14 grid gap-12 lg:grid-cols-[1fr_0.85fr]">
      <div><p className="eyebrow text-[#4c5cff]">kayaXstudio</p><h1 className="mt-5 max-w-xl font-display text-[clamp(3.2rem,7vw,6rem)] leading-[0.96] tracking-[-0.07em]">{fr ? "Un compte, toutes vos idées à tester." : "One account, more ideas to try."}</h1><p className="mt-7 max-w-xl text-lg leading-relaxed text-black/60">{nativeDesktop || fromDesktopLocal ? fr ? "Connectez-vous avec votre compte kayaXstudio vérifié pour continuer à utiliser cette application sur votre PC." : "Sign in with your verified kayaXstudio account to keep using this app on your PC." : fromVibePdf ? fr ? "Pour continuer avec VibePDF après votre premier essai Labs, connectez-vous et ajoutez votre propre clé Google AI Studio." : "To continue with VibePDF after your first Labs trial, sign in and add your own Google AI Studio key." : fromGmailVibe ? fr ? "Pour continuer avec GmailVibe après votre premier essai, créez votre compte et connectez votre propre clé Google AI Studio." : "To continue with GmailVibe after your first try, create an account and connect your own Google AI Studio key." : fr ? "Essayez TestMe une première fois, puis créez votre compte pour continuer avec votre propre clé Google AI Studio." : "Try TestMe once, then create your account to continue with your own Google AI Studio key."}</p></div>
      <section className="rounded-[2rem] border border-black/10 bg-white/70 p-7 sm:p-9">
        <div className="mb-7 flex flex-wrap gap-3">{(["signup", "login"] as const).map((item) => <button key={item} type="button" onClick={() => { setMode(item); setError(""); setMessage(""); }} className={`${mode === item ? "bg-[#0d0e12] text-white" : "border border-black/15"} rounded-full px-5 py-2 text-sm font-semibold`}>{item === "signup" ? fr ? "Inscription" : "Sign up" : fr ? "Connexion" : "Sign in"}</button>)}</div>
        <h2 className="font-display text-3xl tracking-[-0.05em]">{mode === "signup" ? fr ? "Créer mon compte" : "Create my account" : mode === "login" ? fr ? "Me connecter" : "Sign in" : mode === "forgot" ? fr ? "Mot de passe oublié" : "Forgot password" : fr ? "Nouveau mot de passe" : "New password"}</h2>
        {nativeDesktop && resumeDesktop && mode === "login" && <p className="mt-3 text-sm text-black/60">{fr ? "Connectez-vous pour reprendre la configuration dans Desktop." : "Sign in to continue setup in Desktop."}</p>}
        <form onSubmit={submitAuth} className="mt-7 space-y-4">
          {mode === "signup" && <label className="block text-sm font-semibold">{fr ? "Prénom" : "First name"}<input required minLength={2} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} className={`${field} mt-2`} autoComplete="given-name" /></label>}
          {mode !== "reset" && <label className="block text-sm font-semibold">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={`${field} mt-2`} autoComplete="email" /></label>}
          {mode !== "forgot" && <label className="block text-sm font-semibold">{fr ? "Mot de passe" : "Password"}<input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className={`${field} mt-2`} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>}
          {mode === "signup" && <><label className="block text-sm font-semibold">{fr ? "Comment avez-vous connu kayaXstudio ?" : "How did you hear about kayaXstudio?"}<select required value={source} onChange={(event) => setSource(event.target.value as typeof source)} className={`${field} mt-2`}><option value="instagram">Instagram</option><option value="internet">Internet</option><option value="youtube">YouTube</option><option value="friends">{fr ? "Amis" : "Friends"}</option><option value="other">{fr ? "Autre" : "Other"}</option></select></label><label className="flex items-start gap-3 text-sm text-black/60"><input type="checkbox" checked={newsletter} onChange={(event) => setNewsletter(event.target.checked)} className="mt-1 accent-[#4c5cff]" />{fr ? "Je souhaite recevoir la newsletter kayaXstudio (facultatif)." : "I want to receive the kayaXstudio newsletter (optional)."}</label></>}
          {mode === "signup" && <p className="text-xs leading-relaxed text-black/50">{fr ? "Kaya Studio utilise ces données pour gérer votre compte. La newsletter est facultative. " : "Kaya Studio uses this data to manage your account. The newsletter is optional. "}<Link href={`/${locale}/privacy`} target="_blank" className="underline">{fr ? "Confidentialité et vos droits" : "Privacy and your rights"}</Link>.</p>}
          <button disabled={busy || isPending} type="submit" className={primary}>{busy ? "…" : mode === "signup" ? fr ? "Créer mon compte" : "Create account" : mode === "login" ? fr ? "Connexion" : "Sign in" : mode === "forgot" ? fr ? "Envoyer le lien" : "Send link" : fr ? "Enregistrer" : "Save"}<ArrowRight size={16} /></button>
        </form>
        {mode === "login" && <button type="button" onClick={() => setMode("forgot")} className="mt-5 text-xs text-black/50 underline">{fr ? "Mot de passe oublié ?" : "Forgot password?"}</button>}
        {(mode === "forgot" || mode === "reset") && <button type="button" onClick={() => setMode("login")} className="mt-5 block text-xs text-black/50 underline">{fr ? "Retour à la connexion" : "Back to sign in"}</button>}
        {message && <p role="status" className="mt-5 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">{message}</p>}
        {error && <p role="alert" className="mt-5 rounded-2xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      </section>
    </div> : <div className="mt-14 max-w-4xl">
      <p className="eyebrow text-[#4c5cff]">{fr ? "Mon compte" : "My account"}</p><h1 className="mt-5 font-display text-[clamp(3.2rem,7vw,6rem)] leading-[0.96] tracking-[-0.07em]">{fr ? "Paramètres" : "Settings"}</h1>
      {account ? <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section className="rounded-[2rem] border border-black/10 bg-white/70 p-6"><h2 className="font-display text-2xl">{fr ? "Profil" : "Profile"}</h2><p className="mt-4 text-sm">{account.user.name} · {account.user.email}</p><p className="mt-2 text-xs text-black/50">{fr ? "Découvert via" : "Found us via"} {account.user.acquisitionSource}</p><button type="button" onClick={async () => { await authClient.signOut(); if (nativeDesktop) window.location.assign(`${home}?mode=login&${desktopAccountQuery(desktopApp)}`); else router.push(`/${locale}/labs`); }} className={`${secondary} mt-6`}>{fr ? "Déconnexion" : "Sign out"}</button></section>
        <section className="rounded-[2rem] border border-black/10 bg-white/70 p-6"><h2 className="font-display text-2xl">{fr ? "Clé Google AI Studio" : "Google AI Studio key"}</h2><p className="mt-4 text-sm text-black/60">{account.keyHint ? `•••• ${account.keyHint}` : fr ? "Aucune clé connectée" : "No key connected"}</p><div className="mt-5 flex flex-wrap gap-3"><Link href={nativeDesktop ? `${desktopGuide}&intent=key` : `${home}/onboarding`} className={secondary}><KeyRound size={15} />{account.keyHint ? fr ? "Remplacer" : "Replace" : fr ? "Connecter" : "Connect"}</Link>{account.keyHint && <button type="button" disabled={busy} onClick={removeKey} className={secondary}><Trash2 size={15} />{fr ? "Retirer" : "Remove"}</button>}</div></section>
        <section className="rounded-[2rem] border border-black/10 bg-white/70 p-6"><h2 className="font-display text-2xl">{fr ? "Newsletter" : "Newsletter"}</h2><p className="mt-4 text-sm text-black/60">{account.user.newsletterConsent ? fr ? "Vous êtes abonné·e." : "You are subscribed." : fr ? "Vous n’êtes pas abonné·e." : "You are not subscribed."}</p><button type="button" disabled={busy} onClick={changeNewsletter} className={`${secondary} mt-5`}><Mail size={15} />{account.user.newsletterConsent ? fr ? "Se désabonner" : "Unsubscribe" : fr ? "S’abonner" : "Subscribe"}</button></section>
        <section className="rounded-[2rem] border border-black/10 bg-white/70 p-6"><h2 className="font-display text-2xl">{fr ? "Projets aimés" : "Liked projects"}</h2>{account.likedProjects.length ? <ul className="mt-4 space-y-2 text-sm">{account.likedProjects.map((app) => <li key={app} className="flex items-center gap-2"><ThumbsUp size={14} className="text-[#4c5cff]" />{app === "VibeTest" ? "TestMe" : app}</li>)}</ul> : <p className="mt-4 text-sm text-black/50">{fr ? "Aucun projet aimé pour le moment." : "No liked projects yet."}</p>}</section>
        <section className="rounded-[2rem] border border-black/10 bg-white/70 p-6 md:col-span-2"><h2 className="font-display text-2xl">{fr ? "Mes avis publiés" : "My published reviews"}</h2>{account.reviews.length ? <div className="mt-5 space-y-4">{account.reviews.map((review) => <article key={review.id} className="rounded-2xl border border-black/10 bg-[#f4f1ea] p-5"><div className="flex items-center justify-between gap-4"><span className="text-xs font-bold text-[#4c5cff]">{review.app === "VibeTest" ? "TestMe" : review.app}</span><button type="button" disabled={busy} onClick={() => removeReview(review.id)} className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline"><Trash2 size={13} />{fr ? "Supprimer" : "Delete"}</button></div><p className="mt-3 whitespace-pre-wrap text-sm">“{review.quote}”</p></article>)}</div> : <p className="mt-4 text-sm text-black/50">{fr ? "Vous n’avez pas encore publié d’avis." : "You have not published a review yet."}</p>}</section>
      </div> : <p className="mt-10 text-sm text-black/50">{fr ? "Chargement du compte…" : "Loading account…"}</p>}
      {error && <p role="alert" className="mt-5 text-sm text-red-700">{error}</p>}
    </div>}
  </div></main>;
}


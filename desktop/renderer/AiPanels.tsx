import { useEffect, useState, type FormEvent } from "react";
import { Cpu, Gauge, KeyRound, Sparkles } from "lucide-react";
import { Input, Label, TextField } from "react-aria-components";
import { Badge, Button, ProgressBar } from "../kx-ui/components";
import { CountUp } from "../kx-ui/fx/motion-fx";
import { KLoader } from "../kx-ui/fx/KMark";
import type { AiKind, GoogleUsage, Locale, PaidProvider } from "./catalog";

const { kaya } = window;

export const aiBadges: Record<Locale, Record<AiKind, string>> = {
  fr: { free: "IA gratuite", usage: "IA à l’usage", local: "100 % sur votre PC" },
  en: { free: "Free AI", usage: "Pay-as-you-go AI", local: "100% on your PC" },
};

const appNames: Record<string, string> = { vibetest: "TestMe", vibepdf: "AnythingFile", oneforallvideo: "OneForAllVideo" };

const copy = {
  fr: {
    googleTitle: "Google", googleKind: "IA gratuite", googleInfo: "Utilisé par la plupart des apps. Gratuit, sans carte bancaire.",
    signedOut: "Connectez-vous pour ajouter votre clé Google.", signIn: "Se connecter",
    keyOn: (hint: string) => `Clé connectée ···· ${hint}`, keyOff: "Aucune clé pour l’instant.",
    addKey: "Ajouter ma clé gratuite", changeKey: "Changer ma clé", unknown: "Impossible de vérifier. Vérifiez votre connexion Internet.", retry: "Réessayer",
    paidTitle: "Fournisseur payé à l’usage", paidName: "OpenRouter", paidKind: "IA à l’usage",
    paidInfo: "Pour les apps marquées « IA à l’usage ». Vous payez directement le fournisseur, selon ce que vous consommez. Aucune de vos apps n’en a besoin pour l’instant.",
    paidKey: "Votre clé OpenRouter", paidPlaceholder: "sk-or-…", save: "Enregistrer", remove: "Retirer la clé", create: "Créer une clé",
    paidOn: (hint: string) => `Clé enregistrée sur ce PC ···· ${hint}`, saving: "Vérification…",
    errors: { INVALID_KEY: "Cette clé est refusée. Copiez-la à nouveau depuis OpenRouter.", NETWORK_ERROR: "Pas de connexion Internet.", ENCRYPTION_UNAVAILABLE: "Windows ne peut pas protéger la clé sur ce PC.", PROVIDER_UNAVAILABLE: "OpenRouter ne répond pas. Réessayez plus tard." } as Record<string, string>,
    usageGoogle: "Google (gratuit)", month: "Ce mois-ci", today: "Aujourd’hui", requests: (n: number) => `${n} demande${n > 1 ? "s" : ""} à l’IA`,
    freeNote: "Ces demandes sont gratuites. Google limite leur nombre par minute et par jour : si une limite est atteinte, attendez un peu.",
    usagePaid: "Fournisseur payé à l’usage", notConnected: "Aucune clé ajoutée.",
    budget: "Mon budget par mois", budgetHelp: "Vous serez prévenu à 50 %, 80 % et 100 %.", budgetSave: "Enregistrer le budget",
    keyLimit: (limit: string, left: string) => `Limite fixée sur la clé : ${limit} (reste ${left}).`,
    alert: (percent: number) => percent >= 100 ? "Budget du mois atteint." : `Vous avez utilisé ${percent} % de votre budget du mois.`,
    meterLabel: "Consommation du mois",
  },
  en: {
    googleTitle: "Google", googleKind: "Free AI", googleInfo: "Used by most apps. Free, no card needed.",
    signedOut: "Sign in to add your Google key.", signIn: "Sign in",
    keyOn: (hint: string) => `Key connected ···· ${hint}`, keyOff: "No key yet.",
    addKey: "Add my free key", changeKey: "Change my key", unknown: "Could not check. Check your internet connection.", retry: "Try again",
    paidTitle: "Pay-as-you-go provider", paidName: "OpenRouter", paidKind: "Pay-as-you-go AI",
    paidInfo: "For apps marked “Pay-as-you-go AI”. You pay the provider directly, based on what you use. None of your apps needs it yet.",
    paidKey: "Your OpenRouter key", paidPlaceholder: "sk-or-…", save: "Save", remove: "Remove the key", create: "Create a key",
    paidOn: (hint: string) => `Key saved on this PC ···· ${hint}`, saving: "Checking…",
    errors: { INVALID_KEY: "This key was refused. Copy it again from OpenRouter.", NETWORK_ERROR: "No internet connection.", ENCRYPTION_UNAVAILABLE: "Windows cannot protect the key on this PC.", PROVIDER_UNAVAILABLE: "OpenRouter is not responding. Try later." } as Record<string, string>,
    usageGoogle: "Google (free)", month: "This month", today: "Today", requests: (n: number) => `${n} AI request${n > 1 ? "s" : ""}`,
    freeNote: "These requests are free. Google limits how many you can make per minute and per day: if you reach a limit, wait a little.",
    usagePaid: "Pay-as-you-go provider", notConnected: "No key added.",
    budget: "My monthly budget", budgetHelp: "You’ll be warned at 50%, 80% and 100%.", budgetSave: "Save budget",
    keyLimit: (limit: string, left: string) => `Limit set on the key: ${limit} (${left} left).`,
    alert: (percent: number) => percent >= 100 ? "Monthly budget reached." : `You have used ${percent}% of this month’s budget.`,
    meterLabel: "This month’s usage",
  },
};

export function budgetPercent(provider: PaidProvider | null | undefined) {
  if (!provider?.connected || !provider.monthlyBudget || provider.usageMonthly == null) return null;
  return Math.round(provider.usageMonthly / provider.monthlyBudget * 100);
}
export function budgetAlert(provider: PaidProvider | null | undefined, locale: Locale) {
  const percent = budgetPercent(provider);
  return percent !== null && percent >= 50 ? copy[locale].alert(Math.min(percent, 100)) : null;
}

export function usePaidProvider() {
  const [provider, setProvider] = useState<PaidProvider | null>();
  const load = () => void kaya.action("openrouter", "status").then(setProvider).catch(() => setProvider(null));
  useEffect(load, []);
  return [provider, setProvider, load] as const;
}

export function useGoogleUsage() {
  const [usage, setUsage] = useState<GoogleUsage | null>();
  const load = () => { setUsage(undefined); void kaya.action("usage").then(setUsage).catch(() => setUsage(null)); };
  useEffect(load, []);
  return [usage, load] as const;
}

function errorCode(error: unknown) {
  return String(error).match(/\b(INVALID_KEY|NETWORK_ERROR|ENCRYPTION_UNAVAILABLE|PROVIDER_UNAVAILABLE)\b/)?.[0] ?? "PROVIDER_UNAVAILABLE";
}

export function ProvidersPanel({ locale, usage, reloadUsage, provider, setProvider, onAccount, onKey, onProviderSite }: {
  locale: Locale; usage: GoogleUsage | null | undefined; reloadUsage: () => void;
  provider: PaidProvider | null | undefined; setProvider: (value: PaidProvider) => void;
  onAccount: () => void; onKey: () => void; onProviderSite: () => void;
}) {
  const t = copy[locale];
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { setProvider(await kaya.action("openrouter", "save", locale, key)); setKey(""); }
    catch (cause) { setError(t.errors[errorCode(cause)]); }
    finally { setBusy(false); }
  }

  const google = usage === undefined ? <KLoader size={28} className="panel-loader" /> : !usage ? <><p>{t.unknown}</p><Button size="sm" variant="secondary" onClick={reloadUsage}>{t.retry}</Button></>
    : !usage.signedIn ? <><p>{t.signedOut}</p><Button size="sm" variant="primary" onClick={onAccount}>{t.signIn}</Button></>
    : <><p>{usage.google.keyHint ? t.keyOn(usage.google.keyHint) : t.keyOff}</p>
      <Button size="sm" variant={usage.google.keyHint ? "secondary" : "primary"} onClick={onKey}>{usage.google.keyHint ? t.changeKey : t.addKey}</Button></>;

  return <>
    <article className="provider-card">
      <header><span className="provider-mark" data-kind="free"><KeyRound /></span><h3>{t.googleTitle}</h3><Badge tone="success" className="ai-badge"><Sparkles />{t.googleKind}</Badge></header>
      <p>{t.googleInfo}</p>
      <div className="provider-state">{google}</div>
    </article>
    <article className="provider-card">
      <header><span className="provider-mark" data-kind="usage"><Gauge /></span><h3>{t.paidTitle} <small>{t.paidName}</small></h3><Badge tone="warning" className="ai-badge"><Gauge />{t.paidKind}</Badge></header>
      <p>{t.paidInfo}</p>
      {provider?.connected ? <div className="provider-state"><p>{t.paidOn(provider.hint ?? "")}</p>
        <Button size="sm" variant="ghost" onClick={() => void kaya.action("openrouter", "remove").then(setProvider).catch(() => {})}>{t.remove}</Button></div>
      : <form className="provider-form" onSubmit={save}>
        <TextField className="kx-field" value={key} onChange={setKey}><Label>{t.paidKey}</Label><Input className="kx-input" type="password" placeholder={t.paidPlaceholder} autoComplete="off" spellCheck={false} /></TextField>
        <div className="card-actions"><Button type="submit" size="sm" variant="primary" disabled={busy || key.trim().length < 20}>{busy ? t.saving : t.save}</Button>
          <Button size="sm" variant="ghost" onClick={onProviderSite}>{t.create}</Button></div>
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>}
    </article>
  </>;
}

export function UsagePanel({ locale, usage, reloadUsage, provider, setProvider }: {
  locale: Locale; usage: GoogleUsage | null | undefined; reloadUsage: () => void;
  provider: PaidProvider | null | undefined; setProvider: (value: PaidProvider) => void;
}) {
  const t = copy[locale];
  const [budget, setBudget] = useState("");
  useEffect(() => { if (provider?.monthlyBudget) setBudget(String(provider.monthlyBudget)); }, [provider?.monthlyBudget]);
  const dollars = (value: number | null | undefined) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(value ?? 0);
  const percent = budgetPercent(provider);
  const alert = budgetAlert(provider, locale);

  return <>
    <article className="provider-card">
      <header><span className="provider-mark" data-kind="free"><Sparkles /></span><h3>{t.usageGoogle}</h3><Badge tone="success" className="ai-badge"><Sparkles />{t.googleKind}</Badge></header>
      {usage === undefined ? <KLoader size={28} className="panel-loader" /> : !usage || !usage.signedIn ? <><p>{usage ? t.signedOut : t.unknown}</p>{!usage && <Button size="sm" variant="secondary" onClick={reloadUsage}>{t.retry}</Button>}</> : <>
        <div className="meters">
          <div><span>{t.month}</span><strong><CountUp value={usage.google.month} format={(n) => t.requests(Math.round(n))} /></strong></div>
          <div><span>{t.today}</span><strong><CountUp value={usage.google.today} format={(n) => t.requests(Math.round(n))} /></strong></div>
        </div>
        <ul className="usage-apps">{Object.entries(usage.google.byApp).filter(([, count]) => count > 0).map(([app, count]) =>
          <li key={app}><span>{appNames[app] ?? app}</span><span>{t.requests(count)}</span></li>)}</ul>
        <p className="settings-note">{t.freeNote}</p>
      </>}
    </article>
    <article className="provider-card">
      <header><span className="provider-mark" data-kind="usage"><Cpu /></span><h3>{t.usagePaid} <small>{t.paidName}</small></h3><Badge tone="warning" className="ai-badge"><Gauge />{t.paidKind}</Badge></header>
      {!provider?.connected ? <p>{t.notConnected}</p> : <>
        {provider.error ? <p role="alert">{t.errors[provider.error] ?? t.errors.PROVIDER_UNAVAILABLE}</p> : <div className="meters">
          <div><span>{t.month}</span><strong>{dollars(provider.usageMonthly)}</strong></div>
          <div><span>{t.today}</span><strong>{dollars(provider.usageDaily)}</strong></div>
        </div>}
        {provider.limit != null && <p>{t.keyLimit(dollars(provider.limit), dollars(provider.limitRemaining))}</p>}
        {percent !== null && <ProgressBar label={t.meterLabel} value={Math.min(percent, 100)} tone={percent >= 100 ? "danger" : percent >= 80 ? "warning" : "prisme"} />}
        {alert && <p role="status" className="budget-alert" data-level={percent! >= 100 ? "full" : percent! >= 80 ? "high" : "half"}>{alert}</p>}
        <form className="provider-form" onSubmit={(event) => {
          event.preventDefault();
          const value = budget.trim() ? Number(budget.replace(",", ".")) : null;
          void kaya.action("openrouter", "budget", locale, value).then(setProvider).catch(() => {});
        }}>
          <TextField className="kx-field" value={budget} onChange={setBudget}><Label>{`${t.budget} ($)`}</Label><Input className="kx-input" inputMode="decimal" data-mono /></TextField>
          <p className="settings-note">{t.budgetHelp}</p>
          <Button type="submit" size="sm" variant="secondary">{t.budgetSave}</Button>
        </form>
      </>}
    </article>
  </>;
}

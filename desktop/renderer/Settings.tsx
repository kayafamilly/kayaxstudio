import { type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import type { Locale, StoreAccess } from "./catalog";

export type SettingsTab = "subscription" | "providers" | "usage" | "reviews" | "general";
const order: SettingsTab[] = ["subscription", "providers", "usage", "reviews", "general"];

const copy = {
  fr: {
    title: "Réglages", lead: "Votre abonnement et vos préférences.",
    tabs: { subscription: "Abonnement", providers: "Fournisseurs d’IA", usage: "Consommation", reviews: "Mes avis", general: "Général" } as Record<SettingsTab, string>,
    trial: (days: number) => `Essai gratuit : encore ${days} jour${days > 1 ? "s" : ""}`,
    trialInfo: (date: string) => `Votre essai se termine le ${date}. Aucune carte bancaire n’est demandée.`,
    subscribed: (plan: string) => `Abonnement ${plan} actif`,
    renewal: (date: string) => `Prochain renouvellement le ${date}.`,
    expired: "Votre essai gratuit est terminé",
    expiredInfo: "Abonnez-vous pour continuer à ouvrir vos apps.",
    unknown: "Impossible de vérifier votre abonnement",
    unknownInfo: "Vérifiez votre connexion Internet, puis réessayez.",
    retry: "Réessayer",
    monthly: "Mensuel", yearly: "Annuel", perMonth: "10 €", perMonthUnit: "par mois", perYear: "100 €", perYearUnit: "par an",
    yearlyBadge: "2 mois offerts", monthlyName: "mensuel", yearlyName: "annuel",
    subscribe: "S’abonner", soon: "Le paiement en ligne arrive très bientôt. Votre essai continue en attendant.",
    what: "Ce que comprend l’abonnement",
    whatItems: [
      "Toutes les apps du Store et leurs mises à jour.",
      "Un essai gratuit de 3 jours sur cet ordinateur.",
      "L’IA passe par votre propre compte : la plupart des apps utilisent Google, qui est gratuit.",
      "Vous gardez la main sur vos dépenses d’IA : rien n’est facturé par kayaXstudio.",
    ],
    terms: "Conditions de vente", language: "Langue", languageInfo: "La langue du Store et des apps.",
    tour: "Présentation", tourInfo: "Revoir la présentation de kayaXstudio Desktop.", tourButton: "Revoir la présentation",
    account: "Compte", accountInfo: "Email, mot de passe et clé Google.", accountButton: "Ouvrir mon compte",
  },
  en: {
    title: "Settings", lead: "Your subscription and preferences.",
    tabs: { subscription: "Subscription", providers: "AI providers", usage: "Usage", reviews: "My reviews", general: "General" } as Record<SettingsTab, string>,
    trial: (days: number) => `Free trial: ${days} day${days > 1 ? "s" : ""} left`,
    trialInfo: (date: string) => `Your trial ends on ${date}. No card required.`,
    subscribed: (plan: string) => `${plan} subscription active`,
    renewal: (date: string) => `Next renewal on ${date}.`,
    expired: "Your free trial has ended",
    expiredInfo: "Subscribe to keep opening your apps.",
    unknown: "Could not check your subscription",
    unknownInfo: "Check your internet connection, then try again.",
    retry: "Try again",
    monthly: "Monthly", yearly: "Yearly", perMonth: "€10", perMonthUnit: "a month", perYear: "€100", perYearUnit: "a year",
    yearlyBadge: "2 months free", monthlyName: "Monthly", yearlyName: "Yearly",
    subscribe: "Subscribe", soon: "Online payment is coming very soon. Your trial continues meanwhile.",
    what: "What the subscription includes",
    whatItems: [
      "Every app in the Store and its updates.",
      "A 3-day free trial on this computer.",
      "The AI runs on your own account: most apps use Google, which is free.",
      "You stay in control of your AI spending: kayaXstudio bills nothing for it.",
    ],
    terms: "Terms of sale", language: "Language", languageInfo: "The language of the Store and apps.",
    tour: "Introduction", tourInfo: "Watch the kayaXstudio Desktop introduction again.", tourButton: "Watch the introduction",
    account: "Account", accountInfo: "Email, password and Google key.", accountButton: "Open my account",
  },
};

export function accessLabel(access: StoreAccess | null | undefined, locale: Locale) {
  if (!access) return null;
  const t = copy[locale];
  if (access.status === "trial") return t.trial(access.daysLeft);
  if (access.status === "expired") return t.expired;
  return null;
}

type Props = {
  locale: Locale; tab: SettingsTab; access: StoreAccess | null | undefined;
  onTab: (tab: SettingsTab) => void; onLanguage: (locale: Locale) => void; onRefresh: () => void;
  onTour: () => void; onAccount: () => void; onTerms: () => void; panels?: Partial<Record<SettingsTab, ReactNode>>;
};

export function Settings({ locale, tab, access, onTab, onLanguage, onRefresh, onTour, onAccount, onTerms, panels = {} }: Props) {
  const t = copy[locale];
  const date = (value: number) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(value);
  const tabs = order.filter((id) => id === "subscription" || id === "general" || panels[id]);
  const current = tabs.includes(tab) ? tab : "subscription";
  const extra = current !== "subscription" && current !== "general" ? panels[current] : null;
  const status = access === undefined ? null : !access ? <div className="status-card" data-state="unknown">
    <h3>{t.unknown}</h3><p>{t.unknownInfo}</p><Button size="sm" variant="secondary" label={t.retry} onClick={onRefresh} />
  </div> : access.status === "trial" ? <div className="status-card" data-state="trial">
    <h3>{t.trial(access.daysLeft)}</h3><p>{t.trialInfo(date(access.endsAt))}</p>
  </div> : access.status === "subscribed" ? <div className="status-card" data-state="subscribed">
    <h3>{t.subscribed(access.plan === "yearly" ? t.yearlyName : t.monthlyName)}</h3><p>{t.renewal(date(access.endsAt))}</p>
  </div> : <div className="status-card" data-state="expired"><h3>{t.expired}</h3><p>{t.expiredInfo}</p></div>;

  return <section className="settings" aria-labelledby="page-title">
    <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>{t.title}</h1><p>{t.lead}</p></div></div>
    <TabList size="sm" role="tablist" value={current} aria-label={t.title} onChange={(value) => onTab(value as SettingsTab)}>
      {tabs.map((id) => <Tab key={id} value={id} label={t.tabs[id]} panelId="settings-panel" />)}
    </TabList>
    <div id="settings-panel" role="tabpanel" className="settings-panel">
      {extra ? extra : current === "subscription" ? <>
        {status}
        {access?.status !== "subscribed" && <div className="plans">
          <article className="plan"><h3>{t.monthly}</h3><p className="price">{t.perMonth} <span>{t.perMonthUnit}</span></p>
            <Button variant="secondary" label={t.subscribe} isDisabled /></article>
          <article className="plan" data-best="true"><h3>{t.yearly} <span className="plan-badge">{t.yearlyBadge}</span></h3>
            <p className="price">{t.perYear} <span>{t.perYearUnit}</span></p>
            <Button variant="primary" label={t.subscribe} isDisabled /></article>
        </div>}
        {access?.status !== "subscribed" && <p className="settings-note">{t.soon}</p>}
        <h2 className="settings-subtitle">{t.what}</h2>
        <ul className="settings-list">{t.whatItems.map((item) => <li key={item}>{item}</li>)}</ul>
        <Button size="sm" variant="ghost" label={t.terms} onClick={onTerms} />
      </> : <div className="settings-rows">
        <div className="settings-row"><div><h3>{t.language}</h3><p>{t.languageInfo}</p></div>
          <div className="languages">{(["fr", "en"] as const).map((language) => <Button key={language} label={language === "fr" ? "Français" : "English"} size="sm" variant="ghost" aria-pressed={locale === language} onClick={() => onLanguage(language)} />)}</div></div>
        <div className="settings-row"><div><h3>{t.account}</h3><p>{t.accountInfo}</p></div><Button size="sm" variant="secondary" label={t.accountButton} onClick={onAccount} /></div>
        <div className="settings-row"><div><h3>{t.tour}</h3><p>{t.tourInfo}</p></div><Button size="sm" variant="secondary" label={t.tourButton} onClick={onTour} /></div>
      </div>}
    </div>
  </section>;
}

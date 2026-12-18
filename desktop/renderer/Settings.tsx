import { type ReactNode } from "react";
import { motion } from "motion/react";
import { Brush, CreditCard, Gauge, Languages, MessageSquareText, Moon, Monitor, Plug, Sun } from "lucide-react";
import { Radio, RadioGroup } from "react-aria-components";
import { Badge, Button } from "../kx-ui/components";
import { CountUp } from "../kx-ui/fx/motion-fx";
import { KLoader } from "../kx-ui/fx/KMark";
import { setPrefs, usePrefs, type EffectsChoice, type MotionChoice, type ThemeChoice } from "../kx-ui/prefs";
import { spring } from "../kx-ui/motion";
import type { Locale, StoreAccess } from "./catalog";

export type SettingsTab = "subscription" | "providers" | "usage" | "reviews" | "appearance" | "general";
const order: SettingsTab[] = ["subscription", "providers", "usage", "reviews", "appearance", "general"];
const icons: Record<SettingsTab, ReactNode> = {
  subscription: <CreditCard />, providers: <Plug />, usage: <Gauge />, reviews: <MessageSquareText />, appearance: <Brush />, general: <Languages />,
};

const copy = {
  fr: {
    title: "Réglages", lead: "Votre abonnement et vos préférences.",
    tabs: { subscription: "Abonnement", providers: "Fournisseurs d’IA", usage: "Consommation", reviews: "Mes avis", appearance: "Apparence", general: "Général" } as Record<SettingsTab, string>,
    theme: "Thème", themeInfo: "Clair, sombre, ou le réglage de Windows.", themes: { system: "Système", light: "Clair", dark: "Sombre" },
    motion: "Animations", motionInfo: "Réduites, elles se limitent à de simples fondus.", motions: { system: "Selon le système", reduced: "Réduites" },
    effects: "Effets visuels", effectsInfo: "La scène 3D et les matières animées. « Auto » s’adapte à la puissance de ce PC.", effectsLevels: { auto: "Auto", high: "Élevés", balanced: "Équilibrés", eco: "Économie" },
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
    tabs: { subscription: "Subscription", providers: "AI providers", usage: "Usage", reviews: "My reviews", appearance: "Appearance", general: "General" } as Record<SettingsTab, string>,
    theme: "Theme", themeInfo: "Light, dark, or follow Windows.", themes: { system: "System", light: "Light", dark: "Dark" },
    motion: "Animations", motionInfo: "When reduced, they become simple fades.", motions: { system: "Follow the system", reduced: "Reduced" },
    effects: "Visual effects", effectsInfo: "The 3D scene and animated materials. “Auto” adapts to this PC’s power.", effectsLevels: { auto: "Auto", high: "High", balanced: "Balanced", eco: "Saver" },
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
  onTour: () => void; onAccount: () => void; onTerms: () => void; onTheme: (theme: ThemeChoice) => void;
  panels?: Partial<Record<SettingsTab, ReactNode>>;
};

function Choice<T extends string>({ label, value, options, onChange, className = "" }: {
  label: string; value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void; className?: string;
}) {
  return <RadioGroup className={`choice ${className}`} aria-label={label} value={value} onChange={(next) => onChange(next as T)} orientation="horizontal">
    {options.map((option) => <Radio key={option.value} value={option.value} className="choice-option">
      {({ isSelected }) => <>
        {isSelected && <motion.span layoutId={`choice-${label}`} className="choice-pill" transition={spring.smooth} />}
        <span className="choice-label">{option.icon}{option.label}</span>
      </>}
    </Radio>)}
  </RadioGroup>;
}

function Appearance({ locale, onTheme }: { locale: Locale; onTheme: (theme: ThemeChoice) => void }) {
  const t = copy[locale];
  const prefs = usePrefs();
  return <div className="settings-rows">
    <div className="settings-row stacked">
      <div><h3>{t.theme}</h3><p>{t.themeInfo}</p></div>
      <RadioGroup className="theme-previews" aria-label={t.theme} value={prefs.theme} onChange={(value) => onTheme(value as ThemeChoice)} orientation="horizontal">
        {(["system", "light", "dark"] as const).map((theme) => <Radio key={theme} value={theme} className="theme-preview" data-preview={theme}>
          <span className="preview-window" aria-hidden="true"><span className="preview-side" /><span className="preview-main"><span /><span /><span /></span></span>
          <span className="preview-label">{theme === "system" ? <Monitor /> : theme === "light" ? <Sun /> : <Moon />}{t.themes[theme]}</span>
        </Radio>)}
      </RadioGroup>
    </div>
    <div className="settings-row"><div><h3>{t.motion}</h3><p>{t.motionInfo}</p></div>
      <Choice label={t.motion} value={prefs.motion} onChange={(motion: MotionChoice) => setPrefs({ motion })}
        options={(["system", "reduced"] as const).map((value) => ({ value, label: t.motions[value] }))} /></div>
    <div className="settings-row"><div><h3>{t.effects}</h3><p>{t.effectsInfo}</p></div>
      <Choice label={t.effects} value={prefs.effects} onChange={(effects: EffectsChoice) => setPrefs({ effects })}
        options={(["auto", "high", "balanced", "eco"] as const).map((value) => ({ value, label: t.effectsLevels[value] }))} /></div>
  </div>;
}

export function Settings({ locale, tab, access, onTab, onLanguage, onRefresh, onTour, onAccount, onTerms, onTheme, panels = {} }: Props) {
  const t = copy[locale];
  const date = (value: number) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(value);
  const tabs = order.filter((id) => id === "subscription" || id === "general" || id === "appearance" || panels[id]);
  const current = tabs.includes(tab) ? tab : "subscription";
  const extra = current !== "subscription" && current !== "general" && current !== "appearance" ? panels[current] : null;
  const status = access === undefined ? <div className="status-card"><KLoader size={32} className="panel-loader" /></div> : !access ? <div className="status-card" data-state="unknown">
    <h3>{t.unknown}</h3><p>{t.unknownInfo}</p><Button size="sm" variant="secondary" onClick={onRefresh}>{t.retry}</Button>
  </div> : access.status === "trial" ? <div className="status-card" data-state="trial">
    <div className="trial-days" aria-hidden="true">{[0, 1, 2].map((day) => <span key={day} data-on={day < access.daysLeft || undefined} />)}</div>
    <h3>{t.trial(access.daysLeft)}</h3><p>{t.trialInfo(date(access.endsAt))}</p>
  </div> : access.status === "subscribed" ? <div className="status-card" data-state="subscribed">
    <h3>{t.subscribed(access.plan === "yearly" ? t.yearlyName : t.monthlyName)}</h3><p>{t.renewal(date(access.endsAt))}</p>
  </div> : <div className="status-card" data-state="expired"><h3>{t.expired}</h3><p>{t.expiredInfo}</p></div>;
  const price = (value: string) => Number(value.replace(/[^0-9]/g, ""));
  const euro = (value: number) => locale === "fr" ? `${Math.round(value)} €` : `€${Math.round(value)}`;

  return <section className="settings" aria-labelledby="page-title">
    <div className="page-heading"><div><h1 id="page-title" className="kx-h1" tabIndex={-1}>{t.title}</h1><p className="page-lead">{t.lead}</p></div></div>
    <div className="settings-layout">
      <div className="settings-nav" role="tablist" aria-label={t.title} aria-orientation="vertical">
        {tabs.map((id, index) => <button key={id} id={`settings-tab-${id}`} type="button" role="tab" aria-selected={current === id} aria-controls="settings-panel"
          tabIndex={current === id ? 0 : -1} onClick={() => onTab(id)} onKeyDown={(event) => {
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const next = tabs[(index + step + tabs.length) % tabs.length];
            onTab(next);
            document.getElementById(`settings-tab-${next}`)?.focus();
          }}>
          {current === id && <motion.span layoutId="settings-pill" className="settings-pill" transition={spring.smooth} />}
          <span className="settings-tab-label">{icons[id]}{t.tabs[id]}</span>
        </button>)}
      </div>
      <motion.div key={current} id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${current}`} className="settings-panel"
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.smooth}>
        {extra ? extra : current === "appearance" ? <Appearance locale={locale} onTheme={onTheme} /> : current === "subscription" ? <>
          {status}
          {access?.status !== "subscribed" && <div className="plans">
            <article className="plan"><h3>{t.monthly}</h3><p className="price"><CountUp value={price(t.perMonth)} format={euro} /> <span className="price-unit">{t.perMonthUnit}</span></p>
              <Button variant="secondary" disabled>{t.subscribe}</Button></article>
            <article className="plan" data-best="true"><h3>{t.yearly} <Badge tone="primary" className="plan-badge">{t.yearlyBadge}</Badge></h3>
              <p className="price"><CountUp value={price(t.perYear)} format={euro} /> <span className="price-unit">{t.perYearUnit}</span></p>
              <Button variant="prisme" disabled>{t.subscribe}</Button></article>
          </div>}
          {access?.status !== "subscribed" && <p className="settings-note">{t.soon}</p>}
          <h2 className="settings-subtitle kx-h3">{t.what}</h2>
          <ul className="settings-list">{t.whatItems.map((item) => <li key={item}>{item}</li>)}</ul>
          <Button size="sm" variant="ghost" onClick={onTerms}>{t.terms}</Button>
        </> : <div className="settings-rows">
          <div className="settings-row"><div><h3>{t.language}</h3><p>{t.languageInfo}</p></div>
            <Choice label={t.language} value={locale} onChange={(value: Locale) => onLanguage(value)}
              options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} /></div>
          <div className="settings-row"><div><h3>{t.account}</h3><p>{t.accountInfo}</p></div><Button size="sm" variant="secondary" onClick={onAccount}>{t.accountButton}</Button></div>
          <div className="settings-row"><div><h3>{t.tour}</h3><p>{t.tourInfo}</p></div><Button size="sm" variant="secondary" onClick={onTour}>{t.tourButton}</Button></div>
        </div>}
      </motion.div>
    </div>
  </section>;
}

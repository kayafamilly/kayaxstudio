import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, ChevronDown, KeyRound, CirclePlay, Search } from "lucide-react";
import { Button, Kbd } from "../kx-ui/components";
import { spring } from "../kx-ui/motion";
import type { Locale } from "./catalog";

const copy = {
  fr: {
    title: "Aide", lead: "Les réponses aux questions les plus courantes.",
    tourTitle: "Comment ça marche ?", tourInfo: "Revoyez la présentation en six écrans.", tour: "Revoir la présentation",
    keyTitle: "Ma clé Google gratuite", keyInfo: "Trois gestes : ouvrez Google, créez et copiez la clé, puis cliquez sur « Coller ma clé ».", key: "Ajouter ma clé",
    faqTitle: "Questions fréquentes",
    faq: [
      ["Combien ça coûte ?", "L’essai est gratuit pendant 3 jours sur cet ordinateur. Ensuite, l’accès au Store coûte 10 € par mois ou 100 € par an (2 mois offerts)."],
      ["L’IA est-elle gratuite ?", "Oui pour la plupart des apps : elles utilisent Google, qui est gratuit. Les apps marquées « IA à l’usage » utilisent un fournisseur que vous payez directement, selon votre consommation."],
      ["Qu’est-ce qu’une clé ?", "C’est un code d’accès personnel donné par le fournisseur d’IA. Il relie les apps à votre propre compte. Ne le partagez pas."],
      ["Où vont mes fichiers ?", "Vos documents et vos voix restent sur votre ordinateur. Seul ce que vous envoyez à l’IA passe par le fournisseur."],
      ["Comment désinstaller une app ?", "Ouvrez « Mes applications », puis cliquez sur « Désinstaller ». Fermez l’app avant."],
      ["Une app ne s’ouvre pas", "Vérifiez votre connexion Internet, fermez l’app puis rouvrez-la. Si le problème continue, réinstallez-la depuis le Store."],
    ],
    search: "Rechercher dans l’aide", noMatch: "Aucune question ne correspond.", shortcutsTitle: "Raccourcis clavier",
    shortcuts: [["Ctrl K", "Rechercher une application"], ["Ctrl 1 … 4", "App Store, Mes applications, Réglages, Aide"], ["Ctrl ,", "Réglages"], ["F5", "Actualiser le catalogue"], ["Échap", "Revenir en arrière"]],
    moreTitle: "Besoin de plus d’aide ?", moreInfo: "Retrouvez les guides et le contact sur notre site.", more: "Ouvrir le site",
  },
  en: {
    title: "Help", lead: "Answers to the most common questions.",
    tourTitle: "How does it work?", tourInfo: "Watch the six-screen introduction again.", tour: "Watch the introduction",
    keyTitle: "My free Google key", keyInfo: "Three steps: open Google, create and copy the key, then click “Paste my key”.", key: "Add my key",
    faqTitle: "Frequently asked questions",
    faq: [
      ["How much does it cost?", "The trial is free for 3 days on this computer. After that, Store access costs €10 a month or €100 a year (2 months free)."],
      ["Is the AI free?", "Yes for most apps: they use Google, which is free. Apps marked “Pay-as-you-go AI” use a provider you pay directly, based on what you use."],
      ["What is a key?", "A personal access code from the AI provider. It connects the apps to your own account. Don’t share it."],
      ["Where do my files go?", "Your documents and voices stay on your computer. Only what you send to the AI goes through the provider."],
      ["How do I uninstall an app?", "Open “My apps”, then click “Uninstall”. Close the app first."],
      ["An app won’t open", "Check your internet connection, close the app and open it again. If it keeps failing, reinstall it from the Store."],
    ],
    search: "Search help", noMatch: "No question matches.", shortcutsTitle: "Keyboard shortcuts",
    shortcuts: [["Ctrl K", "Search for an app"], ["Ctrl 1 … 4", "App Store, My apps, Settings, Help"], ["Ctrl ,", "Settings"], ["F5", "Refresh the catalog"], ["Esc", "Go back"]],
    moreTitle: "Need more help?", moreInfo: "Find guides and contact details on our website.", more: "Open the website",
  },
};

export function Help({ locale, onTour, onKey, onSite }: { locale: Locale; onTour: () => void; onKey: () => void; onSite: () => void }) {
  const t = copy[locale];
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string>();
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale);
  const faq = t.faq.filter(([question, answer]) => normalize(question + " " + answer).includes(normalize(query.trim())));
  return <section className="settings help" aria-labelledby="page-title">
    <div className="page-heading"><div><h1 id="page-title" className="kx-h1" tabIndex={-1}>{t.title}</h1><p className="page-lead">{t.lead}</p></div></div>
    <div className="help-cards">
      <article className="help-card" data-tone="prisme"><CirclePlay /><div><h3>{t.tourTitle}</h3><p>{t.tourInfo}</p></div><Button size="sm" variant="prisme" onClick={onTour}>{t.tour}</Button></article>
      <article className="help-card"><KeyRound /><div><h3>{t.keyTitle}</h3><p>{t.keyInfo}</p></div><Button size="sm" variant="secondary" onClick={onKey}>{t.key}</Button></article>
    </div>
    <div className="help-faq-head"><h2 className="settings-subtitle kx-h3">{t.faqTitle}</h2>
      <div className="search-wrap help-search"><Search aria-hidden="true" /><input type="search" className="kx-input search-input" aria-label={t.search} placeholder={t.search} value={query} onChange={(event) => setQuery(event.target.value)} /></div></div>
    <div className="faq">{faq.map(([question, answer]) => {
      const expanded = open === question;
      return <div key={question} className="faq-item" data-open={expanded || undefined}>
        <h3><button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : question)}>
          <span>{question}</span><ChevronDown aria-hidden="true" /></button></h3>
        <AnimatePresence initial={false}>{expanded && <motion.div className="faq-answer" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }} transition={spring.smooth}><p>{answer}</p></motion.div>}</AnimatePresence>
      </div>;
    })}{!faq.length && <p className="kx-muted">{t.noMatch}</p>}</div>
    <h2 className="settings-subtitle kx-h3">{t.shortcutsTitle}</h2>
    <dl className="shortcuts-list">{t.shortcuts.map(([keys, label]) => <div key={keys}><dt><Kbd>{keys}</Kbd></dt><dd>{label}</dd></div>)}</dl>
    <div className="settings-row"><div><h3>{t.moreTitle}</h3><p>{t.moreInfo}</p></div><Button size="sm" variant="ghost" iconAfter={<ArrowUpRight />} onClick={onSite}>{t.more}</Button></div>
  </section>;
}

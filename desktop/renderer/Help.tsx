import { Button } from "@astryxdesign/core/Button";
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
    moreTitle: "Need more help?", moreInfo: "Find guides and contact details on our website.", more: "Open the website",
  },
};

export function Help({ locale, onTour, onKey, onSite }: { locale: Locale; onTour: () => void; onKey: () => void; onSite: () => void }) {
  const t = copy[locale];
  return <section className="settings help" aria-labelledby="page-title">
    <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>{t.title}</h1><p>{t.lead}</p></div></div>
    <div className="settings-rows">
      <div className="settings-row"><div><h3>{t.tourTitle}</h3><p>{t.tourInfo}</p></div><Button size="sm" variant="primary" label={t.tour} onClick={onTour} /></div>
      <div className="settings-row"><div><h3>{t.keyTitle}</h3><p>{t.keyInfo}</p></div><Button size="sm" variant="secondary" label={t.key} onClick={onKey} /></div>
    </div>
    <h2 className="settings-subtitle">{t.faqTitle}</h2>
    <div className="faq">{t.faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    <div className="settings-row"><div><h3>{t.moreTitle}</h3><p>{t.moreInfo}</p></div><Button size="sm" variant="ghost" label={t.more} onClick={onSite} /></div>
  </section>;
}

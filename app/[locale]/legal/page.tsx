import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale } from "@/lib/site";

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: locale === "fr" ? "Mentions légales — Kaya Studio" : "Legal notice — Kaya Studio",
    alternates: { canonical: `/${locale}/legal`, languages: { fr: "/fr/legal", en: "/en/legal" } },
  };
}

export default async function LegalPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const fr = locale === "fr";
  return <><SiteHeader locale={locale} /><main className="editorial-container min-h-[70vh] pb-24 pt-32">
    <Link href={`/${locale}`} className="text-sm text-[#4c5cff] underline">← {fr ? "Accueil" : "Home"}</Link>
    <h1 className="mt-10 max-w-3xl font-display text-5xl tracking-[-0.06em]">{fr ? "Mentions légales" : "Legal notice"}</h1>
    <p className="mt-5 text-xs text-black/50">{fr ? "Mise à jour : 4 octobre 2026" : "Updated: 4 October 2026"}</p>
    <div className="mt-8 max-w-3xl space-y-10 text-sm leading-7 text-black/65">
      <section><h2 className="font-display text-2xl text-black">{fr ? "Éditeur du site" : "Website publisher"}</h2>
        <dl className="mt-4 space-y-3">
          <div><dt className="font-semibold text-black">{fr ? "Nom commercial" : "Trading name"}</dt><dd>Kaya Studio — kayaXstudio</dd></div>
          <div><dt className="font-semibold text-black">{fr ? "Entrepreneur individuel" : "Sole trader"}</dt><dd>Chris-Loïc — EI</dd></div>
          <div><dt className="font-semibold text-black">{fr ? "Régime" : "Status"}</dt><dd>{fr ? "Microentreprise" : "French microenterprise"}</dd></div>
          <div><dt className="font-semibold text-black">{fr ? "Adresse professionnelle" : "Business address"}</dt><dd>1 square de la Brasserie, 91170 Viry-Châtillon, France</dd></div>
          <div><dt className="font-semibold text-black">SIREN</dt><dd>104 313 192</dd></div>
          <div><dt className="font-semibold text-black">{fr ? "Contact" : "Contact"}</dt><dd><a href="mailto:kayaxstudio@gmail.com" className="underline">kayaxstudio@gmail.com</a></dd></div>
        </dl>
      </section>
      <section><h2 className="font-display text-2xl text-black">{fr ? "Responsable de publication" : "Publication director"}</h2><p className="mt-3">Chris-Loïc</p></section>
      <section><h2 className="font-display text-2xl text-black">{fr ? "Hébergement" : "Hosting"}</h2><p className="mt-3">Hostinger International Limited<br />61 Lordou Vironos Street, 6023 Larnaca, {fr ? "Chypre" : "Cyprus"}.</p><p className="mt-3"><a href="https://www.hostinger.com/contacts" className="underline" target="_blank" rel="noreferrer">{fr ? "Contacter Hostinger" : "Contact Hostinger"}</a></p><p className="mt-3">{fr ? "Contact téléphonique publié pour le groupe Hostinger : " : "Published Hostinger group telephone contact: "}<a href="tel:+37064503378" className="underline">+370 645 03378</a>{fr ? " (bureau du registraire Hostinger operations, UAB)." : " (Hostinger operations, UAB registrar office)."} <a href="https://www.hostinger.com/legal/registrar-information" className="underline" target="_blank" rel="noreferrer">{fr ? "Coordonnées officielles" : "Official contact details"}</a>.</p></section>
      <section><h2 className="font-display text-2xl text-black">{fr ? "Données personnelles et cookies" : "Personal data and cookies"}</h2><p className="mt-3">{fr ? "Les informations sur les données utilisées, leurs destinataires, leur conservation et l’exercice de vos droits sont regroupées dans notre " : "Information about data use, recipients, retention and your rights is provided in our "}<Link href={`/${locale}/privacy`} className="underline">{fr ? "politique de confidentialité et cookies" : "privacy and cookies policy"}</Link>.</p></section>
    </div>
  </main><Footer locale={locale} /></>;
}

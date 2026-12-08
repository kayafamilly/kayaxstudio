import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VibePdfApp } from "@/app_store/vibepdf/VibePdfApp";
import { isLocale, siteUrl } from "@/lib/site";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = "VibePDF — " + (locale === "fr" ? "Votre agent documentaire PDF" : "Your PDF document agent");
  const description = locale === "fr" ? "Transformez vos PDF par le chat : composition complète, retouche d’une zone, aperçu et export éditable. Accès gratuit sans compte dans les quotas disponibles, clé personnelle facultative." : "Transform PDFs through chat: full composition, region edits, previews and editable exports. Free without an account within available quotas; your own key is optional.";
  return { title, description, alternates: { canonical: `/${locale}/labs/vibepdf`, languages: { fr: "/fr/labs/vibepdf", en: "/en/labs/vibepdf" } }, openGraph: { title, description, url: `${siteUrl}/${locale}/labs/vibepdf` } };
}
export default async function VibePdfPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <VibePdfApp locale={locale} />;
}

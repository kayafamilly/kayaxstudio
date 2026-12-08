import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FounderPage } from "@/components/FounderPage";
import { copy, isLocale, siteUrl } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dictionary = copy[locale];
  const title = `${dictionary.founderPage.eyebrow} — kayaXstudio`;
  const description = dictionary.founderPage.intro;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: {
      canonical: `/${locale}/founder`,
      languages: { fr: "/fr/founder", en: "/en/founder" },
    },
    openGraph: {
      type: "website",
      siteName: "kayaXstudio",
      title,
      description,
      url: `${siteUrl}/${locale}/founder`,
      locale: locale === "fr" ? "fr_FR" : "en_US",
      images: [{ url: "/og.png", width: 1536, height: 1024, alt: "kayaXstudio" }],
    },
  };
}

export default async function FounderRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <FounderPage locale={locale} />;
}

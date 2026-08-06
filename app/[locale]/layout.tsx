import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleDocument } from "@/components/LocaleDocument";
import { copy, isLocale, locales, siteUrl } from "@/lib/site";

type LocaleLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LocaleLayoutProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dictionary = copy[locale];
  return {
    title: dictionary.metadata.title,
    description: dictionary.metadata.description,
    alternates: {
      canonical: `/${locale}`,
      languages: { fr: "/fr", en: "/en" },
    },
    openGraph: { url: `${siteUrl}/${locale}`, locale: locale === "fr" ? "fr_FR" : "en_US" },
  };
}

export default async function LocaleLayout({ children, params }: LocaleLayoutProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <LocaleDocument locale={locale}>{children}</LocaleDocument>;
}

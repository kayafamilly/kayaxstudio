import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Manrope } from "next/font/google";
import { notFound } from "next/navigation";
import { copy, isLocale, locales, siteUrl } from "@/lib/site";
import "../globals.css";
import { AudienceTracking } from "@/components/AudienceTracking";

const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument-sans" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });

export const viewport: Viewport = {
  themeColor: "#f4f1ea",
  colorScheme: "light",
};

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
    metadataBase: new URL(siteUrl),
    title: dictionary.metadata.title,
    description: dictionary.metadata.description,
    robots: { index: true, follow: true },
    alternates: {
      canonical: `/${locale}`,
      languages: { fr: "/fr", en: "/en" },
    },
    openGraph: {
      type: "website",
      siteName: "kayaXstudio",
      title: dictionary.metadata.title,
      description: dictionary.metadata.description,
      url: `${siteUrl}/${locale}`,
      locale: locale === "fr" ? "fr_FR" : "en_US",
      images: [{ url: "/og.png", width: 1536, height: 1024, alt: "kayaXstudio" }],
    },
    twitter: { card: "summary_large_image", images: ["/og.png"] },
  };
}

export default async function LocaleLayout({ children, params }: LocaleLayoutProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} className="scroll-smooth">
      <body className={`${instrumentSans.variable} ${manrope.variable} bg-[#f4f1ea] font-sans text-[#0d0e12] antialiased`}>
        {children}
        {process.env.KAYAX_ANALYTICS_ENABLED === "true" && <AudienceTracking />}
      </body>
    </html>
  );
}

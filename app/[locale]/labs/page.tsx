import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import { MonitorDown } from "lucide-react";
import { requireTester } from "@/app_store/VibeDetector/access";
import { detectorEnabled } from "@/app_store/VibeDetector/local-testing";
import { Store } from "@/app_store/vibetest/Store";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = locale === "fr" ? "kayaXlabs — applications et expériences à découvrir" : "kayaXlabs — apps and experiences to explore";
  const description = locale === "fr" ? "Découvrez TestMe, VibeAR, GmailVibe, VibePDF, Shadow, Vocalia, VibeMobileStudio et Recruitment Agent. Essayez les bêtas ouvertes et suivez les projets en développement." : "Explore TestMe, VibeAR, GmailVibe, VibePDF, Shadow, Vocalia, VibeMobileStudio and Recruitment Agent. Try the open betas and follow projects in development.";
  return {
    title, description,
    alternates: { canonical: `/${locale}/labs`, languages: { fr: "/fr/labs", en: "/en/labs" } },
    openGraph: { title, description, url: `${siteUrl}/${locale}/labs` },
  };
}

export default async function LabsRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  let detectorTester = false;
  if (detectorEnabled()) {
    try { await requireTester(await headers()); detectorTester = true; } catch { /* Private prototype. */ }
  }
  return <><SiteHeader locale={locale} />
    <div className="border-b border-black/10 bg-[#eeedff] pt-16">
      <div className="editorial-container flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <p>{locale === "fr" ? "Retrouvez les applications kayaXstudio sur Windows." : "Find kayaXstudio apps on Windows."}</p>
        <Link href={`/${locale}/desktop`} className="inline-flex items-center gap-2 font-bold text-[#3039c9] hover:underline"><MonitorDown size={16} aria-hidden="true" />kayaXstudio Desktop</Link>
      </div>
    </div>
    <Store locale={locale} gmailPublic={process.env.GMAILVIBE_PUBLIC_ENABLED === "true"} detectorTester={detectorTester} /><Footer locale={locale} /></>;
}

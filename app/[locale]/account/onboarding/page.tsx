import { notFound } from "next/navigation";
import { OnboardingExperience } from "@/components/OnboardingExperience";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale } from "@/lib/site";
import { DesktopKeyGuide } from "@/components/DesktopKeyGuide";
import { desktopAccountApp } from "@/lib/desktop-account";

export default async function OnboardingPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; app?: string; intent?: string }> }) {
  const { locale } = await params;
  const { from, app, intent } = await searchParams;
  if (!isLocale(locale)) notFound();
  if (from === "desktop-app") return <DesktopKeyGuide locale={locale} app={desktopAccountApp(app)} required={intent === "key"} />;
  return <><SiteHeader locale={locale} /><OnboardingExperience locale={locale} fromGmailVibe={from === "gmailvibe"} fromVibePdf={from === "vibepdf"} fromDesktop={from === "desktop"} /><Footer locale={locale} /></>;
}

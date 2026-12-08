import { notFound } from "next/navigation";
import { AccountExperience } from "@/components/AccountExperience";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale } from "@/lib/site";
import { desktopAccountApp } from "@/lib/desktop-account";

export default async function AccountPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ mode?: string; from?: string; app?: string; verified?: string }> }) {
  const { locale } = await params;
  const { mode, from, app, verified } = await searchParams;
  if (!isLocale(locale)) notFound();
  const initialMode = mode === "login" || mode === "forgot" || mode === "reset" ? mode : "signup";
  if (from === "desktop-app") return <AccountExperience locale={locale} screen="account" initialMode={initialMode} desktopApp={desktopAccountApp(app)} resumeDesktop={verified === "1"} />;
  return <><SiteHeader locale={locale} /><AccountExperience locale={locale} screen="account" initialMode={initialMode} fromGmailVibe={from === "gmailvibe"} fromVibePdf={from === "vibepdf"} fromDesktop={from === "desktop"} fromDesktopLocal={from === "desktop-local" || from === "voiceme"} /><Footer locale={locale} /></>;
}

import { notFound } from "next/navigation";
import { AccountExperience } from "@/components/AccountExperience";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale } from "@/lib/site";

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if ((await searchParams).from === "desktop-app") return <AccountExperience locale={locale} screen="settings" desktopApp="" />;
  return <><SiteHeader locale={locale} /><AccountExperience locale={locale} screen="settings" /><Footer locale={locale} /></>;
}

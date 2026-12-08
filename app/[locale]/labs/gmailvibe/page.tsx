import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { GmailVibeApp } from "@/app_store/gmailvibe/GmailVibeApp";
import { currentAccount, oauthReady } from "@/app_store/gmailvibe/oauth-server";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { isLocale, siteUrl } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const publicEnabled = process.env.GMAILVIBE_PUBLIC_ENABLED === "true";
  const title = publicEnabled ? (locale === "fr" ? "GmailVibe — assistant email vocal" : "GmailVibe — voice email assistant") : (locale === "fr" ? "GmailVibe — en développement" : "GmailVibe — in development");
  const description = publicEnabled ? (locale === "fr" ? "Connectez Gmail et gérez vos emails par la voix, avec un aperçu contextuel." : "Connect Gmail and manage email by voice, with a contextual preview.") : (locale === "fr" ? "GmailVibe est en développement. Les tests publics sont suspendus pour le moment." : "GmailVibe is in development. Public testing is paused for now.");
  return { title, description, alternates: { canonical: `/${locale}/labs/gmailvibe`, languages: { fr: "/fr/labs/gmailvibe", en: "/en/labs/gmailvibe" } }, openGraph: { title, description, url: `${siteUrl}/${locale}/labs/gmailvibe` } };
}

export default async function GmailVibePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (process.env.GMAILVIBE_PUBLIC_ENABLED !== "true") {
    const fr = locale === "fr";
    return <><SiteHeader locale={locale} /><main className="flex min-h-[70vh] items-center bg-[#f5f2ec] px-6 py-20 text-[#101118]"><div className="mx-auto w-full max-w-4xl"><p className="eyebrow text-[#535dff]">GMAILVIBE</p><h1 className="mt-6 font-display text-[clamp(3.5rem,9vw,7rem)] leading-[0.92] tracking-[-0.075em]">{fr ? "En développement" : "In development"}</h1><p className="mt-7 max-w-2xl text-lg leading-relaxed text-black/60">{fr ? "Les tests publics de GmailVibe sont suspendus pour le moment. La connexion Gmail et l’assistant vocal ne sont pas accessibles." : "Public testing of GmailVibe is paused for now. Gmail connection and the voice assistant are unavailable."}</p><div className="mt-9 flex flex-wrap gap-5 text-sm font-semibold"><Link href={`/${locale}/labs`} className="rounded-full bg-[#101118] px-6 py-3 text-white">{fr ? "Retour aux Labs" : "Back to Labs"}</Link><Link href={`/${locale}/labs/gmailvibe/privacy`} className="px-2 py-3 text-[#535dff] underline">{fr ? "Données et confidentialité" : "Data and privacy"}</Link></div></div></main><Footer locale={locale} /></>;
  }
  const session = (await cookies()).get("gmailvibe_session")?.value;
  const account = currentAccount(session);
  return <GmailVibeApp locale={locale} publicEnabled initialAuth={{ oauthConfigured: oauthReady(), connected: Boolean(account), email: account?.email || null }} />;
}

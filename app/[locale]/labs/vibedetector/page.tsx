import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { isLocale } from "@/lib/site";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { requireTester } from "@/app_store/VibeDetector/access";
import { workerReady } from "@/app_store/VibeDetector/providers";
import { DetectorApp } from "@/app_store/VibeDetector/DetectorApp";
import { detectorEnabled, isLocalTestRequest } from "@/app_store/VibeDetector/local-testing";

export const metadata: Metadata = { title: "VibeDetector — MVP privé", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function DetectorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || !detectorEnabled()) notFound();
  const requestHeaders = await headers();
  let allowed = false;
  try { await requireTester(requestHeaders); allowed = true; } catch { /* Access remains closed. */ }
  const fr = locale === "fr";
  return <><SiteHeader locale={locale} />{allowed ? <DetectorApp locale={locale} localTesting={isLocalTestRequest(requestHeaders)} ready={await workerReady()} /> : <main className="min-h-[70vh] bg-[#f4f1ea] px-6 pb-20 pt-36"><div className="mx-auto max-w-3xl"><p className="eyebrow text-[#4c5cff]">VibeDetector</p><h1 className="mt-5 font-display text-5xl tracking-[-0.06em]">{fr ? "Tests privés" : "Private testing"}</h1><p className="mt-6 text-black/60">{fr ? "Connectez-vous avec un compte kayaXstudio vérifié et autorisé pour ce MVP." : "Sign in with a verified kayaXstudio account authorized for this MVP."}</p><Link href={`/${locale}/account?mode=login`} className="mt-8 inline-block rounded-full bg-[#0d0e12] px-6 py-3 text-sm font-bold text-white">{fr ? "Se connecter" : "Sign in"}</Link><Link href={`/${locale}/labs`} className="ml-5 text-sm underline">{fr ? "Retour aux Labs" : "Back to Labs"}</Link></div></main>}<Footer locale={locale} /></>;
}

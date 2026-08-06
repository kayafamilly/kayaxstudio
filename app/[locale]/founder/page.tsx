import { notFound } from "next/navigation";
import { FounderPage } from "@/components/FounderPage";
import { isLocale } from "@/lib/site";

export default async function FounderRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <FounderPage locale={locale} />;
}

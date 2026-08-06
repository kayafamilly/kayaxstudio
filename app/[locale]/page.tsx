import { notFound } from "next/navigation";
import { StudioHome } from "@/components/StudioHome";
import { isLocale } from "@/lib/site";

export default async function StudioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <StudioHome locale={locale} />;
}

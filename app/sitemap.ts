import type { MetadataRoute } from "next";
import { locales, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return locales.flatMap((locale) => [
    { url: `${siteUrl}/${locale}`, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/${locale}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${siteUrl}/${locale}/legal`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${siteUrl}/${locale}/labs`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/${locale}/desktop`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/${locale}/labs/vibepdf`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${siteUrl}/${locale}/labs/vibepdf/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/${locale}/labs/gmailvibe`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${siteUrl}/${locale}/labs/gmailvibe/privacy`, changeFrequency: "monthly", priority: 0.3 },
  ]);
}

import type { MetadataRoute } from "next";
import { locales, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return locales.flatMap((locale) => [
    { url: `${siteUrl}/${locale}`, lastModified: new Date(), changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/${locale}/founder`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
  ]);
}

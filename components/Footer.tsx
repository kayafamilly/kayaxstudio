import { Github } from "lucide-react";
import Link from "next/link";
import { StudioSocialLinks } from "@/components/StudioSocialLinks";
import { copy, type Locale } from "@/lib/site";

export function Footer({ locale }: { locale: Locale }) {
  const dictionary = copy[locale];
  return (
    <footer className="border-t border-black/15 bg-[#f4f1ea] py-8 text-[#0d0e12]">
      <div className="editorial-container grid gap-7 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <Link href={`/${locale}`} className="brand-wordmark text-2xl">kaya<span>X</span>studio</Link>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-black/50">{dictionary.footer.built}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-xs font-semibold text-black/60 sm:justify-end">
          <Link href={`/${locale}/privacy`} className="transition-colors hover:text-[#4c5cff]">{locale === "fr" ? "Confidentialité et cookies" : "Privacy and cookies"}</Link>
          <Link href={`/${locale}/legal`} className="transition-colors hover:text-[#4c5cff]">{locale === "fr" ? "Mentions légales" : "Legal notice"}</Link>
          <a href="https://x.com/" target="_blank" rel="noreferrer" aria-label="X (Twitter)" className="inline-flex items-center gap-1.5 transition-colors hover:text-[#4c5cff]"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M18.901 1H22l-6.77 7.737L23.195 23h-6.237l-4.885-7.523L5.49 23H2.39l7.24-8.275L1.997 1h6.395l4.415 6.838L18.901 1Zm-1.094 20h1.717L7.458 2.895H5.616L17.807 21Z" /></svg><span>X</span></a>
          <a href="https://github.com/kayafamilly" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-[#4c5cff]"><Github size={15} aria-hidden="true" /><span>GitHub</span></a>
          <StudioSocialLinks />
          <span className="w-full text-black/40 sm:w-auto">© {new Date().getFullYear()} {dictionary.footer.rights}</span>
        </div>
      </div>
    </footer>
  );
}

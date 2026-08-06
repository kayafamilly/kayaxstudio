import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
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
          <Link href={`/${locale}/founder`} className="transition-colors hover:text-[#4c5cff]">{dictionary.footer.founder}</Link>
          <a href="https://github.com/kayafamilly" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-[#4c5cff]">GitHub<ArrowUpRight size={12} aria-hidden="true" /></a>
          <a href="https://www.linkedin.com/in/chris-lo%C3%AFc-kaya-Kaya-859233a9/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-[#4c5cff]">LinkedIn<ArrowUpRight size={12} aria-hidden="true" /></a>
          <span className="w-full text-black/40 sm:w-auto">© {new Date().getFullYear()} {dictionary.footer.rights}</span>
        </div>
      </div>
    </footer>
  );
}

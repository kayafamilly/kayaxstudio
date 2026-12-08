"use client";

import { ArrowUpRight, LogOut, Menu, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { copy, type Locale } from "@/lib/site";
import { authClient } from "@/lib/auth-client";

export function SiteHeader({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const labels = copy[locale].nav;
  const { data: accountSession, isPending: accountPending } = authClient.useSession();
  const otherLocale: Locale = locale === "fr" ? "en" : "fr";
  const languagePath = pathname.replace(/^\/(fr|en)(?=\/|$)/, `/${otherLocale}`);
  const home = `/${locale}`;
  const links = [
    [labels.studio, home],
    [labels.expertise, `${home}#expertise`],
    [labels.work, `${home}#projects`],
    [labels.labs, `${home}/labs`],
  ] as const;

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    let previous = window.scrollY;
    const onScroll = () => {
      const current = window.scrollY;
      setHidden(current > previous && current > 140);
      previous = current;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b border-black/10 bg-[#f4f1ea]/90 backdrop-blur-md transition-transform duration-300 ${hidden && !open ? "-translate-y-full" : "translate-y-0"}`}>
      <nav aria-label="Main navigation" className="editorial-container flex h-16 items-center justify-between">
        <Link href={home} className="brand-wordmark text-xl text-[#0d0e12]" aria-label="kayaXstudio home">
          kaya<span>X</span>studio
        </Link>

        <div className="hidden items-center gap-7 md:flex">
          {links.map(([label, href]) => (
            <Link key={href} href={href} className={href === `${home}/labs` ? "inline-flex items-center gap-2 rounded-full border border-[#4c5cff]/30 bg-[#4c5cff]/10 px-3 py-1.5 text-xs font-bold text-[#3039c9] transition-colors hover:border-[#4c5cff]/60 hover:bg-[#4c5cff]/15" : "text-xs font-semibold text-black/60 transition-colors hover:text-black"}>{label}{href === `${home}/labs` && <span className="rounded-full bg-[#4c5cff] px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase leading-none tracking-[0.08em] text-white">New</span>}</Link>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {!accountPending && <>
            <Link href={accountSession?.user ? `${home}/account/settings` : `${home}/account?mode=login`} className="hidden items-center gap-1.5 rounded-full border border-black/15 px-3 py-2 text-xs font-bold transition-colors hover:border-[#4c5cff] hover:text-[#4c5cff] sm:inline-flex"><UserRound size={14} aria-hidden="true" /><span className="hidden lg:inline">{accountSession?.user ? locale === "fr" ? "Paramètres" : "Settings" : locale === "fr" ? "Connexion" : "Sign in"}</span></Link>
            {!accountSession?.user && <Link href={`${home}/account?mode=signup`} className="hidden rounded-full border border-black/15 px-3 py-2 text-xs font-bold transition-colors hover:border-[#4c5cff] hover:text-[#4c5cff] xl:inline-flex">{locale === "fr" ? "Inscription" : "Sign up"}</Link>}
            {accountSession?.user && <button type="button" onClick={async () => { await authClient.signOut(); router.push(home); }} aria-label={locale === "fr" ? "Déconnexion" : "Sign out"} className="hidden h-9 w-9 place-items-center rounded-full border border-black/15 transition-colors hover:border-[#4c5cff] hover:text-[#4c5cff] sm:grid"><LogOut size={14} aria-hidden="true" /></button>}
          </>}
          <div className="flex items-center text-[0.65rem] font-bold tracking-[0.08em] text-black/45" aria-label="Language selection">
            <span className="text-black">{locale.toUpperCase()}</span>
            <span className="mx-1.5">/</span>
            <Link href={languagePath} lang={otherLocale} className="transition-colors hover:text-[#4c5cff]">{otherLocale.toUpperCase()}</Link>
          </div>
          <Link href={`${home}#contact`} className="hidden items-center gap-1.5 rounded-full bg-[#0d0e12] px-4 py-2 text-xs font-bold text-[#f4f1ea] transition-colors hover:bg-[#4c5cff] sm:inline-flex">
            {labels.contact}<ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <button type="button" onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center text-[#0d0e12] md:hidden" aria-label={labels.menu} aria-expanded={open}>
            <Menu size={21} aria-hidden="true" />
          </button>
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-[60] min-h-screen bg-[#0d0e12] text-[#f4f1ea] md:hidden" role="dialog" aria-modal="true" aria-label={labels.menu}>
          <div className="flex min-h-screen flex-col px-5 py-4">
            <div className="flex h-12 items-center justify-between border-b border-white/15">
              <span className="brand-wordmark text-xl">kaya<span>X</span>studio</span>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="grid h-10 w-10 place-items-center" aria-label={labels.close}><X size={22} aria-hidden="true" /></button>
            </div>
            <div className="flex flex-1 flex-col justify-center">
              {links.map(([label, href]) => (
                <Link key={href} href={href} onClick={() => setOpen(false)} className={`border-b border-white/15 py-4 font-display text-[clamp(2.3rem,11vw,3.5rem)] font-medium leading-none tracking-[-0.055em] transition-colors hover:text-[#7d87ff] ${href === `${home}/labs` ? "border-l-4 border-l-[#7d87ff] bg-white/5 pl-4 text-[#aab0ff]" : ""}`}>{label}{href === `${home}/labs` && <span className="ml-3 inline-flex -translate-y-1 align-middle rounded-full bg-[#4c5cff] px-2 py-1 font-sans text-[0.65rem] font-extrabold uppercase leading-none tracking-[0.08em] text-white">New</span>}</Link>
              ))}
              <Link href={accountSession?.user ? `${home}/account/settings` : `${home}/account?mode=login`} onClick={() => setOpen(false)} className="border-b border-white/15 py-4 font-display text-[clamp(2.3rem,11vw,3.5rem)] font-medium leading-none tracking-[-0.055em]">{accountSession?.user ? locale === "fr" ? "Paramètres" : "Settings" : locale === "fr" ? "Connexion" : "Sign in"}</Link>
              {!accountSession?.user && <Link href={`${home}/account?mode=signup`} onClick={() => setOpen(false)} className="border-b border-white/15 py-4 font-display text-[clamp(2.3rem,11vw,3.5rem)] font-medium leading-none tracking-[-0.055em]">{locale === "fr" ? "Inscription" : "Sign up"}</Link>}
              {accountSession?.user && <button type="button" onClick={async () => { await authClient.signOut(); router.push(home); }} className="border-b border-white/15 py-4 text-left font-display text-[clamp(2.3rem,11vw,3.5rem)] font-medium leading-none tracking-[-0.055em]">{locale === "fr" ? "Déconnexion" : "Sign out"}</button>}
            </div>
            <div className="flex items-center justify-between border-t border-white/15 pt-4">
              <Link href={languagePath} onClick={() => setOpen(false)} lang={otherLocale} className="text-xs font-bold tracking-[0.12em]">{locale.toUpperCase()} / <span className="text-[#7d87ff]">{otherLocale.toUpperCase()}</span></Link>
              <Link href={`${home}#contact`} onClick={() => setOpen(false)} className="rounded-full bg-[#f4f1ea] px-4 py-2.5 text-xs font-bold text-[#0d0e12]">{labels.contact}</Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

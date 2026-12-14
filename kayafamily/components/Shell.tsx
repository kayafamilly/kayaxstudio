"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { LogOut, Moon, PanelRightClose, PanelRightOpen, Search, Sun } from "lucide-react";
import { MODULES, moduleFor, tintColors, type BrainInfo } from "@/lib/ui";
import { ModuleGlyph } from "./Icon";
import { CommandPalette } from "./CommandPalette";
import { ShadowPanel } from "./ShadowPanel";

export type ShellSpace = { id: string; slug: string; name: string; gradient: string; open: number };

type Props = {
  children: React.ReactNode;
  spaces: ShellSpace[];
  counts: { today: number; inbox: number };
  brains: BrainInfo[];
  defaultBrain: BrainInfo["id"] | null;
};

export function Shell({ children, spaces, counts, brains, defaultBrain }: Props) {
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const shadowOpen = usePref("kf-shadow", "open") !== "closed";
  const theme = usePref("kf-theme", "dark") === "light" ? "light" : "dark";
  const [brain, setBrain] = useState<BrainInfo["id"] | null>(defaultBrain);

  // Arc-style tint: each space and each module paints the frame with its own gradient.
  const space = pathname.startsWith("/projets/") ? spaces.find((s) => pathname.split("/")[2] === s.slug) : undefined;
  const tint = space?.gradient ?? moduleFor(pathname)?.tint ?? "graphite";
  useEffect(() => {
    const [a, b] = tintColors(tint);
    document.documentElement.style.setProperty("--space-a", a);
    document.documentElement.style.setProperty("--space-b", b);
  }, [tint]);

  const toggleShadow = useCallback(() => {
    setPref("kf-shadow", shadowOpen ? "closed" : "open");
  }, [shadowOpen]);

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setPref("kf-theme", next);
  }, [theme]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen((o) => !o); }
      if (mod && event.key.toLowerCase() === "j") {
        event.preventDefault();
        if (!shadowOpen) toggleShadow();
        requestAnimationFrame(() => document.getElementById("shadow-input")?.focus());
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === "l") { event.preventDefault(); toggleTheme(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shadowOpen, toggleShadow, toggleTheme]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <div className="frame" data-shadow={shadowOpen ? "open" : "closed"}>
      <div className="frame-tint" aria-hidden />
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">K</span>
          <span className="brand-name">Kaya<span>Family</span></span>
        </Link>
        <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
          <Search size={15} /> Rechercher, agir…
          <kbd>⌘K</kbd>
        </button>
        <LayoutGroup id="nav">
          <nav className="nav-section" aria-label="Modules">
            {MODULES.map((m) => (
              <Link key={m.href} href={m.href} className="nav-link" aria-current={isActive(m.href) ? "page" : undefined}>
                {isActive(m.href) && <motion.span layoutId="nav-active" className="nav-active" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <ModuleGlyph name={m.icon} />
                {m.label}
                {m.href === "/" && counts.today > 0 && <span className="count">{counts.today}</span>}
                {m.href === "/taches" && counts.inbox > 0 && <span className="count">{counts.inbox}</span>}
              </Link>
            ))}
          </nav>
          <div className="nav-label">Espaces</div>
          <nav className="spaces" aria-label="Espaces">
            {spaces.map((s) => {
              const href = `/projets/${s.slug}`;
              const [a, b] = tintColors(s.gradient);
              return (
                <Link key={s.slug} href={href} className="nav-link" aria-current={isActive(href) ? "page" : undefined}>
                  {isActive(href) && <motion.span layoutId="nav-active" className="nav-active" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                  <span className="space-dot" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
                  {s.open > 0 && <span className="count">{s.open}</span>}
                </Link>
              );
            })}
          </nav>
        </LayoutGroup>
        <div className="sidebar-foot">
          <Link href="/reglages" className="icon-btn" title="Réglages" aria-label="Réglages"><ModuleGlyph name="settings" /></Link>
          <button className="icon-btn" onClick={toggleTheme} title="Thème clair ou sombre (⇧⌘L)" aria-label="Changer de thème">
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <span className="spacer" />
          <button className="icon-btn" onClick={toggleShadow} title="Panneau Shadow (⌘J)" aria-label="Afficher ou masquer Shadow">
            {shadowOpen ? <PanelRightClose /> : <PanelRightOpen />}
          </button>
          <form action="/api/auth/logout" method="post">
            <button className="icon-btn" title="Se déconnecter" aria-label="Se déconnecter"><LogOut /></button>
          </form>
        </div>
      </aside>

      <main className="card">
        <div className="card-scroll" id="main-scroll">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{ minHeight: "100%", height: "100%" }}
          >
            {children}
          </motion.div>
        </div>
      </main>

      <AnimatePresence initial={false}>
        {shadowOpen && (
          <motion.div
            key="shadow"
            initial={{ opacity: 0, x: 24, width: 0 }}
            animate={{ opacity: 1, x: 0, width: 400 }}
            exit={{ opacity: 0, x: 24, width: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            style={{ display: "flex", minHeight: 0 }}
          >
            <ShadowPanel brains={brains} brain={brain} onBrainChange={setBrain} onClose={toggleShadow} />
          </motion.div>
        )}
      </AnimatePresence>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} spaces={spaces} onToggleTheme={toggleTheme}
        onAskShadow={(q) => {
          if (!shadowOpen) toggleShadow();
          window.dispatchEvent(new CustomEvent("shadow:ask", { detail: q }));
        }} />
    </div>
  );
}

// Preferences live in localStorage; this tiny store lets React read them without a hydration mismatch.
const PREF_EVENT = "kf-pref";

function setPref(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event(PREF_EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(PREF_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(PREF_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function usePref(key: string, fallback: string) {
  return useSyncExternalStore(
    subscribe,
    () => (key === "kf-theme" ? document.documentElement.dataset.theme : localStorage.getItem(key)) ?? fallback,
    () => fallback,
  );
}

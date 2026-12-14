"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { AnimatePresence, motion } from "motion/react";
import { FileText, Moon, NotebookPen, Sparkles } from "lucide-react";
import { createNoteAction, searchAction } from "@/app/actions";
import { MODULES, tintColors } from "@/lib/ui";
import type { SearchHit } from "@/lib/data";
import { ModuleGlyph } from "./Icon";
import type { ShellSpace } from "./Shell";

const ENTITY_LABEL: Record<string, string> = {
  project: "Projet", task: "Tâche", note: "Note", content: "Contenu", goal: "Objectif",
  decision: "Décision", memory: "Mémoire", event: "Agenda", client: "Client",
};

function hrefFor(hit: SearchHit, spaces: ShellSpace[]) {
  switch (hit.entity) {
    case "project": return `/projets/${spaces.find((s) => s.id === hit.entity_id)?.slug ?? ""}`;
    case "note": return `/notebook/${hit.entity_id}`;
    case "task": return "/taches";
    case "event": return "/agenda";
    case "content": return "/contenus";
    case "memory": return "/shadow";
    default: return "/strategie";
  }
}

export function CommandPalette({ open, onClose, spaces, onToggleTheme, onAskShadow }: {
  open: boolean;
  onClose: () => void;
  spaces: ShellSpace[];
  onToggleTheme: () => void;
  onAskShadow: (question: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && <PaletteBody onClose={onClose} spaces={spaces} onToggleTheme={onToggleTheme} onAskShadow={onAskShadow} />}
    </AnimatePresence>
  );
}

/** Mounted on each opening, so the query starts empty every time. */
function PaletteBody({ onClose, spaces, onToggleTheme, onAskShadow }: {
  onClose: () => void;
  spaces: ShellSpace[];
  onToggleTheme: () => void;
  onAskShadow: (question: string) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ q: string; hits: SearchHit[] }>({ q: "", hits: [] });
  const hits = query.trim().length < 2 || results.q !== query.trim() ? [] : results.hits;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => { searchAction(q).then((h) => setResults({ q, hits: h })).catch(() => undefined); }, 140);
    return () => clearTimeout(timer);
  }, [query]);

  const run = (fn: () => void) => { onClose(); fn(); };

  return (
        <motion.div className="palette-backdrop" onMouseDown={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <motion.div className="palette" onMouseDown={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ type: "spring", stiffness: 520, damping: 36 }}>
            <Command label="Palette de commandes" shouldFilter={true} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
              <Command.Input autoFocus value={query} onValueChange={setQuery} placeholder="Chercher partout, aller à un espace, demander à Shadow…" />
              <Command.List>
                <Command.Empty>Rien trouvé. Appuie sur Entrée pour demander à Shadow.</Command.Empty>
                {query.trim().length > 1 && (
                  <Command.Group heading="Shadow" forceMount>
                    <Command.Item value={`shadow ${query}`} onSelect={() => run(() => onAskShadow(query))} forceMount>
                      <Sparkles /> Demander à Shadow : « {query} »
                    </Command.Item>
                  </Command.Group>
                )}
                {hits.length > 0 && (
                  <Command.Group heading="Résultats" forceMount>
                    {hits.map((h) => (
                      <Command.Item key={`${h.entity}-${h.entity_id}`} value={`${h.title} ${h.snippet} ${h.entity_id}`} forceMount
                        onSelect={() => run(() => router.push(hrefFor(h, spaces)))}>
                        <FileText />
                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.title}</span>
                        <span className="chip" style={{ marginLeft: "auto" }}>{ENTITY_LABEL[h.entity] ?? h.entity}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                <Command.Group heading="Aller à">
                  {MODULES.map((m) => (
                    <Command.Item key={m.href} value={`aller ${m.label}`} onSelect={() => run(() => router.push(m.href))}>
                      <ModuleGlyph name={m.icon} /> {m.label}
                    </Command.Item>
                  ))}
                  <Command.Item value="aller réglages" onSelect={() => run(() => router.push("/reglages"))}>
                    <ModuleGlyph name="settings" /> Réglages
                  </Command.Item>
                </Command.Group>
                <Command.Group heading="Espaces">
                  {spaces.map((s) => {
                    const [a, b] = tintColors(s.gradient);
                    return (
                      <Command.Item key={s.slug} value={`espace ${s.name}`} onSelect={() => run(() => router.push(`/projets/${s.slug}`))}>
                        <span className="space-dot" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} /> {s.name}
                      </Command.Item>
                    );
                  })}
                </Command.Group>
                <Command.Group heading="Actions">
                  <Command.Item value="nouvelle note" onSelect={() => run(() => { createNoteAction(); })}>
                    <NotebookPen /> Nouvelle note
                  </Command.Item>
                  <Command.Item value="thème clair sombre" onSelect={() => run(onToggleTheme)}>
                    <Moon /> Basculer le thème
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
  );
}

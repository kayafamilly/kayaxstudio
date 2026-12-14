"use client";

import { useRef, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, X } from "lucide-react";
import { forgetAction, rememberAction } from "@/app/actions";

type Item = { id: string; fact: string; source: string; when: string; by: string };

export function MemoryList({ items }: { items: Item[] }) {
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={ref} className="quick-add" style={{ marginBottom: 12 }} action={async (f) => { await rememberAction(f); ref.current?.reset(); }}>
        <input name="fact" className="input" placeholder="Apprends à Shadow un fait durable…" required minLength={3} aria-label="Nouveau souvenir" />
        <button className="btn btn-primary" aria-label="Mémoriser"><Plus /></button>
      </form>
      {items.length === 0 && <div className="empty">Shadow n&apos;a encore rien mémorisé. Il apprend en discutant avec toi.</div>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        <AnimatePresence initial={false}>
          {items.map((m) => (
            <motion.li key={m.id} layout exit={{ opacity: 0, height: 0 }} className="journal-item" style={{ gridTemplateColumns: "1fr auto" }}>
              <div>
                <div style={{ fontWeight: 550 }}>{m.fact}</div>
                <div className="faint" style={{ fontSize: 11.5 }}>{m.source || (m.by === "shadow" ? "Appris par Shadow" : "Ajouté")} · {m.when}</div>
              </div>
              <button className="icon-btn" title="Oublier" aria-label="Oublier ce fait" onClick={() => startTransition(() => forgetAction(m.id))}><X /></button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </>
  );
}

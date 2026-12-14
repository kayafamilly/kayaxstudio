"use client";

import { useOptimistic, useRef, useTransition } from "react";
import { motion } from "motion/react";
import { Plus, Sparkles } from "lucide-react";
import { createContentAction, moveContentAction } from "@/app/actions";
import { formatDay } from "@/lib/dates";
import { NETWORKS, STAGES } from "@/lib/ui";

type Item = { id: string; title: string; network: string; stage: string; planned_for: string | null; created_by: string };

export function ContentBoard({ items }: { items: Item[] }) {
  const [, startTransition] = useTransition();
  const [optimistic, move] = useOptimistic(items, (state, { id, stage }: { id: string; stage: string }) => state.map((i) => (i.id === id ? { ...i, stage } : i)));
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <form ref={formRef} className="quick-add" style={{ marginBottom: 16 }} action={async (form) => { await createContentAction(form); formRef.current?.reset(); }}>
        <input name="title" className="input" placeholder="Une idée de contenu…" required aria-label="Titre du contenu" />
        <select name="network" className="select" style={{ width: 150 }} aria-label="Réseau" defaultValue="youtube">
          {Object.entries(NETWORKS).map(([id, n]) => <option key={id} value={id}>{n.label}</option>)}
        </select>
        <input name="planned_for" type="date" className="input" style={{ width: 150 }} aria-label="Date prévue" />
        <button className="btn btn-primary" aria-label="Ajouter"><Plus /></button>
      </form>
      <div className="kanban">
        {STAGES.map((stage) => {
          const cards = optimistic.filter((i) => i.stage === stage.id);
          return (
            <div key={stage.id} className="lane"
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.style.borderColor = "var(--accent)"; }}
              onDragLeave={(e) => { e.currentTarget.style.borderColor = ""; }}
              onDrop={(e) => {
                e.currentTarget.style.borderColor = "";
                const id = e.dataTransfer.getData("text/plain");
                if (!id) return;
                startTransition(async () => { move({ id, stage: stage.id }); await moveContentAction(id, stage.id); });
              }}>
              <div className="lane-head">{stage.label}<span className="spacer" /><span className="mono faint">{cards.length}</span></div>
              {cards.map((c) => (
                <motion.div key={c.id} layout layoutId={c.id} className="lane-card" draggable
                  onDragStartCapture={(e: React.DragEvent<HTMLDivElement>) => e.dataTransfer.setData("text/plain", c.id)}
                  transition={{ type: "spring", stiffness: 500, damping: 40 }} style={{ cursor: "grab" }}>
                  <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                    <span className="chip" style={{ height: 20 }}><span className="dot" style={{ background: NETWORKS[c.network]?.color }} />{NETWORKS[c.network]?.label ?? c.network}</span>
                    {c.created_by === "shadow" && <Sparkles size={12} className="faint" />}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{c.title}</div>
                  {c.planned_for && <div className="faint mono" style={{ fontSize: 11, marginTop: 4 }}>{formatDay(c.planned_for)}</div>}
                </motion.div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

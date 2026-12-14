"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Repeat, Sparkles, Trash2 } from "lucide-react";
import { deleteTaskAction, toggleTaskAction } from "@/app/actions";

export type TaskView = {
  id: string; title: string; done: boolean; priority: number; recurrence: string | null; createdBy: string;
  due: { label: string; tone: "late" | "today" | "soon" | "later" } | null;
  project: { name: string; colors: readonly [string, string] } | null;
};

export function TaskList({ tasks, empty = "Rien ici. Profite." }: { tasks: TaskView[]; empty?: string }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [, startTransition] = useTransition();

  if (tasks.length === 0) return <div className="empty">{empty}</div>;

  return (
    <ul className="task-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      <AnimatePresence initial={false}>
        {tasks.map((t) => {
          const isDone = done[t.id] ?? t.done;
          return (
            <motion.li key={t.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20, height: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className={`task${isDone ? " done" : ""}`}>
              <button role="checkbox" aria-checked={isDone} aria-label={isDone ? "Rouvrir" : "Terminer"}
                className={`check${t.priority === 1 && !isDone ? " prio-1" : ""}`}
                onClick={() => {
                  setDone((d) => ({ ...d, [t.id]: !isDone }));
                  startTransition(() => toggleTaskAction(t.id, !isDone));
                }}>
                <AnimatePresence>
                  {isDone && (
                    <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 600, damping: 22 }} style={{ display: "grid" }}>
                      <Check strokeWidth={3.4} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
              <div style={{ minWidth: 0 }}>
                <div className="task-title">{t.title}</div>
                <div className="task-meta">
                  {t.due && <span className={`chip chip-${t.due.tone}`}>{t.due.label}</span>}
                  {t.project && (
                    <span className="chip"><span className="dot" style={{ background: `linear-gradient(135deg, ${t.project.colors[0]}, ${t.project.colors[1]})` }} />{t.project.name}</span>
                  )}
                  {t.recurrence && <span className="chip"><Repeat size={11} />{t.recurrence === "daily" ? "Chaque jour" : t.recurrence === "weekly" ? "Chaque semaine" : "Chaque mois"}</span>}
                  {t.createdBy === "shadow" && <span className="chip" title="Créée par Shadow"><Sparkles size={11} />Shadow</span>}
                </div>
              </div>
              <button className="icon-btn" aria-label="Supprimer" title="Supprimer (annulable dans le journal)" style={{ width: 28, height: 28 }}
                onClick={() => startTransition(() => deleteTaskAction(t.id))}>
                <Trash2 />
              </button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

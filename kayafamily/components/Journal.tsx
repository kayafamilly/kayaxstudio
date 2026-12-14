"use client";

import { useTransition } from "react";
import { Undo2 } from "lucide-react";
import { undoJournalAction } from "@/app/actions";

export type JournalEntry = { id: string; actor: string; summary: string; when: string; status: string; undoable: boolean };

const ACTOR = {
  shadow: { label: "S", bg: "linear-gradient(135deg, #ff9a5a, #ff5f8f)", title: "Shadow" },
  owner: { label: "C", bg: "linear-gradient(135deg, #4c5cff, #22d3ee)", title: "Chris-Loïc" },
  mcp: { label: "M", bg: "linear-gradient(135deg, #64748b, #a855f7)", title: "Claude Code / Codex (MCP)" },
} as const;

export function Journal({ entries }: { entries: JournalEntry[] }) {
  const [pending, startTransition] = useTransition();
  if (entries.length === 0) return <div className="empty">Aucune action pour l&apos;instant.</div>;
  return (
    <div>
      {entries.map((e) => {
        const actor = ACTOR[e.actor as keyof typeof ACTOR] ?? ACTOR.owner;
        return (
          <div key={e.id} className="journal-item" style={e.status === "undone" ? { opacity: 0.45 } : undefined}>
            <span className="avatar" style={{ background: actor.bg }} title={actor.title}>{actor.label}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: e.status === "undone" ? "line-through" : undefined }}>{e.summary}</div>
              <div className="faint" style={{ fontSize: 11.5 }}>{actor.title} · {e.when}</div>
            </div>
            {e.undoable && e.status === "done" ? (
              <button className="btn btn-ghost btn-sm" disabled={pending} onClick={() => startTransition(() => undoJournalAction(e.id))} title="Annuler cette action">
                <Undo2 /> Annuler
              </button>
            ) : <span />}
          </div>
        );
      })}
    </div>
  );
}

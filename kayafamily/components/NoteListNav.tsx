"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Pin } from "lucide-react";

type NoteLink = { id: string; title: string; pinned: boolean; meta: string; excerpt: string; project: { name: string; colors: readonly [string, string] } | null };

export function NoteListNav({ notes }: { notes: NoteLink[] }) {
  const pathname = usePathname();
  const [filter, setFilter] = useState("");
  const shown = filter ? notes.filter((n) => `${n.title} ${n.excerpt} ${n.project?.name ?? ""}`.toLowerCase().includes(filter.toLowerCase())) : notes;
  return (
    <>
      <input className="input" placeholder="Filtrer les notes…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ marginBottom: 10 }} aria-label="Filtrer les notes" />
      {shown.length === 0 && <p className="muted" style={{ padding: "0 8px", fontSize: 13 }}>Aucune note.</p>}
      {shown.map((n) => (
        <Link key={n.id} href={`/notebook/${n.id}`} className={`note-item${pathname === `/notebook/${n.id}` ? " active" : ""}`}>
          <div className="row" style={{ gap: 6 }}>
            {n.pinned && <Pin size={12} style={{ color: "var(--accent)", flex: "none" }} />}
            <span style={{ fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.title}</span>
          </div>
          {n.excerpt && <div className="muted" style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.excerpt}</div>}
          <div className="row faint" style={{ fontSize: 11.5, gap: 6, marginTop: 2 }}>
            {n.project && <span className="space-dot" style={{ width: 8, height: 8, borderRadius: 3, background: `linear-gradient(135deg, ${n.project.colors[0]}, ${n.project.colors[1]})` }} />}
            {n.project?.name}{n.project ? " · " : ""}{n.meta}
          </div>
        </Link>
      ))}
    </>
  );
}

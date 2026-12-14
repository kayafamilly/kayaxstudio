import Link from "next/link";
import { NewNoteButton } from "@/components/NewNoteButton";
import { NoteListNav } from "@/components/NoteListNav";
import { listNotes, listProjects } from "@/lib/data";
import { gradientOf } from "@/lib/gradients";
import { NOTE_KINDS } from "@/lib/ui";
import { timeAgo } from "@/lib/views";

export default function NotebookLayout({ children }: { children: React.ReactNode }) {
  const projects = new Map(listProjects().map((p) => [p.id, p]));
  const notes = listNotes().map((n) => {
    const p = n.project_id ? projects.get(n.project_id) : undefined;
    return {
      id: n.id, title: n.title, pinned: n.pinned === 1, meta: `${NOTE_KINDS[n.kind] ?? n.kind} · ${timeAgo(n.updated_at)}`,
      project: p ? { name: p.name, colors: gradientOf(p.gradient) } : null,
      excerpt: n.body.replace(/[#*_>`-]/g, "").slice(0, 90),
    };
  });
  return (
    <div className="notebook">
      <aside className="note-list">
        <div className="row" style={{ padding: "0 6px 12px" }}>
          <Link href="/notebook" className="section-title">Notebook</Link>
          <span className="spacer" />
          <NewNoteButton />
        </div>
        <NoteListNav notes={notes} />
      </aside>
      <div className="note-editor">{children}</div>
    </div>
  );
}

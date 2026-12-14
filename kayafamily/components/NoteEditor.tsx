"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eye, LoaderCircle, PencilLine, Sparkles, Trash2 } from "lucide-react";
import { deleteNoteAction, saveNoteAction } from "@/app/actions";
import { NOTE_KINDS } from "@/lib/ui";
import { Markdown } from "./Markdown";

type Props = { note: { id: string; title: string; body: string; kind: string; createdBy: string }; projectName: string | null };

export function NoteEditor({ note, projectName }: Props) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [mode, setMode] = useState<"edit" | "read">(note.body ? "read" : "edit");
  const [state, setState] = useState<"saved" | "dirty" | "saving">("saved");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Autosave 800 ms after the last keystroke.
  useEffect(() => {
    if (state !== "dirty") return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setState("saving");
      await saveNoteAction(note.id, title, body);
      setState("saved");
    }, 800);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [title, body, state, note.id]);

  return (
    <article style={{ maxWidth: 760, margin: "0 auto" }}>
      <div className="row wrap" style={{ marginBottom: 14, gap: 6 }}>
        <span className="chip">{NOTE_KINDS[note.kind] ?? note.kind}</span>
        {projectName && <span className="chip">{projectName}</span>}
        {note.createdBy === "shadow" && <span className="chip"><Sparkles size={11} /> Écrite par Shadow</span>}
        <span className="spacer" />
        <span className="faint row" style={{ fontSize: 12, gap: 4 }}>
          {state === "saving" ? <><LoaderCircle size={12} className="spin" /> Enregistrement</> : state === "dirty" ? "Modifié" : <><Check size={12} /> Enregistré</>}
        </span>
        <div className="segmented">
          <button aria-pressed={mode === "edit"} onClick={() => setMode("edit")}>{mode === "edit" && <span className="seg-active" />}<PencilLine size={13} /></button>
          <button aria-pressed={mode === "read"} onClick={() => setMode("read")}>{mode === "read" && <span className="seg-active" />}<Eye size={13} /></button>
        </div>
        <button className="icon-btn" title="Supprimer (annulable)" aria-label="Supprimer la note" onClick={() => deleteNoteAction(note.id)}><Trash2 /></button>
      </div>
      <input className="note-title-input" value={title} aria-label="Titre"
        onChange={(e) => { setTitle(e.target.value); setState("dirty"); }} />
      {mode === "edit" ? (
        <textarea className="note-body-input" value={body} aria-label="Contenu (Markdown)" autoFocus={!note.body}
          placeholder="Écris en Markdown… # titres, - listes, **gras**, [liens](https://…)"
          onChange={(e) => { setBody(e.target.value); setState("dirty"); }} style={{ marginTop: 14 }} />
      ) : (
        <div style={{ marginTop: 14, cursor: "text" }} onDoubleClick={() => setMode("edit")}>
          {body ? <Markdown>{body}</Markdown> : <p className="muted">Note vide. Double-clique pour écrire.</p>}
        </div>
      )}
    </article>
  );
}

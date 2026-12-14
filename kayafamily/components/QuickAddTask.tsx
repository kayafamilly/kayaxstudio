"use client";

import { useRef } from "react";
import { Plus } from "lucide-react";
import { createTaskAction } from "@/app/actions";

export function QuickAddTask({ projects, project, defaultDue }: { projects?: Array<{ slug: string; name: string }>; project?: string; defaultDue?: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} className="quick-add" action={async (form) => { await createTaskAction(form); formRef.current?.reset(); }}>
      <input name="title" className="input" placeholder="Ajouter une tâche…" aria-label="Nouvelle tâche" autoComplete="off" required />
      {project ? <input type="hidden" name="project" value={project} /> : projects && (
        <select name="project" className="select" aria-label="Projet" style={{ width: 170 }} defaultValue="">
          <option value="">Sans projet</option>
          {projects.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
        </select>
      )}
      <input name="due" type="date" className="input" aria-label="Échéance" defaultValue={defaultDue} style={{ width: 150 }} />
      <select name="priority" className="select" aria-label="Priorité" defaultValue="2" style={{ width: 110 }}>
        <option value="1">Haute</option>
        <option value="2">Normale</option>
        <option value="3">Basse</option>
      </select>
      <button className="btn btn-primary" aria-label="Ajouter"><Plus /></button>
    </form>
  );
}

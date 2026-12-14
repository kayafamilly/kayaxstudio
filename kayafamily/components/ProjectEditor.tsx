"use client";

import { useState, useTransition } from "react";
import { Check, Pencil } from "lucide-react";
import { updateProjectAction } from "@/app/actions";
import { GRADIENTS } from "@/lib/gradients";
import { HEALTH, STATUS } from "@/lib/ui";

type Editable = { slug: string; status: string; health: string; summary: string; objective: string; next_milestone: string; milestone_date: string | null; gradient: string; url: string | null };

export function ProjectEditor({ project }: { project: Editable }) {
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    status: project.status, health: project.health, summary: project.summary, objective: project.objective,
    next_milestone: project.next_milestone, milestone_date: project.milestone_date ?? "", gradient: project.gradient, url: project.url ?? "",
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  if (!editing) {
    return <button className="btn btn-sm" onClick={() => setEditing(true)}><Pencil /> Modifier la fiche</button>;
  }
  return (
    <form className="tile stack" style={{ marginTop: 14 }} onSubmit={(e) => {
      e.preventDefault();
      const patch: Record<string, string> = Object.fromEntries(Object.entries(form).filter(([, v]) => v !== ""));
      startTransition(async () => { await updateProjectAction(project.slug, patch); setEditing(false); });
    }}>
      <div className="row wrap">
        <label className="stack" style={{ gap: 4, flex: 1, minWidth: 140 }}><span className="eyebrow">Statut</span>
          <select className="select" value={form.status} onChange={set("status")}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="stack" style={{ gap: 4, flex: 1, minWidth: 140 }}><span className="eyebrow">Santé</span>
          <select className="select" value={form.health} onChange={set("health")}>{Object.entries(HEALTH).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        </label>
        <label className="stack" style={{ gap: 4, flex: 1, minWidth: 140 }}><span className="eyebrow">Couleur</span>
          <select className="select" value={form.gradient} onChange={set("gradient")}>{Object.keys(GRADIENTS).map((k) => <option key={k} value={k}>{k}</option>)}</select>
        </label>
      </div>
      <label className="stack" style={{ gap: 4 }}><span className="eyebrow">Résumé</span><textarea className="textarea" value={form.summary} onChange={set("summary")} /></label>
      <label className="stack" style={{ gap: 4 }}><span className="eyebrow">Objectif</span><input className="input" value={form.objective} onChange={set("objective")} /></label>
      <div className="row wrap">
        <label className="stack" style={{ gap: 4, flex: 2, minWidth: 200 }}><span className="eyebrow">Prochain jalon</span><input className="input" value={form.next_milestone} onChange={set("next_milestone")} /></label>
        <label className="stack" style={{ gap: 4, flex: 1, minWidth: 150 }}><span className="eyebrow">Date</span><input className="input" type="date" value={form.milestone_date} onChange={set("milestone_date")} /></label>
      </div>
      <label className="stack" style={{ gap: 4 }}><span className="eyebrow">URL</span><input className="input" value={form.url} onChange={set("url")} /></label>
      <div className="row"><span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Annuler</button>
        <button className="btn btn-primary" disabled={pending}><Check /> Enregistrer</button>
      </div>
    </form>
  );
}

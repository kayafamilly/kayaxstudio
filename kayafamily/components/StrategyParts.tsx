"use client";

import { useRef, useState, useTransition } from "react";
import { motion } from "motion/react";
import { Plus } from "lucide-react";
import { createGoalAction, logDecisionAction, updateGoalProgressAction } from "@/app/actions";

type Option = { slug: string; name: string };

export function GoalForm({ projects }: { projects: Option[] }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className="stack" action={async (f) => { await createGoalAction(f); ref.current?.reset(); }}>
      <input name="title" className="input" placeholder="Ex. 500 abonnés YouTube" required aria-label="Objectif" />
      <textarea name="key_results" className="textarea" placeholder="Résultats clés, un par ligne" style={{ minHeight: 70 }} aria-label="Résultats clés" />
      <div className="row">
        <select name="project" className="select" defaultValue="" aria-label="Projet">
          <option value="">Tout le studio</option>
          {projects.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
        </select>
        <button className="btn btn-primary"><Plus /> Ajouter</button>
      </div>
    </form>
  );
}

export function GoalCard({ goal, project }: { goal: { id: string; title: string; key_results: string; progress: number }; project: { name: string; colors: readonly [string, string] } | null }) {
  const [value, setValue] = useState(goal.progress);
  const [, startTransition] = useTransition();
  const krs = goal.key_results.split("\n").map((k) => k.trim()).filter(Boolean);
  return (
    <div className="tile hoverable">
      <div className="row" style={{ marginBottom: 8 }}>
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 650, fontSize: 17, letterSpacing: "-0.02em" }}>{goal.title}</span>
        <span className="spacer" />
        <span className="mono" style={{ fontWeight: 700 }}>{value}%</span>
      </div>
      <div className="progress" style={{ marginBottom: 10 }}>
        <motion.i initial={{ width: 0 }} animate={{ width: `${value}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }}
          style={project ? { background: `linear-gradient(90deg, ${project.colors[0]}, ${project.colors[1]})` } : undefined} />
      </div>
      <input type="range" min={0} max={100} step={5} value={value} aria-label="Progression"
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={() => startTransition(() => updateGoalProgressAction(goal.id, value))}
        onKeyUp={() => startTransition(() => updateGoalProgressAction(goal.id, value))}
        style={{ width: "100%", accentColor: "var(--accent)" }} />
      {krs.length > 0 && <ul style={{ margin: "8px 0 0", paddingLeft: 18, color: "var(--muted)", fontSize: 13 }}>{krs.map((k) => <li key={k}>{k}</li>)}</ul>}
      {project && <span className="chip" style={{ marginTop: 10 }}><span className="dot" style={{ background: project.colors[0] }} />{project.name}</span>}
    </div>
  );
}

export function DecisionForm({ projects }: { projects: Option[] }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className="stack" action={async (f) => { await logDecisionAction(f); ref.current?.reset(); }}>
      <input name="decision" className="input" placeholder="J'ai décidé que…" required aria-label="Décision" />
      <div className="row">
        <input name="reason" className="input" placeholder="Parce que…" aria-label="Raison" />
        <select name="project" className="select" defaultValue="" style={{ width: 180 }} aria-label="Projet">
          <option value="">Studio</option>
          {projects.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
        </select>
        <button className="btn"><Plus /> Consigner</button>
      </div>
    </form>
  );
}

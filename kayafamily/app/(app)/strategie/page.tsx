import type { Metadata } from "next";
import { Briefcase, Scale, Target } from "lucide-react";
import { Rings } from "@/components/Charts";
import { DecisionForm, GoalCard, GoalForm } from "@/components/StrategyParts";
import { listClients, listDecisions, listGoals, listProjects } from "@/lib/data";
import { currentQuarter, formatDay } from "@/lib/dates";
import { gradientOf } from "@/lib/gradients";

export const metadata: Metadata = { title: "Stratégie" };

export default function StrategyPage() {
  const quarter = currentQuarter();
  const projects = listProjects();
  const byId = new Map(projects.map((p) => [p.id, p]));
  const goals = listGoals(quarter);
  const decisions = listDecisions();
  const clients = listClients();
  const pipeline = clients.filter((c) => c.status !== "lost").reduce((sum, c) => sum + (c.amount_eur ?? 0), 0);
  const average = goals.length ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;
  const options = projects.map((p) => ({ slug: p.slug, name: p.name }));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Stratégie · {quarter.replace("-", " ")}</div>
          <h1 className="title">Où va <span className="serif">kayaXstudio</span></h1>
          <p className="subtitle">Les objectifs du trimestre, les décisions qui comptent et les prestations. Shadow s&apos;en sert pour arbitrer tes priorités.</p>
        </div>
      </header>

      <div className="grid grid-12">
        <section className="tile glow-tile span-5">
          <h2 className="tile-title"><Target /> Avancement du trimestre</h2>
          <Rings size={170} rings={[
            { label: "Moyenne des objectifs", value: average, colors: gradientOf("aurora") },
            ...goals.slice(0, 2).map((g, i) => ({ label: g.title, value: g.progress, colors: gradientOf(["coral", "lime"][i]) })),
          ]} />
        </section>
        <section className="tile span-7">
          <h2 className="tile-title"><Target /> Nouvel objectif</h2>
          <GoalForm projects={options} />
        </section>
      </div>

      <section className="section">
        <div className="section-head"><h2 className="section-title">Objectifs</h2><span className="muted mono">{goals.length}</span></div>
        {goals.length ? (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}>
            {goals.map((g) => {
              const p = g.project_id ? byId.get(g.project_id) : undefined;
              return <GoalCard key={g.id} goal={{ id: g.id, title: g.title, key_results: g.key_results, progress: g.progress }} project={p ? { name: p.name, colors: gradientOf(p.gradient) } : null} />;
            })}
          </div>
        ) : <div className="empty">Aucun objectif pour {quarter}. Demande à Shadow : « propose-moi 3 objectifs pour ce trimestre ».</div>}
      </section>

      <div className="grid grid-12 section">
        <section className="tile span-7">
          <h2 className="tile-title"><Scale /> Journal des décisions</h2>
          <DecisionForm projects={options} />
          <div className="stack" style={{ gap: 14, marginTop: 16 }}>
            {decisions.slice(0, 20).map((d) => {
              const p = d.project_id ? byId.get(d.project_id) : undefined;
              return (
                <div key={d.id} style={{ paddingLeft: 14, borderLeft: `2px solid ${p ? gradientOf(p.gradient)[0] : "var(--line-strong)"}` }}>
                  <div className="row"><span style={{ fontWeight: 650 }}>{d.decision}</span><span className="spacer" /><span className="faint mono" style={{ fontSize: 11 }}>{formatDay(d.decided_on)}</span></div>
                  {d.reason && <div className="muted" style={{ fontSize: 13 }}>{d.reason}</div>}
                  {p && <span className="chip" style={{ marginTop: 6 }}>{p.name}</span>}
                </div>
              );
            })}
            {decisions.length === 0 && <div className="empty">Aucune décision consignée.</div>}
          </div>
        </section>
        <section className="tile span-5">
          <h2 className="tile-title"><Briefcase /> Prestations et clients</h2>
          <div className="big-number" style={{ fontSize: 36 }}>{pipeline.toLocaleString("fr-FR")} €</div>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 14 }}>dans le pipeline</div>
          {clients.length ? clients.map((c) => (
            <div key={c.id} className="journal-item" style={{ gridTemplateColumns: "1fr auto" }}>
              <div><div style={{ fontWeight: 650 }}>{c.name}</div><div className="muted" style={{ fontSize: 12.5 }}>{c.mission}</div></div>
              <span className="chip">{c.status}</span>
            </div>
          )) : <div className="empty">Pas encore de clients. Shadow peut en ajouter quand une prestation se présente.</div>}
        </section>
      </div>
    </div>
  );
}

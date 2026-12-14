import Link from "next/link";
import type { Metadata } from "next";
import { listProjects, projectStats } from "@/lib/data";
import { gradientCss } from "@/lib/gradients";
import { HEALTH, KINDS, STATUS } from "@/lib/ui";
import { timeAgo } from "@/lib/views";

export const metadata: Metadata = { title: "Projets" };

export default function ProjectsPage() {
  const projects = listProjects();
  const stats = new Map(projectStats().map((s) => [s.id, s]));
  const groups = [
    { title: "Actifs", items: projects.filter((p) => p.status === "active") },
    { title: "Idées et pauses", items: projects.filter((p) => p.status === "idea" || p.status === "paused") },
    { title: "Terminés", items: projects.filter((p) => p.status === "done") },
  ].filter((g) => g.items.length);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Espaces</div>
          <h1 className="title">Tout <span className="serif">kayaXstudio</span>, projet par projet</h1>
          <p className="subtitle">Chaque projet est un espace coloré : sa fiche, ses tâches, ses notes, ses décisions. Shadow les connaît tous.</p>
        </div>
      </header>
      {groups.map((g) => (
        <section key={g.title} className="section">
          <div className="section-head"><h2 className="section-title">{g.title}</h2><span className="muted mono">{g.items.length}</span></div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
            {g.items.map((p) => {
              const s = stats.get(p.id);
              const total = (s?.open ?? 0) + (s?.done ?? 0);
              const pct = total ? Math.round(((s?.done ?? 0) / total) * 100) : 0;
              return (
                <Link key={p.id} href={`/projets/${p.slug}`} className="tile hoverable space-card">
                  <div className="space-band" style={{ background: gradientCss(p.gradient) }} />
                  <div className="space-body">
                    <div className="row" style={{ marginBottom: 6 }}>
                      <h3>{p.name}</h3>
                      <span className="spacer" />
                      <span className="chip" style={{ color: HEALTH[p.health]?.tone }}><span className="dot" style={{ background: HEALTH[p.health]?.tone }} />{HEALTH[p.health]?.label}</span>
                    </div>
                    <p className="muted" style={{ margin: "0 0 12px", fontSize: 13, minHeight: 40, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.summary}</p>
                    <div className="progress" style={{ height: 6, marginBottom: 10 }}><i style={{ width: `${pct}%` }} /></div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <span className="chip">{KINDS[p.kind] ?? p.kind}</span>
                      <span className="chip">{STATUS[p.status] ?? p.status}</span>
                      <span className="chip">{s?.open ?? 0} ouvertes</span>
                      {s?.overdue ? <span className="chip chip-late">{s.overdue} en retard</span> : null}
                      <span className="spacer" />
                      <span className="faint" style={{ fontSize: 11.5 }}>{s?.last_activity ? timeAgo(s.last_activity) : "—"}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

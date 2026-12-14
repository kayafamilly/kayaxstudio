import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, FileText, Scale, Target } from "lucide-react";
import { Bars } from "@/components/Charts";
import { NewNoteButton } from "@/components/NewNoteButton";
import { ProjectEditor } from "@/components/ProjectEditor";
import { QuickAddTask } from "@/components/QuickAddTask";
import { TaskList } from "@/components/TaskList";
import { listContent, listDecisions, listGoals, listNotes, listProjects, listTasks, projectBySlug } from "@/lib/data";
import { formatDay, relativeDue } from "@/lib/dates";
import { gradientCss, gradientOf } from "@/lib/gradients";
import { HEALTH, KINDS, NETWORKS, NOTE_KINDS, STAGES, STATUS } from "@/lib/ui";
import { taskViews, timeAgo } from "@/lib/views";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: projectBySlug(slug)?.name ?? "Projet" };
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project) notFound();
  const projects = listProjects();
  const open = listTasks({ projectId: project.id });
  const done = listTasks({ projectId: project.id, status: "done", limit: 8 });
  const notes = listNotes(project.id);
  const decisions = listDecisions(project.id).slice(0, 6);
  const goals = listGoals().filter((g) => g.project_id === project.id);
  const content = listContent().filter((c) => c.project_id === project.id);
  const milestone = relativeDue(project.milestone_date);
  const stack = project.stack.split(",").map((s) => s.trim()).filter(Boolean);

  return (
    <div className="page">
      <div className="space-hero" style={{ ["--hero-gradient" as string]: gradientCss(project.gradient, 120) }}>
        <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>
          <span className="chip" style={{ background: "rgba(255,255,255,.18)", color: "#fff" }}>{KINDS[project.kind] ?? project.kind}</span>
          <span className="chip" style={{ background: "rgba(255,255,255,.18)", color: "#fff" }}>{STATUS[project.status] ?? project.status}</span>
          <span className="chip" style={{ background: "rgba(255,255,255,.18)", color: "#fff" }}>{HEALTH[project.health]?.label}</span>
        </div>
        <h1 className="title" style={{ fontSize: "clamp(38px, 4.6vw, 60px)" }}>{project.name}</h1>
        <p className="subtitle" style={{ color: "var(--text)", opacity: 0.85 }}>{project.summary}</p>
        <div className="row wrap" style={{ marginTop: 16 }}>
          {project.url && <a className="btn btn-sm" href={project.url} target="_blank" rel="noreferrer">Ouvrir le site <ArrowUpRight /></a>}
          <ProjectEditor project={project} />
        </div>
      </div>

      <div className="grid grid-12">
        <section className="tile span-8">
          <h2 className="tile-title"><Target /> Tâches ouvertes · {open.length}</h2>
          <TaskList tasks={taskViews(open, projects)} empty="Aucune tâche ouverte dans cet espace." />
          <div style={{ marginTop: 10 }}><QuickAddTask project={project.slug} /></div>
          {done.length > 0 && (
            <details style={{ marginTop: 14 }}>
              <summary className="muted" style={{ cursor: "pointer", fontSize: 13 }}>Terminées récemment ({done.length})</summary>
              <TaskList tasks={taskViews(done, projects)} />
            </details>
          )}
        </section>

        <section className="tile span-4">
          <h2 className="tile-title">Fiche</h2>
          <dl className="kv">
            <dt>Objectif</dt><dd>{project.objective || "—"}</dd>
            <dt>Prochain jalon</dt><dd>{project.next_milestone || "—"} {milestone && <span className={`chip chip-${milestone.tone}`}>{milestone.label}</span>}</dd>
            {project.folder && <><dt>Dossier</dt><dd className="mono" style={{ fontSize: 12 }}>{project.folder}</dd></>}
            {project.repo && <><dt>Dépôt</dt><dd className="mono" style={{ fontSize: 12 }}>{project.repo}</dd></>}
            <dt>Mis à jour</dt><dd>{timeAgo(project.updated_at)}</dd>
          </dl>
          {stack.length > 0 && <div className="row wrap" style={{ gap: 6, marginTop: 14 }}>{stack.map((s) => <span key={s} className="chip">{s}</span>)}</div>}
          {goals.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <Bars items={goals.map((g) => ({ label: g.title, value: g.progress, colors: gradientOf(project.gradient), hint: `${g.progress}%` }))} />
            </div>
          )}
        </section>

        <section className="tile span-6">
          <div className="section-head">
            <h2 className="tile-title" style={{ margin: 0 }}><FileText /> Notes</h2>
            <NewNoteButton project={project.slug} />
          </div>
          {notes.length ? (
            <div className="stack" style={{ gap: 4 }}>
              {notes.slice(0, 8).map((n) => (
                <Link key={n.id} href={`/notebook/${n.id}`} className="note-item">
                  <div style={{ fontWeight: 650 }}>{n.title}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{NOTE_KINDS[n.kind] ?? n.kind} · {timeAgo(n.updated_at)}</div>
                </Link>
              ))}
            </div>
          ) : <div className="empty">Pas encore de notes.</div>}
        </section>

        <section className="tile span-6">
          <h2 className="tile-title"><Scale /> Décisions</h2>
          {decisions.length ? (
            <div className="stack" style={{ gap: 12 }}>
              {decisions.map((d) => (
                <div key={d.id}>
                  <div className="row"><span style={{ fontWeight: 650 }}>{d.decision}</span><span className="spacer" /><span className="faint mono" style={{ fontSize: 11 }}>{formatDay(d.decided_on)}</span></div>
                  {d.reason && <div className="muted" style={{ fontSize: 13 }}>{d.reason}</div>}
                </div>
              ))}
            </div>
          ) : <div className="empty">Aucune décision consignée.</div>}
        </section>

        {content.length > 0 && (
          <section className="tile span-12">
            <h2 className="tile-title">Contenus</h2>
            <div className="row wrap">
              {content.map((c) => (
                <span key={c.id} className="chip" style={{ height: 28 }}>
                  <span className="dot" style={{ background: NETWORKS[c.network]?.color }} />{c.title} · {STAGES.find((s) => s.id === c.stage)?.label}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

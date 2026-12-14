import Link from "next/link";
import type { Metadata } from "next";
import { QuickAddTask } from "@/components/QuickAddTask";
import { TaskList } from "@/components/TaskList";
import { listProjects, listTasks, type Task } from "@/lib/data";
import { addDaysIso, todayIso } from "@/lib/dates";
import { taskViews } from "@/lib/views";

export const metadata: Metadata = { title: "Tâches" };

const VIEWS = [
  { id: "focus", label: "Focus" },
  { id: "semaine", label: "Cette semaine" },
  { id: "tout", label: "Tout" },
  { id: "terminees", label: "Terminées" },
] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ vue?: string; projet?: string }> }) {
  const { vue = "focus", projet } = await searchParams;
  const today = todayIso();
  const projects = listProjects();
  const projectId = projet ? projects.find((p) => p.slug === projet)?.id : undefined;
  const all = listTasks({ projectId, status: vue === "terminees" ? "done" : "open", limit: 500 });

  const groups: Array<{ title: string; tasks: Task[] }> =
    vue === "focus" ? [
      { title: "En retard", tasks: all.filter((t) => t.due && t.due < today) },
      { title: "Aujourd'hui", tasks: all.filter((t) => t.due === today) },
      { title: "Priorité haute", tasks: all.filter((t) => t.priority === 1 && (!t.due || t.due > today)) },
      { title: "Boîte de réception (sans projet)", tasks: all.filter((t) => !t.project_id && t.priority !== 1 && (!t.due || t.due > today)) },
    ] : vue === "semaine" ? Array.from({ length: 7 }, (_, i) => addDaysIso(today, i)).map((day, i) => ({
      title: i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)),
      tasks: all.filter((t) => (i === 0 ? t.due !== null && t.due <= day : t.due === day)),
    })) : [{ title: vue === "terminees" ? "Terminées" : "Toutes les tâches ouvertes", tasks: all }];

  const query = (v: string, p = projet) => `/taches?vue=${v}${p ? `&projet=${p}` : ""}`;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Tâches</div>
          <h1 className="title">Ce qui fait <span className="serif">avancer</span> le studio</h1>
          <p className="subtitle">{all.length} tâche{all.length > 1 ? "s" : ""} {vue === "terminees" ? "terminées" : "ouvertes"}{projet ? ` dans ${projects.find((p) => p.slug === projet)?.name}` : ""}. Demande à Shadow de les trier, les replanifier ou les découper.</p>
        </div>
      </header>
      <div className="row wrap" style={{ marginBottom: 18, gap: 8 }}>
        <div className="segmented">
          {VIEWS.map((v) => <Link key={v.id} href={query(v.id)} aria-pressed={vue === v.id} className="seg-link" data-active={vue === v.id}>{v.label}</Link>)}
        </div>
        <span className="spacer" />
        <div className="row wrap" style={{ gap: 6 }}>
          <Link href={query(vue, "")} className={`chip${!projet ? " chip-today" : ""}`}>Tous</Link>
          {projects.filter((p) => p.status !== "done").map((p) => (
            <Link key={p.slug} href={query(vue, p.slug)} className={`chip${projet === p.slug ? " chip-today" : ""}`}>{p.name}</Link>
          ))}
        </div>
      </div>
      <QuickAddTask projects={projects.map((p) => ({ slug: p.slug, name: p.name }))} project={projet} />
      {groups.map((g) => (vue === "semaine" || g.tasks.length > 0 || groups.length === 1) && (
        <section key={g.title} className="section" style={{ marginTop: 24 }}>
          <div className="section-head"><h2 className="section-title" style={{ textTransform: "capitalize" }}>{g.title}</h2><span className="muted mono">{g.tasks.length}</span></div>
          <TaskList tasks={taskViews(g.tasks, projects)} empty={vue === "semaine" ? "Journée libre." : "Rien ici."} />
        </section>
      ))}
    </div>
  );
}

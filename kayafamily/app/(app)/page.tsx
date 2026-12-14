import Link from "next/link";
import { Activity, ArrowUpRight, CalendarDays, Flame, Gauge, Sparkles, Target, TrendingUp } from "lucide-react";
import { AreaChart, Bars, Heatmap, Rings } from "@/components/Charts";
import { BriefButton } from "@/components/BriefButton";
import { Journal } from "@/components/Journal";
import { Markdown } from "@/components/Markdown";
import { QuickAddTask } from "@/components/QuickAddTask";
import { TaskList } from "@/components/TaskList";
import { completionsByDay, listEvents, listGoals, listProjects, listTasks, projectStats } from "@/lib/data";
import { addDaysIso, currentQuarter, formatDay, greeting, startOfWeekIso, todayIso } from "@/lib/dates";
import { gradientOf } from "@/lib/gradients";
import { journal } from "@/lib/journal";
import { analyticsAvailable, audienceSeries } from "@/lib/metrics";
import { availableProviders } from "@/lib/shadow/brains";
import { storedBrief } from "@/lib/shadow/core";
import { HEALTH } from "@/lib/ui";
import { daysSince, taskViews } from "@/lib/views";

export default function TodayPage() {
  const today = todayIso();
  const projects = listProjects();
  const open = listTasks({});
  const focus = open.filter((t) => (t.due && t.due <= today) || t.priority === 1).slice(0, 8);
  const doneMap = completionsByDay(182);
  const doneToday = doneMap.get(today) ?? 0;
  const overdue = open.filter((t) => t.due && t.due < today).length;
  const brief = storedBrief(today);
  const goals = listGoals(currentQuarter());
  const stats = new Map(projectStats().map((s) => [s.id, s]));
  const events = listEvents(`${today}T00:00`, `${addDaysIso(today, 7)}T00:00`).slice(0, 5);

  // 26 weeks of completions, starting on a Monday so the heatmap rows are weekdays.
  const start = startOfWeekIso(addDaysIso(today, -7 * 25));
  const heat = Array.from({ length: 26 * 7 }, (_, i) => addDaysIso(start, i)).filter((d) => d <= today).map((day) => ({ day, value: doneMap.get(day) ?? 0 }));
  const streak = (() => { let n = 0; for (let d = today; (doneMap.get(d) ?? 0) > 0; d = addDaysIso(d, -1)) n++; return n; })();

  const audience = analyticsAvailable() ? audienceSeries(60) : [];
  const last30 = Array.from({ length: 30 }, (_, i) => addDaysIso(today, i - 29)).map((d) => ({ label: formatDay(d), value: doneMap.get(d) ?? 0 }));

  const attention = projects
    .filter((p) => p.status === "active")
    .map((p) => {
      const s = stats.get(p.id);
      const idle = s?.last_activity ? daysSince(s.last_activity) : null;
      const reasons = [
        p.health !== "good" ? HEALTH[p.health]?.label : null,
        s?.overdue ? `${s.overdue} en retard` : null,
        idle !== null && idle > 14 ? `rien depuis ${idle} j` : null,
      ].filter(Boolean) as string[];
      return { p, reasons };
    })
    .filter((x) => x.reasons.length)
    .slice(0, 4);

  const load = projects
    .map((p) => ({ label: p.name, value: stats.get(p.id)?.open ?? 0, colors: gradientOf(p.gradient), hint: `${stats.get(p.id)?.open ?? 0} ouvertes` }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{formatDay(today, true)}</div>
          <h1 className="title">{greeting()}, <span className="serif">Chris-Loïc</span></h1>
          <p className="subtitle">
            {focus.length ? `${focus.length} chose${focus.length > 1 ? "s" : ""} demandent ton attention aujourd'hui` : "Rien d'urgent : c'est le moment d'avancer sur le fond"}
            {overdue ? `, dont ${overdue} en retard.` : "."}
          </p>
        </div>
      </header>

      <div className="grid grid-12">
        <section className="tile glow-tile span-7" style={{ minHeight: 230 }}>
          <h2 className="tile-title"><Sparkles /> Le brief de Shadow</h2>
          {brief ? (
            <>
              <Markdown>{brief.body}</Markdown>
              <div className="row" style={{ marginTop: 10 }}>
                <span className="faint mono" style={{ fontSize: 11 }}>{brief.provider === "openai" ? "Codex" : "Claude"} · {new Date(brief.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}</span>
                <span className="spacer" />
                <BriefButton hasBrief />
              </div>
            </>
          ) : (
            <div className="stack" style={{ alignItems: "flex-start" }}>
              <p className="serif" style={{ fontSize: 24, lineHeight: 1.2, margin: "4px 0 6px" }}>Shadow lit tout ton studio et te dit par où commencer.</p>
              <BriefButton hasBrief={false} disabled={availableProviders().length === 0} />
              {availableProviders().length === 0 && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Connecte Claude Code ou Codex, ou ajoute une clé API, pour activer Shadow (voir Réglages).</p>}
            </div>
          )}
        </section>

        <section className="tile span-5">
          <h2 className="tile-title"><Gauge /> Le pouls du jour</h2>
          <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            <Stat value={focus.length} label="à traiter" />
            <Stat value={doneToday} label="terminées" />
            <Stat value={streak} label={`jour${streak > 1 ? "s" : ""} de série`} icon={<Flame size={14} style={{ color: "var(--watch)" }} />} />
          </div>
          <div style={{ marginTop: 18 }}>
            <Heatmap days={heat} />
          </div>
        </section>

        <section className="tile span-7">
          <div className="section-head">
            <h2 className="tile-title" style={{ margin: 0 }}><Target /> Focus</h2>
            <Link href="/taches" className="btn btn-ghost btn-sm">Toutes les tâches <ArrowUpRight /></Link>
          </div>
          <TaskList tasks={taskViews(focus, projects)} empty="Aucune tâche urgente. Ajoute la prochaine action ci-dessous." />
          <div style={{ marginTop: 10 }}>
            <QuickAddTask projects={projects.map((p) => ({ slug: p.slug, name: p.name }))} defaultDue={today} />
          </div>
        </section>

        <section className="tile span-5">
          <h2 className="tile-title"><TrendingUp /> Objectifs {currentQuarter().replace("-", " ")}</h2>
          {goals.length ? (
            <Rings rings={goals.slice(0, 3).map((g, i) => ({ label: g.title, value: g.progress, colors: gradientOf(["aurora", "coral", "lime"][i]) }))} />
          ) : (
            <div className="empty">Pas encore d&apos;objectifs ce trimestre. <Link href="/strategie" style={{ color: "var(--accent)" }}>Les définir</Link></div>
          )}
        </section>

        <section className="tile span-7">
          <h2 className="tile-title"><Activity /> {audience.length ? "Audience kayaxstudio.com (visiteurs/jour)" : "Tâches terminées sur 30 jours"}</h2>
          <AreaChart points={audience.length ? audience.map((a) => ({ label: formatDay(a.day), value: a.visitors })) : last30} />
        </section>

        <section className="tile span-5">
          <h2 className="tile-title"><CalendarDays /> Cette semaine</h2>
          {events.length ? (
            <div className="stack" style={{ gap: 8 }}>
              {events.map((e) => (
                <div key={e.id} className="row" style={{ gap: 12 }}>
                  <div className="mono" style={{ width: 92, fontSize: 12, color: "var(--muted)" }}>{formatDay(e.starts_at.slice(0, 10))} {e.starts_at.slice(11, 16)}</div>
                  <div style={{ fontWeight: 600 }}>{e.title}</div>
                </div>
              ))}
            </div>
          ) : <div className="empty">Agenda libre cette semaine.</div>}
        </section>

        <section className="tile span-6">
          <h2 className="tile-title"><Flame /> Espaces à surveiller</h2>
          {attention.length ? (
            <div className="stack" style={{ gap: 8 }}>
              {attention.map(({ p, reasons }) => {
                const [a, b] = gradientOf(p.gradient);
                return (
                  <Link key={p.id} href={`/projets/${p.slug}`} className="row" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--elev)" }}>
                    <span className="space-dot" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} />
                    <span style={{ fontWeight: 650 }}>{p.name}</span>
                    <span className="spacer" />
                    {reasons.map((r) => <span key={r} className="chip chip-soon">{r}</span>)}
                  </Link>
                );
              })}
            </div>
          ) : <div className="empty">Tous les espaces sont en forme.</div>}
          {load.length > 0 && <div style={{ marginTop: 18 }}><Bars items={load} /></div>}
        </section>

        <section className="tile span-6">
          <h2 className="tile-title"><Sparkles /> Journal d&apos;actions</h2>
          <Journal entries={journal(8)} />
        </section>
      </div>
    </div>
  );
}

function Stat({ value, label, icon }: { value: number; label: string; icon?: React.ReactNode }) {
  return (
    <div style={{ padding: "12px 12px 10px", borderRadius: 14, background: "var(--elev)", border: "1px solid var(--line)" }}>
      <div className="row" style={{ gap: 6 }}><span className="big-number" style={{ fontSize: 34 }}>{value}</span>{icon}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}

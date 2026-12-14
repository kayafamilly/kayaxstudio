import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AddEventForm, EventBlock, NowLine } from "@/components/AgendaParts";
import { listEvents, listProjects, listTasks } from "@/lib/data";
import { addDaysIso, formatDay, startOfWeekIso, todayIso } from "@/lib/dates";
import { gradientCss } from "@/lib/gradients";

export const metadata: Metadata = { title: "Agenda" };

const FIRST_HOUR = 7;
const LAST_HOUR = 23;
const ROW = 44;

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const { semaine } = await searchParams;
  const today = todayIso();
  const start = startOfWeekIso(semaine && /^\d{4}-\d{2}-\d{2}$/.test(semaine) ? semaine : today);
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
  const end = addDaysIso(start, 7);
  const projects = new Map(listProjects().map((p) => [p.id, p]));
  const events = listEvents(`${start}T00:00`, `${end}T00:00`);
  const due = listTasks({ dueBefore: addDaysIso(end, -1) }).filter((t) => t.due && t.due >= start);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i);
  const minutes = (time: string) => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));
  const weekLabel = `${formatDay(start)} – ${formatDay(addDaysIso(start, 6))}`;

  return (
    <div className="page" style={{ maxWidth: 1320 }}>
      <header className="page-head">
        <div>
          <div className="eyebrow">Agenda</div>
          <h1 className="title">La semaine du <span className="serif">{weekLabel}</span></h1>
          <p className="subtitle">Demande à Shadow de bloquer du temps : « réserve 2 h jeudi matin pour le montage YouTube ».</p>
        </div>
        <div className="row">
          <Link className="icon-btn" href={`/agenda?semaine=${addDaysIso(start, -7)}`} aria-label="Semaine précédente" style={{ color: "var(--text)" }}><ChevronLeft /></Link>
          <Link className="btn btn-sm" href="/agenda">Aujourd&apos;hui</Link>
          <Link className="icon-btn" href={`/agenda?semaine=${addDaysIso(start, 7)}`} aria-label="Semaine suivante" style={{ color: "var(--text)" }}><ChevronRight /></Link>
        </div>
      </header>

      <AddEventForm days={days} today={today} projects={[...projects.values()].map((p) => ({ slug: p.slug, name: p.name }))} />

      <div className="week" style={{ marginTop: 16 }}>
        <div className="week-head" />
        {days.map((d) => (
          <div key={d} className={`week-head${d === today ? " today" : ""}`} style={{ textTransform: "capitalize" }}>
            {formatDay(d)}
            <div className="stack" style={{ gap: 3, marginTop: 6, alignItems: "stretch" }}>
              {due.filter((t) => t.due === d).slice(0, 3).map((t) => (
                <span key={t.id} className="chip" title={t.title} style={{ justifyContent: "flex-start", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>☐ {t.title}</span>
              ))}
            </div>
          </div>
        ))}
        <div>{hours.map((h) => <div key={h} className="hour-line">{String(h).padStart(2, "0")}:00</div>)}</div>
        {days.map((d) => (
          <div key={d} className="week-col">
            {hours.map((h) => <div key={h} className="hour-line" />)}
            {d === today && <NowLine firstHour={FIRST_HOUR} row={ROW} />}
            {events.filter((e) => e.starts_at.slice(0, 10) === d).map((e) => {
              const top = Math.max(0, ((minutes(e.starts_at) - FIRST_HOUR * 60) / 60) * ROW);
              const height = Math.max(22, ((minutes(e.ends_at) - minutes(e.starts_at)) / 60) * ROW - 3);
              const p = e.project_id ? projects.get(e.project_id) : undefined;
              return (
                <EventBlock key={e.id} id={e.id} title={e.title} time={`${e.starts_at.slice(11, 16)}–${e.ends_at.slice(11, 16)}`}
                  style={{ top, height, background: gradientCss(p?.gradient ?? "indigo", 160) }} />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

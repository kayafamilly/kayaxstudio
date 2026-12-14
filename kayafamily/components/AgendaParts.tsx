"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { motion } from "motion/react";
import { Plus, X } from "lucide-react";
import { createEventAction, deleteEventAction } from "@/app/actions";

export function NowLine({ firstHour, row }: { firstHour: number; row: number }) {
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const update = () => {
      const parts = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
      const h = Number(parts.find((p) => p.type === "hour")?.value);
      const m = Number(parts.find((p) => p.type === "minute")?.value);
      setTop(((h * 60 + m - firstHour * 60) / 60) * row);
    };
    update();
    const id = setInterval(update, 60000);
    return () => clearInterval(id);
  }, [firstHour, row]);
  if (top === null || top < 0) return null;
  return <div className="now-line" style={{ top }} />;
}

export function EventBlock({ id, title, time, style }: { id: string; title: string; time: string; style: React.CSSProperties }) {
  const [pending, startTransition] = useTransition();
  return (
    <motion.div className="event" style={style} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: pending ? 0.4 : 1, scale: 1 }} transition={{ duration: 0.3 }}>
      <div style={{ display: "flex", gap: 4 }}>
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
        <button onClick={() => startTransition(() => deleteEventAction(id))} aria-label={`Supprimer ${title}`} title="Supprimer"
          style={{ border: 0, background: "transparent", color: "#fff", opacity: 0.7, cursor: "pointer", padding: 0, height: 14 }}><X size={12} /></button>
      </div>
      <div style={{ opacity: 0.8, fontWeight: 500 }} className="mono">{time}</div>
    </motion.div>
  );
}

export function AddEventForm({ days, today, projects }: { days: string[]; today: string; projects: Array<{ slug: string; name: string }> }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className="quick-add" action={async (form) => { await createEventAction(form); ref.current?.reset(); }}>
      <input name="title" className="input" placeholder="Nouvel événement…" required aria-label="Titre de l'événement" />
      <input name="day" type="date" className="input" defaultValue={days.includes(today) ? today : days[0]} style={{ width: 150 }} aria-label="Jour" />
      <input name="start" type="time" className="input" defaultValue="09:00" style={{ width: 110 }} aria-label="Début" />
      <input name="end" type="time" className="input" defaultValue="10:00" style={{ width: 110 }} aria-label="Fin" />
      <select name="project" className="select" defaultValue="" style={{ width: 170 }} aria-label="Projet">
        <option value="">Sans projet</option>
        {projects.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
      </select>
      <button className="btn btn-primary" aria-label="Ajouter"><Plus /></button>
    </form>
  );
}

import "server-only";
import type { Project, Task } from "./data";
import { relativeDue, todayIso } from "./dates";
import { gradientOf } from "./gradients";
import type { TaskView } from "@/components/TaskList";

export function taskViews(tasks: Task[], projects: Project[]): TaskView[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const today = todayIso();
  return tasks.map((t) => {
    const p = t.project_id ? byId.get(t.project_id) : undefined;
    return {
      id: t.id, title: t.title, done: t.status === "done", priority: t.priority, recurrence: t.recurrence, createdBy: t.created_by,
      due: t.status === "done" ? null : relativeDue(t.due, today),
      project: p ? { name: p.name, colors: gradientOf(p.gradient) } : null,
    };
  });
}

export function timeAgo(ms: number) {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} j`;
}

export function daysSince(ms: number) {
  return Math.floor((Date.now() - ms) / 86400000);
}

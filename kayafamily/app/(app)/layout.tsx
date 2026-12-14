import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { isAuthenticated } from "@/lib/auth";
import { listProjects, listTasks, projectStats } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { modelFor, modelLabel, providerInfo, providerOrder } from "@/lib/shadow/brains";
import { defaultProvider } from "@/lib/shadow/core";
import type { BrainInfo } from "@/lib/ui";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAuthenticated())) redirect("/login");

  const stats = new Map(projectStats().map((s) => [s.id, s]));
  const spaces = listProjects()
    .filter((p) => p.status !== "done")
    .map((p) => ({ id: p.id, slug: p.slug, name: p.name, gradient: p.gradient, open: stats.get(p.id)?.open ?? 0 }));
  const today = todayIso();
  const open = listTasks({});
  const counts = { today: open.filter((t) => t.due && t.due <= today).length, inbox: open.filter((t) => !t.project_id).length };
  const brains: BrainInfo[] = providerOrder().map((id) => ({ ...providerInfo(id), model: modelLabel(modelFor(id, "standard")) }));

  return (
    <Shell spaces={spaces} counts={counts} brains={brains} defaultBrain={defaultProvider()}>
      {children}
    </Shell>
  );
}

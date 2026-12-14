import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { isAuthenticated } from "@/lib/auth";
import { listProjects, listTasks, projectStats } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { availableProviders, modelFor, modelLabel } from "@/lib/shadow/brains";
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
  const available = availableProviders();
  const brains: BrainInfo[] = [
    { id: "claude", label: "Claude", model: modelLabel(modelFor("claude", "standard")), available: available.includes("claude") },
    { id: "openai", label: "Codex", model: modelLabel(modelFor("openai", "standard")), available: available.includes("openai") },
  ];

  return (
    <Shell spaces={spaces} counts={counts} brains={brains} defaultBrain={defaultProvider() ?? "claude"}>
      {children}
    </Shell>
  );
}

import { CalendarDays, Clapperboard, FolderKanban, NotebookPen, Settings, Sparkles, SquareCheckBig, Sun, Target } from "lucide-react";
import type { ModuleIcon } from "@/lib/ui";

const ICONS = {
  sun: Sun, projects: FolderKanban, tasks: SquareCheckBig, notebook: NotebookPen, agenda: CalendarDays,
  content: Clapperboard, strategy: Target, shadow: Sparkles, settings: Settings,
} as const;

export function ModuleGlyph({ name, ...props }: { name: ModuleIcon } & React.ComponentProps<typeof Sun>) {
  const Glyph = ICONS[name];
  return <Glyph {...props} />;
}

/** Labels and colours shared by server pages and client components (no server imports here). */
import { GRADIENTS, type GradientName } from "./gradients";

export const MODULES = [
  { href: "/", label: "Aujourd'hui", icon: "sun", tint: "aurora" },
  { href: "/projets", label: "Projets", icon: "projects", tint: "cobalt" },
  { href: "/taches", label: "Tâches", icon: "tasks", tint: "indigo" },
  { href: "/notebook", label: "Notebook", icon: "notebook", tint: "sand" },
  { href: "/agenda", label: "Agenda", icon: "agenda", tint: "turquoise" },
  { href: "/contenus", label: "Contenus", icon: "content", tint: "coral" },
  { href: "/strategie", label: "Stratégie", icon: "strategy", tint: "lime" },
  { href: "/shadow", label: "Shadow", icon: "shadow", tint: "rose" },
] as const;

export type ModuleIcon = (typeof MODULES)[number]["icon"] | "settings";

export function moduleFor(pathname: string) {
  if (pathname === "/") return MODULES[0];
  return MODULES.find((m) => m.href !== "/" && pathname.startsWith(m.href));
}

export function tintColors(name: string): readonly [string, string] {
  return GRADIENTS[name as GradientName] ?? GRADIENTS.aurora;
}

export const NETWORKS: Record<string, { label: string; color: string }> = {
  youtube: { label: "YouTube", color: "#ff3d3d" },
  instagram: { label: "Instagram", color: "#e1306c" },
  reddit: { label: "Reddit", color: "#ff5700" },
  x: { label: "X", color: "#9aa0a6" },
  linkedin: { label: "LinkedIn", color: "#2d8cff" },
  blog: { label: "Blog", color: "#7c5cff" },
};

export const STAGES = [
  { id: "idea", label: "Idées" },
  { id: "script", label: "Script" },
  { id: "shooting", label: "Tournage" },
  { id: "editing", label: "Montage" },
  { id: "scheduled", label: "Programmé" },
  { id: "published", label: "Publié" },
] as const;

export const HEALTH: Record<string, { label: string; tone: string }> = {
  good: { label: "En forme", tone: "var(--good)" },
  watch: { label: "À surveiller", tone: "var(--watch)" },
  risk: { label: "En risque", tone: "var(--risk)" },
};

export const STATUS: Record<string, string> = { active: "Actif", paused: "En pause", done: "Terminé", idea: "Idée" };
export const KINDS: Record<string, string> = { saas: "SaaS", app: "App", content: "Contenu", client: "Client", internal: "Interne" };
export const NOTE_KINDS: Record<string, string> = { note: "Note", spec: "Spec", meeting: "Réunion", journal: "Journal", idea: "Idée" };

export type BrainId = "claude-code" | "codex" | "claude" | "openai" | "gemini" | "openrouter" | "custom";
export type BrainInfo = { id: BrainId; label: string; model: string; kind: "subscription" | "api"; available: boolean };

/** Warm orb for Claude, cool for OpenAI, green for Gemini, violet for the rest. */
export function brainFamily(id: BrainId | null | undefined) {
  if (id === "claude-code" || id === "claude") return "claude";
  if (id === "codex" || id === "openai") return "openai";
  if (id === "gemini") return "gemini";
  return id ? "other" : "none";
}

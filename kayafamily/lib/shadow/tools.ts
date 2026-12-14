import { z } from "zod";
import {
  deleteRow, getMeta, getRow, insertRow, listContent, listDecisions, listEvents, listGoals, listMemory,
  listNotes, listProjects, listTasks, projectByRef, projectStats, search, updateRow,
  type Actor, type CalendarEvent, type ContentItem, type Goal, type Note, type Project, type Task,
} from "../data";
import { audienceSeries, labsActivity } from "../metrics";
import { currentQuarter, todayIso, addDaysIso } from "../dates";

export type ToolContext = { actor: Actor; conversationId?: string | null };

type ToolDef<S extends z.ZodObject> = {
  name: string;
  description: string;
  schema: S;
  /** Short French label shown in the action feed. */
  label: (input: z.infer<S>) => string;
  run: (input: z.infer<S>, ctx: ToolContext) => unknown;
};

function tool<S extends z.ZodObject>(def: ToolDef<S>) {
  return def;
}

const projectRef = z.string().describe("Slug, nom ou id du projet (ex. « vocalia », « NomadRent »)");
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date au format AAAA-MM-JJ");
const isoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/).describe("Date et heure locales (Europe/Paris), format AAAA-MM-JJTHH:MM");
const gradient = z.enum(["aurora", "cobalt", "coral", "indigo", "lime", "amber", "rose", "graphite", "turquoise", "sand"]);
const network = z.enum(["youtube", "instagram", "reddit", "x", "linkedin", "blog"]);
const stage = z.enum(["idea", "script", "shooting", "editing", "scheduled", "published"]);

function resolveProject(ref: string | undefined | null): Project | undefined {
  if (!ref) return undefined;
  const project = projectByRef(ref);
  if (!project) throw new Error(`Projet introuvable : ${ref}. Utilise list_projects.`);
  return project;
}

function meta(ctx: ToolContext, tool: string, summary: string) {
  return { actor: ctx.actor, tool, summary, conversationId: ctx.conversationId };
}

function compactTask(t: Task, projects: Map<string, Project>) {
  return {
    id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.due,
    project: t.project_id ? projects.get(t.project_id)?.slug : null,
    ...(t.notes ? { notes: t.notes.slice(0, 400) } : {}),
  };
}

function projectMap() {
  return new Map(listProjects().map((p) => [p.id, p]));
}

export const TOOLS = [
  tool({
    name: "get_overview",
    description: "Vue d'ensemble du jour : tâches en retard et du jour, agenda des 7 prochains jours, santé des projets, objectifs du trimestre. À appeler pour un brief ou une question générale.",
    schema: z.object({}),
    label: () => "Lecture de la vue d'ensemble",
    run: () => {
      const projects = projectMap();
      const today = todayIso();
      const stats = new Map(projectStats().map((s) => [s.id, s]));
      return {
        today,
        overdue_and_today: listTasks({ dueBefore: today }).map((t) => compactTask(t, projects)),
        open_tasks_without_date: listTasks({}).filter((t) => !t.due).slice(0, 25).map((t) => compactTask(t, projects)),
        agenda_next_7_days: listEvents(`${today}T00:00`, `${addDaysIso(today, 8)}T00:00`).map((e) => ({ id: e.id, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at })),
        projects: [...projects.values()].map((p) => ({
          slug: p.slug, name: p.name, status: p.status, health: p.health, next_milestone: p.next_milestone,
          open_tasks: stats.get(p.id)?.open ?? 0, overdue: stats.get(p.id)?.overdue ?? 0,
          last_activity: stats.get(p.id)?.last_activity ? new Date(stats.get(p.id)!.last_activity!).toISOString().slice(0, 10) : null,
        })),
        goals: listGoals(currentQuarter()).map((g) => ({ id: g.id, title: g.title, progress: g.progress })),
        content_next: listContent().filter((c) => c.stage !== "published").slice(0, 10).map((c) => ({ id: c.id, network: c.network, title: c.title, stage: c.stage, planned_for: c.planned_for })),
      };
    },
  }),
  tool({
    name: "search_workspace",
    description: "Recherche plein texte dans projets, tâches, notes, contenus, objectifs, décisions, agenda, clients et mémoire.",
    schema: z.object({ query: z.string().min(1) }),
    label: (i) => `Recherche « ${i.query} »`,
    run: (i) => search(i.query, 15),
  }),
  tool({
    name: "list_projects",
    description: "Liste tous les projets (espaces) avec leur statut et leur santé.",
    schema: z.object({}),
    label: () => "Lecture des projets",
    run: () => listProjects().map((p) => ({ id: p.id, slug: p.slug, name: p.name, kind: p.kind, status: p.status, health: p.health, summary: p.summary, next_milestone: p.next_milestone, url: p.url, repo: p.repo, folder: p.folder })),
  }),
  tool({
    name: "get_project",
    description: "Détail d'un projet : fiche, tâches ouvertes, notes, décisions, contenus.",
    schema: z.object({ project: projectRef }),
    label: (i) => `Lecture du projet ${i.project}`,
    run: (i) => {
      const p = resolveProject(i.project)!;
      const projects = projectMap();
      return {
        project: p,
        open_tasks: listTasks({ projectId: p.id }).map((t) => compactTask(t, projects)),
        notes: listNotes(p.id).map((n) => ({ id: n.id, title: n.title, kind: n.kind, updated: new Date(n.updated_at).toISOString().slice(0, 10) })),
        decisions: listDecisions(p.id).slice(0, 15).map((d) => ({ on: d.decided_on, decision: d.decision, reason: d.reason })),
        content: listContent().filter((c) => c.project_id === p.id).map((c) => ({ id: c.id, network: c.network, title: c.title, stage: c.stage })),
      };
    },
  }),
  tool({
    name: "create_project",
    description: "Crée un nouveau projet (espace coloré).",
    schema: z.object({
      name: z.string().min(1), kind: z.enum(["saas", "app", "content", "client", "internal"]).default("saas"),
      summary: z.string().default(""), objective: z.string().default(""), gradient: gradient.optional(),
      url: z.string().optional(), repo: z.string().optional(),
    }),
    label: (i) => `Création du projet ${i.name}`,
    run: (i, ctx) => {
      const slug = i.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const position = listProjects().length;
      return insertRow<Project>("projects", { ...i, slug, gradient: i.gradient ?? "cobalt", position }, meta(ctx, "create_project", `Projet créé : ${i.name}`));
    },
  }),
  tool({
    name: "update_project",
    description: "Met à jour la fiche d'un projet (statut, santé, résumé, objectif, prochain jalon, couleur…).",
    schema: z.object({
      project: projectRef,
      status: z.enum(["active", "paused", "done", "idea"]).optional(),
      health: z.enum(["good", "watch", "risk"]).optional(),
      summary: z.string().optional(), objective: z.string().optional(),
      next_milestone: z.string().optional(), milestone_date: isoDay.optional(),
      gradient: gradient.optional(), url: z.string().optional(), stack: z.string().optional(),
    }),
    label: (i) => `Mise à jour du projet ${i.project}`,
    run: ({ project, ...patch }, ctx) => {
      const p = resolveProject(project)!;
      return updateRow<Project>("projects", p.id, patch, meta(ctx, "update_project", `Projet ${p.name} mis à jour`));
    },
  }),
  tool({
    name: "list_tasks",
    description: "Liste les tâches, filtrées par projet, statut ou échéance.",
    schema: z.object({ project: projectRef.optional(), status: z.enum(["open", "done", "all"]).default("open"), due_before: isoDay.optional() }),
    label: () => "Lecture des tâches",
    run: (i) => {
      const projects = projectMap();
      return listTasks({ projectId: resolveProject(i.project)?.id, status: i.status, dueBefore: i.due_before, limit: 200 }).map((t) => compactTask(t, projects));
    },
  }),
  tool({
    name: "create_task",
    description: "Crée une tâche. Priorité 1 = haute, 2 = normale, 3 = basse.",
    schema: z.object({
      title: z.string().min(1), notes: z.string().optional(), project: projectRef.optional(),
      due: isoDay.optional(), priority: z.number().int().min(1).max(3).default(2),
      recurrence: z.enum(["daily", "weekly", "monthly"]).optional(),
    }),
    label: (i) => `Nouvelle tâche : ${i.title}`,
    run: ({ project, ...rest }, ctx) =>
      insertRow<Task>("tasks", { ...rest, project_id: resolveProject(project)?.id ?? null }, meta(ctx, "create_task", `Tâche créée : ${rest.title}`)),
  }),
  tool({
    name: "update_task",
    description: "Modifie une tâche : titre, notes, statut (todo, doing, done), priorité, échéance, projet.",
    schema: z.object({
      id: z.string(), title: z.string().optional(), notes: z.string().optional(),
      status: z.enum(["todo", "doing", "done"]).optional(), priority: z.number().int().min(1).max(3).optional(),
      due: isoDay.nullable().optional(), project: projectRef.optional(),
    }),
    label: (i) => (i.status === "done" ? "Tâche terminée" : "Tâche modifiée"),
    run: ({ id, project, ...patch }, ctx) => {
      const before = getRow<Task>("tasks", id);
      if (!before) throw new Error(`Tâche introuvable : ${id}`);
      const task = updateRow<Task>("tasks", id, { ...patch, ...(project ? { project_id: resolveProject(project)!.id } : {}) },
        meta(ctx, "update_task", patch.status === "done" ? `Tâche terminée : ${before.title}` : `Tâche modifiée : ${before.title}`));
      if (patch.status === "done" && before.recurrence && before.due) {
        const step = before.recurrence === "daily" ? 1 : before.recurrence === "weekly" ? 7 : 30;
        insertRow("tasks", { title: before.title, notes: before.notes, priority: before.priority, recurrence: before.recurrence, project_id: before.project_id, due: addDaysIso(before.due, step) },
          meta(ctx, "update_task", `Prochaine occurrence : ${before.title}`));
      }
      return task;
    },
  }),
  tool({
    name: "delete_task",
    description: "Supprime une tâche (annulable depuis le journal).",
    schema: z.object({ id: z.string() }),
    label: () => "Tâche supprimée",
    run: (i, ctx) => {
      const t = getRow<Task>("tasks", i.id);
      deleteRow("tasks", i.id, meta(ctx, "delete_task", `Tâche supprimée : ${t?.title ?? i.id}`));
      return { deleted: i.id };
    },
  }),
  tool({
    name: "create_note",
    description: "Crée une note du Notebook (Markdown). Types : note, spec, meeting, journal, idea.",
    schema: z.object({
      title: z.string().min(1), body: z.string().default(""), project: projectRef.optional(),
      kind: z.enum(["note", "spec", "meeting", "journal", "idea"]).default("note"), tags: z.string().optional(),
    }),
    label: (i) => `Nouvelle note : ${i.title}`,
    run: ({ project, ...rest }, ctx) =>
      insertRow<Note>("notes", { ...rest, project_id: resolveProject(project)?.id ?? null }, meta(ctx, "create_note", `Note créée : ${rest.title}`)),
  }),
  tool({
    name: "get_note",
    description: "Lit le contenu complet d'une note.",
    schema: z.object({ id: z.string() }),
    label: () => "Lecture d'une note",
    run: (i) => getRow<Note>("notes", i.id) ?? { error: "Note introuvable" },
  }),
  tool({
    name: "update_note",
    description: "Modifie une note : nouveau titre, contenu remplacé, ou texte ajouté à la fin (append).",
    schema: z.object({ id: z.string(), title: z.string().optional(), body: z.string().optional(), append: z.string().optional() }),
    label: () => "Note modifiée",
    run: (i, ctx) => {
      const note = getRow<Note>("notes", i.id);
      if (!note) throw new Error("Note introuvable");
      const body = i.append ? `${i.body ?? note.body}\n\n${i.append}`.trim() : i.body;
      return updateRow<Note>("notes", i.id, { title: i.title, body }, meta(ctx, "update_note", `Note modifiée : ${i.title ?? note.title}`));
    },
  }),
  tool({
    name: "list_events",
    description: "Liste les événements de l'agenda entre deux dates.",
    schema: z.object({ from: isoDay, to: isoDay }),
    label: () => "Lecture de l'agenda",
    run: (i) => listEvents(`${i.from}T00:00`, `${addDaysIso(i.to, 1)}T00:00`),
  }),
  tool({
    name: "create_event",
    description: "Ajoute un bloc à l'agenda (rendez-vous ou time-blocking d'une tâche).",
    schema: z.object({ title: z.string().min(1), starts_at: isoDateTime, ends_at: isoDateTime, project: projectRef.optional(), task_id: z.string().optional() }),
    label: (i) => `Agenda : ${i.title}`,
    run: ({ project, ...rest }, ctx) => {
      if (rest.ends_at <= rest.starts_at) throw new Error("La fin doit suivre le début.");
      return insertRow<CalendarEvent>("events", { ...rest, project_id: resolveProject(project)?.id ?? null }, meta(ctx, "create_event", `Événement ajouté : ${rest.title}`));
    },
  }),
  tool({
    name: "update_event",
    description: "Déplace ou renomme un événement de l'agenda.",
    schema: z.object({ id: z.string(), title: z.string().optional(), starts_at: isoDateTime.optional(), ends_at: isoDateTime.optional() }),
    label: () => "Événement modifié",
    run: ({ id, ...patch }, ctx) => updateRow<CalendarEvent>("events", id, patch, meta(ctx, "update_event", `Événement modifié`)),
  }),
  tool({
    name: "delete_event",
    description: "Supprime un événement de l'agenda.",
    schema: z.object({ id: z.string() }),
    label: () => "Événement supprimé",
    run: (i, ctx) => { deleteRow("events", i.id, meta(ctx, "delete_event", "Événement supprimé")); return { deleted: i.id }; },
  }),
  tool({
    name: "list_content",
    description: "Liste le calendrier éditorial (YouTube, Instagram, Reddit, X…).",
    schema: z.object({}),
    label: () => "Lecture du calendrier éditorial",
    run: () => listContent(),
  }),
  tool({
    name: "create_content",
    description: "Ajoute un contenu au calendrier éditorial. Étapes : idea, script, shooting, editing, scheduled, published.",
    schema: z.object({ network, title: z.string().min(1), stage: stage.default("idea"), planned_for: isoDay.optional(), notes: z.string().optional(), project: projectRef.optional() }),
    label: (i) => `Contenu ${i.network} : ${i.title}`,
    run: ({ project, ...rest }, ctx) =>
      insertRow<ContentItem>("content_items", { ...rest, project_id: resolveProject(project ?? "reseaux")?.id ?? null }, meta(ctx, "create_content", `Contenu ajouté : ${rest.title}`)),
  }),
  tool({
    name: "update_content",
    description: "Fait avancer ou modifie un contenu du calendrier éditorial.",
    schema: z.object({ id: z.string(), title: z.string().optional(), stage: stage.optional(), planned_for: isoDay.nullable().optional(), notes: z.string().optional(), link: z.string().optional() }),
    label: () => "Contenu mis à jour",
    run: ({ id, ...patch }, ctx) => updateRow<ContentItem>("content_items", id, patch, meta(ctx, "update_content", "Contenu mis à jour")),
  }),
  tool({
    name: "list_goals",
    description: "Liste les objectifs (OKR), par trimestre (ex. 2026-T4).",
    schema: z.object({ quarter: z.string().optional() }),
    label: () => "Lecture des objectifs",
    run: (i) => listGoals(i.quarter),
  }),
  tool({
    name: "create_goal",
    description: "Crée un objectif trimestriel avec ses résultats clés.",
    schema: z.object({ title: z.string().min(1), quarter: z.string().optional(), key_results: z.string().optional(), progress: z.number().int().min(0).max(100).default(0), project: projectRef.optional() }),
    label: (i) => `Objectif : ${i.title}`,
    run: ({ project, ...rest }, ctx) =>
      insertRow<Goal>("goals", { ...rest, quarter: rest.quarter ?? currentQuarter(), project_id: resolveProject(project)?.id ?? null }, meta(ctx, "create_goal", `Objectif créé : ${rest.title}`)),
  }),
  tool({
    name: "update_goal",
    description: "Met à jour un objectif (progression en %, résultats clés, titre).",
    schema: z.object({ id: z.string(), title: z.string().optional(), key_results: z.string().optional(), progress: z.number().int().min(0).max(100).optional() }),
    label: () => "Objectif mis à jour",
    run: ({ id, ...patch }, ctx) => updateRow<Goal>("goals", id, patch, meta(ctx, "update_goal", "Objectif mis à jour")),
  }),
  tool({
    name: "log_decision",
    description: "Inscrit une décision au journal de décisions d'un projet.",
    schema: z.object({ decision: z.string().min(1), reason: z.string().optional(), alternatives: z.string().optional(), project: projectRef.optional() }),
    label: () => "Décision consignée",
    run: ({ project, ...rest }, ctx) =>
      insertRow("decisions", { ...rest, decided_on: todayIso(), project_id: resolveProject(project)?.id ?? null }, meta(ctx, "log_decision", `Décision : ${rest.decision.slice(0, 80)}`)),
  }),
  tool({
    name: "remember",
    description: "Mémorise durablement un fait utile sur le business (préférence, chiffre, contexte). Un fait par appel, formulé de façon autonome.",
    schema: z.object({ fact: z.string().min(3), source: z.string().optional(), project: projectRef.optional() }),
    label: (i) => `Mémorisé : ${i.fact.slice(0, 60)}`,
    run: ({ project, ...rest }, ctx) =>
      insertRow("shadow_memory", { ...rest, project_id: resolveProject(project)?.id ?? null }, meta(ctx, "remember", `Fait mémorisé : ${rest.fact.slice(0, 80)}`)),
  }),
  tool({
    name: "forget",
    description: "Supprime un fait de la mémoire de Shadow.",
    schema: z.object({ id: z.string() }),
    label: () => "Fait oublié",
    run: (i, ctx) => { deleteRow("shadow_memory", i.id, meta(ctx, "forget", "Fait oublié")); return { deleted: i.id }; },
  }),
  tool({
    name: "list_memory",
    description: "Liste tous les faits mémorisés par Shadow.",
    schema: z.object({}),
    label: () => "Lecture de la mémoire",
    run: () => listMemory().map((m) => ({ id: m.id, fact: m.fact, source: m.source })),
  }),
  tool({
    name: "get_profile",
    description: "Lit le profil permanent « Qui est kayaXstudio ».",
    schema: z.object({}),
    label: () => "Lecture du profil",
    run: () => ({ profile: getMeta("profile") ?? "" }),
  }),
  tool({
    name: "get_metrics",
    description: "Métriques des produits : visiteurs uniques de kayaxstudio.com et activité des Labs sur 30 jours.",
    schema: z.object({}),
    label: () => "Lecture des métriques",
    run: () => ({ audience_30_days: audienceSeries(30), labs_activity_30_days: labsActivity(30) }),
  }),
] as const;

export type ToolName = (typeof TOOLS)[number]["name"];

export function findTool(name: string) {
  return TOOLS.find((t) => t.name === name);
}

/** JSON Schema of a tool's input, shared by both brains and the MCP server. */
export function inputSchema(schema: z.ZodObject): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

export type ToolOutcome = { ok: boolean; label: string; result: string };

/** Validates and runs a tool call coming from any brain or MCP client. */
export function runTool(name: string, rawInput: unknown, ctx: ToolContext): ToolOutcome {
  const def = findTool(name);
  if (!def) return { ok: false, label: name, result: JSON.stringify({ error: `Outil inconnu : ${name}` }) };
  const parsed = def.schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { ok: false, label: name, result: JSON.stringify({ error: "Paramètres invalides", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }) };
  }
  // The definitions are a heterogeneous tuple; each `run` accepts its own parsed input.
  const run = def.run as (input: unknown, ctx: ToolContext) => unknown;
  const label = (def.label as (input: unknown) => string)(parsed.data);
  try {
    const result = run(parsed.data, ctx);
    return { ok: true, label, result: JSON.stringify(result ?? { ok: true }) };
  } catch (error) {
    return { ok: false, label, result: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }) };
  }
}

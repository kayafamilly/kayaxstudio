import { randomUUID } from "node:crypto";
import { db } from "./db";

export type Actor = "owner" | "shadow" | "mcp";

export type Project = {
  id: string; slug: string; name: string; kind: string; status: string; health: string;
  summary: string; objective: string; next_milestone: string; milestone_date: string | null;
  gradient: string; repo: string | null; folder: string | null; url: string | null; stack: string;
  position: number; created_at: number; updated_at: number;
};
export type Task = {
  id: string; title: string; notes: string; status: string; priority: number; due: string | null;
  recurrence: string | null; project_id: string | null; parent_id: string | null; created_by: string;
  created_at: number; updated_at: number; completed_at: number | null;
};
export type Note = {
  id: string; title: string; body: string; kind: string; tags: string; project_id: string | null;
  pinned: number; created_by: string; created_at: number; updated_at: number;
};
export type CalendarEvent = {
  id: string; title: string; starts_at: string; ends_at: string; project_id: string | null;
  task_id: string | null; google_id: string | null; created_by: string; created_at: number; updated_at: number;
};
export type ContentItem = {
  id: string; network: string; title: string; stage: string; planned_for: string | null; link: string | null;
  notes: string; project_id: string | null; created_by: string; created_at: number; updated_at: number;
};
export type Goal = {
  id: string; quarter: string; title: string; key_results: string; progress: number; project_id: string | null;
  created_by: string; created_at: number; updated_at: number;
};
export type Decision = {
  id: string; decided_on: string; decision: string; reason: string; alternatives: string; project_id: string | null;
  created_by: string; created_at: number; updated_at: number;
};
export type Client = {
  id: string; name: string; contact: string; mission: string; amount_eur: number | null; status: string;
  project_id: string | null; created_by: string; created_at: number; updated_at: number;
};
export type Memory = {
  id: string; fact: string; source: string; project_id: string | null; created_by: string; created_at: number; updated_at: number;
};
export type ShadowAction = {
  id: string; actor: string; tool: string; entity: string; entity_id: string; summary: string;
  before_json: string | null; after_json: string | null; level: string; status: string;
  conversation_id: string | null; created_at: number;
};

/** Writable columns per table. Anything else in a patch is dropped. */
const TABLES = {
  projects: ["slug", "name", "kind", "status", "health", "summary", "objective", "next_milestone", "milestone_date", "gradient", "repo", "folder", "url", "stack", "position"],
  tasks: ["title", "notes", "status", "priority", "due", "recurrence", "project_id", "parent_id", "completed_at"],
  notes: ["title", "body", "kind", "tags", "project_id", "pinned"],
  events: ["title", "starts_at", "ends_at", "project_id", "task_id", "google_id"],
  content_items: ["network", "title", "stage", "planned_for", "link", "notes", "project_id"],
  goals: ["quarter", "title", "key_results", "progress", "project_id"],
  decisions: ["decided_on", "decision", "reason", "alternatives", "project_id"],
  clients: ["name", "contact", "mission", "amount_eur", "status", "project_id"],
  shadow_memory: ["fact", "source", "project_id"],
} as const;
export type Table = keyof typeof TABLES;

type Row = Record<string, unknown> & { id: string };

function pick(table: Table, patch: Record<string, unknown>) {
  const allowed = TABLES[table] as readonly string[];
  return Object.fromEntries(Object.entries(patch).filter(([k, v]) => allowed.includes(k) && v !== undefined));
}

export type Meta = { actor?: Actor; tool?: string; summary?: string; conversationId?: string | null };

function log(table: Table, id: string, before: Row | null, after: Row | null, meta: Meta) {
  db().prepare(`INSERT INTO shadow_actions (id, actor, tool, entity, entity_id, summary, before_json, after_json, level, status, conversation_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'autonomous', 'done', ?, ?)`).run(
    randomUUID(), meta.actor ?? "owner", meta.tool ?? "ui", table, id,
    meta.summary ?? `${before ? (after ? "Modifié" : "Supprimé") : "Créé"} dans ${table}`,
    before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null,
    meta.conversationId ?? null, Date.now(),
  );
}

export function getRow<T = Row>(table: Table, id: string): T | undefined {
  return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as T | undefined;
}

export function insertRow<T = Row>(table: Table, values: Record<string, unknown>, meta: Meta = {}): T {
  const now = Date.now();
  const id = randomUUID();
  const data = pick(table, values);
  const cols = Object.keys(data);
  const actor = meta.actor ?? "owner";
  const withActor = table !== "projects";
  db().prepare(
    `INSERT INTO ${table} (id, ${cols.join(", ")}${cols.length ? ", " : ""}${withActor ? "created_by, " : ""}created_at, updated_at)
     VALUES (@id${cols.map((c) => `, @${c}`).join("")}${withActor ? ", @created_by" : ""}, @now, @now)`,
  ).run({ ...data, id, now, created_by: actor });
  const row = getRow<Row>(table, id)!;
  log(table, id, null, row, meta);
  return row as T;
}

export function updateRow<T = Row>(table: Table, id: string, patch: Record<string, unknown>, meta: Meta = {}): T {
  const before = getRow<Row>(table, id);
  if (!before) throw new Error(`Introuvable : ${table} ${id}`);
  const data = pick(table, patch);
  if (table === "tasks" && "status" in data) {
    data.completed_at = data.status === "done" ? (before.completed_at ?? Date.now()) : null;
  }
  const cols = Object.keys(data);
  if (cols.length) {
    db().prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = @${c}`).join(", ")}, updated_at = @now WHERE id = @id`)
      .run({ ...data, id, now: Date.now() });
  }
  const after = getRow<Row>(table, id)!;
  if (cols.length) log(table, id, before, after, meta);
  return after as T;
}

export function deleteRow(table: Table, id: string, meta: Meta = {}) {
  const before = getRow<Row>(table, id);
  if (!before) return;
  db().prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  log(table, id, before, null, meta);
}

/** Reverts one logged action: deletes what it created, restores what it changed or removed. */
export function undoAction(actionId: string) {
  const action = db().prepare("SELECT * FROM shadow_actions WHERE id = ?").get(actionId) as ShadowAction | undefined;
  if (!action || action.status !== "done") return false;
  const table = action.entity as Table;
  if (!(table in TABLES)) return false;
  const before = action.before_json ? (JSON.parse(action.before_json) as Row) : null;
  db().transaction(() => {
    if (!before) {
      db().prepare(`DELETE FROM ${table} WHERE id = ?`).run(action.entity_id);
    } else {
      const cols = Object.keys(before);
      const exists = getRow(table, action.entity_id);
      if (exists) {
        const set = cols.filter((c) => c !== "id");
        db().prepare(`UPDATE ${table} SET ${set.map((c) => `${c} = @${c}`).join(", ")} WHERE id = @id`).run(before);
      } else {
        db().prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `@${c}`).join(", ")})`).run(before);
      }
    }
    db().prepare("UPDATE shadow_actions SET status = 'undone' WHERE id = ?").run(actionId);
  })();
  return true;
}

// ---------- Reads ----------

export function listProjects(): Project[] {
  return db().prepare("SELECT * FROM projects ORDER BY position, name").all() as Project[];
}

export function projectBySlug(slug: string): Project | undefined {
  return db().prepare("SELECT * FROM projects WHERE slug = ?").get(slug) as Project | undefined;
}

export function projectByRef(ref: string | null | undefined): Project | undefined {
  if (!ref) return undefined;
  const key = ref.trim().toLowerCase();
  return (db().prepare("SELECT * FROM projects WHERE id = ? OR slug = ? OR lower(name) = ?").get(ref, key, key) as Project | undefined)
    ?? (db().prepare("SELECT * FROM projects WHERE lower(name) LIKE ? ORDER BY length(name) LIMIT 1").get(`%${key}%`) as Project | undefined);
}

export type TaskFilter = { projectId?: string; status?: "open" | "done" | "all"; dueBefore?: string; limit?: number };

export function listTasks(filter: TaskFilter = {}): Task[] {
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (filter.projectId) { where.push("project_id = @projectId"); params.projectId = filter.projectId; }
  if ((filter.status ?? "open") === "open") where.push("status != 'done'");
  if (filter.status === "done") where.push("status = 'done'");
  if (filter.dueBefore) { where.push("due IS NOT NULL AND due <= @dueBefore"); params.dueBefore = filter.dueBefore; }
  const sql = `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY status = 'done', due IS NULL, due, priority, created_at DESC LIMIT ${Math.min(filter.limit ?? 500, 1000)}`;
  return db().prepare(sql).all(params) as Task[];
}

export function listNotes(projectId?: string): Note[] {
  return (projectId
    ? db().prepare("SELECT * FROM notes WHERE project_id = ? ORDER BY pinned DESC, updated_at DESC").all(projectId)
    : db().prepare("SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC").all()) as Note[];
}

export function listEvents(from: string, to: string): CalendarEvent[] {
  return db().prepare("SELECT * FROM events WHERE starts_at < ? AND ends_at > ? ORDER BY starts_at").all(to, from) as CalendarEvent[];
}

export function listContent(): ContentItem[] {
  return db().prepare("SELECT * FROM content_items ORDER BY planned_for IS NULL, planned_for, created_at DESC").all() as ContentItem[];
}

export function listGoals(quarter?: string): Goal[] {
  return (quarter
    ? db().prepare("SELECT * FROM goals WHERE quarter = ? ORDER BY created_at").all(quarter)
    : db().prepare("SELECT * FROM goals ORDER BY quarter DESC, created_at").all()) as Goal[];
}

export function listDecisions(projectId?: string): Decision[] {
  return (projectId
    ? db().prepare("SELECT * FROM decisions WHERE project_id = ? ORDER BY decided_on DESC, created_at DESC").all(projectId)
    : db().prepare("SELECT * FROM decisions ORDER BY decided_on DESC, created_at DESC").all()) as Decision[];
}

export function listClients(): Client[] {
  return db().prepare("SELECT * FROM clients ORDER BY updated_at DESC").all() as Client[];
}

export function listMemory(): Memory[] {
  return db().prepare("SELECT * FROM shadow_memory ORDER BY updated_at DESC").all() as Memory[];
}

export function listActions(limit = 50): ShadowAction[] {
  return db().prepare("SELECT * FROM shadow_actions ORDER BY created_at DESC LIMIT ?").all(limit) as ShadowAction[];
}

export type SearchHit = { entity: string; entity_id: string; title: string; snippet: string };

/** Full-text search over every module (FTS5, accents ignored). */
export function search(query: string, limit = 12): SearchHit[] {
  const terms = query.normalize("NFKC").match(/[\p{L}\p{N}]+/gu);
  if (!terms?.length) return [];
  const match = terms.map((t) => `"${t}"*`).join(" ");
  return db().prepare(`SELECT entity, entity_id, title, snippet(search_index, 3, '«', '»', '…', 14) AS snippet
    FROM search_index WHERE search_index MATCH ? ORDER BY rank LIMIT ?`).all(match, limit) as SearchHit[];
}

export function getMeta(key: string): string | undefined {
  return (db().prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined)?.value;
}

export function setMeta(key: string, value: string) {
  db().prepare("INSERT INTO meta VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function projectStats() {
  return db().prepare(`SELECT p.id, p.slug,
      SUM(CASE WHEN t.status != 'done' THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done,
      SUM(CASE WHEN t.status != 'done' AND t.due < date('now') THEN 1 ELSE 0 END) AS overdue,
      MAX(t.updated_at) AS last_activity
    FROM projects p LEFT JOIN tasks t ON t.project_id = p.id GROUP BY p.id`).all() as Array<{
      id: string; slug: string; open: number | null; done: number | null; overdue: number | null; last_activity: number | null;
    }>;
}

/** Completed tasks per day for the last `days` days (local dates). */
export function completionsByDay(days = 365) {
  const since = Date.now() - days * 86400000;
  const rows = db().prepare(`SELECT date(completed_at / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS n
    FROM tasks WHERE completed_at >= ? GROUP BY day`).all(since) as Array<{ day: string; n: number }>;
  return new Map(rows.map((r) => [r.day, r.n]));
}

export function shadowSpendThisMonth() {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return db().prepare(`SELECT provider, SUM(cost_usd) AS usd, SUM(input_tokens) AS input, SUM(output_tokens) AS output
    FROM shadow_messages WHERE created_at >= ? AND provider IS NOT NULL GROUP BY provider`).all(start.getTime()) as Array<{
      provider: string; usd: number; input: number; output: number;
    }>;
}

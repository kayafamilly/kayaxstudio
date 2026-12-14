"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { deleteRow, getMeta, search as searchAll, setMeta, undoAction, type SearchHit } from "@/lib/data";
import { generateBrief, setDefaultProvider } from "@/lib/shadow/core";
import { availableProviders, isProvider, type Provider } from "@/lib/shadow/brains";
import { runTool } from "@/lib/shadow/tools";

async function guard() {
  if (!(await isAuthenticated())) throw new Error("Non authentifié");
}

/** Every UI mutation goes through the same validated tools as Shadow, signed by the owner. */
async function owner(name: string, input: Record<string, unknown>) {
  await guard();
  const outcome = runTool(name, input, { actor: "owner" });
  if (!outcome.ok) throw new Error(JSON.parse(outcome.result).error ?? "Action impossible");
  refresh();
  return JSON.parse(outcome.result) as Record<string, unknown>;
}

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

export async function createTaskAction(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  await owner("create_task", {
    title, project: text(form, "project"), due: text(form, "due"),
    priority: Number(text(form, "priority") ?? 2),
  });
}

export async function toggleTaskAction(id: string, done: boolean) {
  await owner("update_task", { id, status: done ? "done" : "todo" });
}

export async function updateTaskAction(id: string, patch: { title?: string; due?: string | null; priority?: number; status?: string }) {
  await owner("update_task", { id, ...patch });
}

export async function deleteTaskAction(id: string) {
  await owner("delete_task", { id });
}

export async function createNoteAction(projectSlug?: string) {
  const note = await owner("create_note", { title: "Nouvelle note", body: "", project: projectSlug });
  redirect(`/notebook/${note.id}`);
}

export async function saveNoteAction(id: string, title: string, body: string) {
  await owner("update_note", { id, title: title.trim() || "Sans titre", body });
}

export async function deleteNoteAction(id: string) {
  await guard();
  deleteRow("notes", id, { actor: "owner", tool: "delete_note", summary: "Note supprimée" });
  redirect("/notebook");
}

export async function createEventAction(form: FormData) {
  const title = text(form, "title");
  const day = text(form, "day");
  const start = text(form, "start") ?? "09:00";
  const end = text(form, "end") ?? "10:00";
  if (!title || !day) return;
  await owner("create_event", { title, starts_at: `${day}T${start}`, ends_at: `${day}T${end}`, project: text(form, "project") });
}

export async function deleteEventAction(id: string) {
  await owner("delete_event", { id });
}

export async function createContentAction(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  await owner("create_content", { title, network: text(form, "network") ?? "youtube", planned_for: text(form, "planned_for") });
}

export async function moveContentAction(id: string, stage: string) {
  await owner("update_content", { id, stage });
}

export async function createGoalAction(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  await owner("create_goal", { title, key_results: text(form, "key_results"), project: text(form, "project") });
}

export async function updateGoalProgressAction(id: string, progress: number) {
  await owner("update_goal", { id, progress: Math.max(0, Math.min(100, Math.round(progress))) });
}

export async function logDecisionAction(form: FormData) {
  const decision = text(form, "decision");
  if (!decision) return;
  await owner("log_decision", { decision, reason: text(form, "reason"), project: text(form, "project") });
}

export async function updateProjectAction(slug: string, patch: Record<string, string>) {
  await owner("update_project", { project: slug, ...patch });
}

export async function forgetAction(id: string) {
  await owner("forget", { id });
}

export async function rememberAction(form: FormData) {
  const fact = text(form, "fact");
  if (!fact) return;
  await owner("remember", { fact, source: "Saisi par Chris-Loïc" });
}

export async function undoJournalAction(id: string) {
  await guard();
  undoAction(id);
  refresh();
}

export async function saveProfileAction(form: FormData) {
  await guard();
  setMeta("profile", String(form.get("profile") ?? ""));
  refresh();
}

export async function setDefaultProviderAction(provider: Provider) {
  await guard();
  if (isProvider(provider) && availableProviders().includes(provider)) setDefaultProvider(provider);
  refresh();
}

export async function generateBriefAction(provider?: Provider) {
  await guard();
  try {
    await generateBrief(provider);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Brief impossible" };
  }
  refresh();
  return { error: null };
}

export async function searchAction(query: string): Promise<SearchHit[]> {
  await guard();
  return query.trim().length < 2 ? [] : searchAll(query, 12);
}

export async function profileAction() {
  await guard();
  return getMeta("profile") ?? "";
}

export async function loadConversationAction(id: string) {
  await guard();
  const { messages } = await import("@/lib/shadow/core");
  return messages(id).map((m) => ({
    id: m.id, role: m.role, content: m.content, provider: m.provider, model: m.model, cost: m.cost_usd,
    tools: JSON.parse(m.tool_calls) as Array<{ name: string; label: string; ok: boolean }>,
  }));
}

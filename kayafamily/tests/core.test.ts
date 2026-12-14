import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "./setup";
import { getRow, listActions, listProjects, listTasks, search, undoAction, type Task } from "../lib/data";
import { addDaysIso, todayIso } from "../lib/dates";
import { createSessionToken, verifySessionToken } from "../lib/session";
import { inputSchema, runTool, TOOLS } from "../lib/shadow/tools";

freshDb();

test("seed creates the kayaXstudio spaces once", () => {
  const slugs = listProjects().map((p) => p.slug);
  for (const slug of ["kayafamily", "vocalia", "nomadrent", "vibemobilestudio", "shadowos", "aurafarmmypix"]) {
    assert.ok(slugs.includes(slug), `missing ${slug}`);
  }
  assert.equal(new Set(slugs).size, slugs.length);
});

test("full-text search ignores accents and matches prefixes", () => {
  runTool("create_note", { title: "Stratégie de lancement", body: "Vidéo YouTube et réseaux" }, { actor: "owner" });
  assert.ok(search("strategie").some((h) => h.title === "Stratégie de lancement"));
  assert.ok(search("lanc").some((h) => h.entity === "note"));
});

test("tools validate their input and report errors instead of throwing", () => {
  const bad = runTool("create_task", { title: "" }, { actor: "shadow" });
  assert.equal(bad.ok, false);
  const unknown = runTool("send_email", {}, { actor: "shadow" });
  assert.equal(unknown.ok, false);
  const missing = runTool("get_project", { project: "projet-inexistant" }, { actor: "shadow" });
  assert.equal(missing.ok, false);
});

test("every tool exposes an object JSON schema", () => {
  for (const tool of TOOLS) {
    const schema = inputSchema(tool.schema);
    assert.equal(schema.type, "object", tool.name);
  }
});

test("Shadow creates a task in a project by fuzzy name, and the action is journaled", () => {
  const out = runTool("create_task", { title: "Tourner le teaser", project: "Vocalia", due: todayIso() }, { actor: "shadow", conversationId: null });
  assert.equal(out.ok, true);
  const task = JSON.parse(out.result) as Task;
  assert.equal(task.project_id, listProjects().find((p) => p.slug === "vocalia")!.id);
  assert.equal(task.created_by, "shadow");
  const action = listActions(1)[0];
  assert.equal(action.actor, "shadow");
  assert.equal(action.entity_id, task.id);
});

test("completing a recurring task schedules the next occurrence", () => {
  const created = JSON.parse(runTool("create_task", { title: "Revue hebdo", due: "2026-12-14", recurrence: "weekly" }, { actor: "owner" }).result) as Task;
  const done = runTool("update_task", { id: created.id, status: "done" }, { actor: "owner" });
  assert.equal(done.ok, true);
  assert.ok(getRow<Task>("tasks", created.id)!.completed_at);
  const next = listTasks({}).find((t) => t.title === "Revue hebdo" && t.status !== "done");
  assert.equal(next?.due, addDaysIso("2026-12-14", 7));
});

test("undo restores an update and removes a creation", () => {
  const task = JSON.parse(runTool("create_task", { title: "Brouillon" }, { actor: "shadow" }).result) as Task;
  const creation = listActions(1)[0];
  runTool("update_task", { id: task.id, title: "Titre changé par Shadow" }, { actor: "shadow" });
  const update = listActions(1)[0];
  assert.equal(undoAction(update.id), true);
  assert.equal(getRow<Task>("tasks", task.id)!.title, "Brouillon");
  assert.equal(undoAction(update.id), false, "an action is undone once");
  assert.equal(undoAction(creation.id), true);
  assert.equal(getRow<Task>("tasks", task.id), undefined);
});

test("undo brings back a deleted task", () => {
  const task = JSON.parse(runTool("create_task", { title: "À supprimer" }, { actor: "owner" }).result) as Task;
  runTool("delete_task", { id: task.id }, { actor: "shadow" });
  assert.equal(getRow("tasks", task.id), undefined);
  assert.equal(undoAction(listActions(1)[0].id), true);
  assert.equal(getRow<Task>("tasks", task.id)!.title, "À supprimer");
});

test("memory is searchable for recall", () => {
  runTool("remember", { fact: "Chris-Loïc préfère tourner ses vidéos le jeudi matin" }, { actor: "shadow" });
  assert.ok(search("jeudi").some((h) => h.entity === "memory"));
});

test("session tokens are signed and expire", () => {
  const now = Date.now();
  const token = createSessionToken(now);
  assert.equal(verifySessionToken(token, now + 1000), true);
  assert.equal(verifySessionToken(token, now + 13 * 3600 * 1000), false);
  assert.equal(verifySessionToken(`${token}x`, now), false);
  assert.equal(verifySessionToken(undefined, now), false);
});

test("greeting follows the Paris clock", async () => {
  const { greeting } = await import("../lib/dates");
  assert.equal(greeting(new Date("2026-12-14T06:13:00Z")), "Bonjour");
  assert.equal(greeting(new Date("2026-12-14T14:00:00Z")), "Bon après-midi");
  assert.equal(greeting(new Date("2026-12-14T19:30:00Z")), "Bonsoir");
});

test("brain order follows SHADOW_BRAIN_ORDER and only lists configured brains", async () => {
  const { availableProviders, providerOrder } = await import("../lib/shadow/brains");
  const saved = { ...process.env };
  process.env.SHADOW_BRAIN_ORDER = "gemini, nope ,claude";
  process.env.GEMINI_API_KEY = "x";
  process.env.ANTHROPIC_API_KEY = "y";
  delete process.env.OPENAI_API_KEY;
  delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
  delete process.env.SHADOW_CODEX;
  assert.deepEqual(providerOrder().slice(0, 3), ["gemini", "claude", "claude-code"]);
  assert.deepEqual(availableProviders(), ["gemini", "claude"]);
  process.env = saved;
});

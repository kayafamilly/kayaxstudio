import assert from "node:assert/strict";
import { proposeChanges } from "../app_store/vibepdf/agent-server";
import type { DocumentContext } from "../app_store/vibepdf/contracts";

async function main() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Local Gemini key is missing");
  const base: DocumentContext = { id: "a".repeat(64), revision: "b".repeat(64), pageCount: 3, currentPage: 1, fields: [], signed: false, scope: "page", pages: [1, 2, 3].map(number => ({ number, width: 420, height: 595, rotation: 0 })), elements: [{ id: "p1:0", kind: "text", text: "Company Example", x: 30, y: 80, width: 200, height: 25, order: 0, editable: true }] };
  const prompt = "Supprime mon numéro de SIRET partout dans le document. Conserve les autres mots, notamment ACME et Paris. Je ne veux pas sélectionner des éléments moi-même.";
  if (!process.argv.includes("--edit-only")) {
  const first = await proposeChanges(key, prompt, "fr", base, Date.now() + 600000, [], undefined, process.env.GEMINI_API_KEY_Fallback);
  assert.equal(first.operations[0]?.type, "inspect_document", first.message);
  assert(first.operations[0].type === "inspect_document" && first.operations[0].query?.toLowerCase().includes("siret"), "The agent must autonomously search for the target");
  console.log(`PASS: real Gemini autonomously searches without requiring manual selection (${first.model})`);
  }
  const inspectedPages = [2, 3].map(page => ({ page, elements: [{ id: `p${page}:0${page === 3 ? ".0" : ""}`, kind: "text" as const, text: "ACME | SIRET : 12345678900011 | Paris", x: 30, y: 80, width: 300, height: 20, fontSize: 14, order: 0, editable: page !== 3 }] }));
  const next = await proposeChanges(key, prompt, "fr", { ...base, scope: "search", currentPage: 2, elements: inspectedPages[0].elements, inspectedPages, inspection: "Local search for SIRET: 2 matching pages. All occurrences supplied. Nested text on page 3 can use a disclosed local reconstruction fallback." }, Date.now() + 600000, [], undefined, process.env.GEMINI_API_KEY_Fallback);
  assert.equal(next.operations.length, 2, next.message);
  for (const page of [2, 3]) {
    const op = next.operations.find(op => op.type === "edit_elements" && op.page === page);
    assert(op?.type === "edit_elements", next.message);
    assert.equal(op.revision, base.revision);
    const targetId = inspectedPages.find(target => target.page === page)!.elements[0].id;
    assert(op.changes.some(change => change.id === targetId && ["update", "delete"].includes(change.action)), "The original object must actually be changed, not covered with an unrelated addition");
    const remaining = op.changes.filter(change => ["update", "add"].includes(change.action)).map(change => change.text || "").join(" ");
    assert(remaining.includes("ACME") && remaining.includes("Paris") && !remaining.includes("12345678900011") && !remaining.includes("SIRET"), "Both a text update and delete-plus-recreate must preserve surrounding words and remove the unwanted mention");
  }
  console.log(`PASS: real Gemini prepares one multi-page transaction, including nested text, with no manual tool instruction (${next.model})`);
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Live agent verification failed"); process.exitCode = 1; });

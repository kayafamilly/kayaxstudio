import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { readSignedCatalog } from "../engine/packages.mjs";
import { readSignedCatalog as readCatalog190 } from "./fixtures/catalog-1.9.0.mjs";
import { createUpdatePrompts, openDecision, updateState } from "../engine/app-updates.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const item = {
  id: "vibetest", version: "1.7.0", minEngineVersion: "1.10.0", kind: "agent",
  name: { fr: "TestMe", en: "TestMe" }, category: { fr: "Entraînement vocal", en: "Voice practice" },
  description: { fr: "Description", en: "Description" }, bytes: 10, sha256: "a".repeat(64),
  package: "packages/vibetest-1.7.0.kaya",
};
const signed = (apps) => {
  const payload = Buffer.from(JSON.stringify({ format: 1, apps }));
  return JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
};
const notes = { fr: "Deux nouveaux entraînements.", en: "Two new practices." };

test("catalogs with minVersion and releaseNotes stay readable by Desktop 1.9.0", () => {
  const catalog = signed([{ ...item, minVersion: "1.7.0", releaseNotes: notes }]);
  assert.deepEqual(readSignedCatalog(catalog, publicKey)[0].minVersion, "1.7.0");
  assert.deepEqual(readSignedCatalog(catalog, publicKey)[0].releaseNotes, notes);
  const legacy = readCatalog190(catalog, publicKey);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].version, "1.7.0");
  // Catalogs without the new fields are unchanged.
  assert.deepEqual(readSignedCatalog(signed([item]), publicKey), [item]);
});

test("rejects malformed update policies", () => {
  for (const override of [
    { minVersion: "1.8.0" }, { minVersion: "v1.7" }, { minVersion: 17 },
    { releaseNotes: { fr: "x".repeat(301), en: "ok" } }, { releaseNotes: { fr: "seulement" } }, { releaseNotes: "text" },
  ]) assert.throws(() => readSignedCatalog(signed([{ ...item, ...override }]), publicKey), /INVALID_PACKAGE/);
});

test("compares installed apps with the catalog", () => {
  const installed = { ...item, version: "1.6.0" };
  assert.equal(updateState(installed, { ...item, version: "1.6.0" }), null);
  assert.equal(updateState({ ...item, version: "1.8.0" }, item), null);
  assert.equal(updateState(installed, undefined), null);
  assert.deepEqual(updateState(installed, item), {
    id: "vibetest", name: item.name, installed: "1.6.0", version: "1.7.0", minVersion: null, required: false, releaseNotes: null,
  });
  const required = updateState(installed, { ...item, minVersion: "1.7.0", releaseNotes: notes });
  assert.equal(required.required, true);
  assert.deepEqual(required.releaseNotes, notes);
  assert.equal(updateState(installed, { ...item, minVersion: "1.5.0" }).required, false);
});

test("offers an optional update once per version, never offline, and always blocks a required one", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-updates-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "app-updates.json");
  const prompts = createUpdatePrompts(file);
  const optional = updateState({ ...item, version: "1.6.0" }, item);
  const required = updateState({ ...item, version: "1.6.0" }, { ...item, minVersion: "1.7.0" });
  assert.equal(await openDecision(null, { offline: false, prompts }), null);
  assert.equal(await openDecision(optional, { offline: false, prompts }), "APP_UPDATE_AVAILABLE");
  assert.equal(await openDecision(optional, { offline: true, prompts }), null);
  assert.equal(await openDecision(optional, { offline: false, prompts, skipOptional: true }), null);
  await prompts.remember("vibetest", "1.7.0");
  assert.equal(await openDecision(optional, { offline: false, prompts }), null);
  assert.equal(await openDecision(updateState({ ...item, version: "1.6.0" }, { ...item, version: "1.7.1" }), { offline: false, prompts }), "APP_UPDATE_AVAILABLE");
  assert.equal(await openDecision(required, { offline: true, prompts, skipOptional: true }), "APP_UPDATE_REQUIRED");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { vibetest: "1.7.0" });
  assert.equal(await createUpdatePrompts(file).offered("vibetest", "1.7.0"), true);
});

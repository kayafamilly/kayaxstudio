// Windows smoke of the app update dialog, on a throwaway-key release built from the current sources.
// Usage: npm run test:app-update:windows
// Cases: optional update with "Plus tard" (not shown again), required update when opening an app
// (no "Plus tard"), offline catalog, release published while TestMe is open (banner, no interruption,
// dialog once closed), and a generic application that is not TestMe.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { createFixture, sampleApp } from "./local-fixture.mjs";

const project = resolve(fileURLToPath(new URL("..", import.meta.url)));
const notes = (fr, en) => ({ fr, en });
const fixture = await createFixture();
const profile = await mkdtemp(join(tmpdir(), "kayax-update-"));
const releases = {
  initial: await fixture.release("initial", [await fixture.testmePackage({ version: "1.6.0" }), await sampleApp("1.0.0")]),
  optional: await fixture.release("optional", [
    { ...await fixture.testmePackage({ version: "1.7.0" }), extra: { releaseNotes: notes("Deux nouveaux entraînements.", "Two new practice modes.") } },
    { ...await sampleApp("1.1.0"), extra: { releaseNotes: notes("Corrections.", "Fixes.") } },
  ]),
  requiredSample: await fixture.release("required-sample", [
    await fixture.testmePackage({ version: "1.7.0" }),
    { ...await sampleApp("1.2.0"), extra: { minVersion: "1.2.0" } },
  ]),
  requiredTestMe: await fixture.release("required-testme", [
    { ...await fixture.testmePackage({ version: "1.7.1" }), extra: { minVersion: "1.7.0", releaseNotes: notes("Mise à jour obligatoire.", "Required update.") } },
    await sampleApp("1.2.0"),
  ]),
};
let current = releases.initial;
let offline = false;
const relayedVersions = [];
const server = createServer(async (req, res) => {
  const json = (value) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); };
  if (req.url === "/api/desktop/access") return json({ allowed: true, policy: 2 });
  if (req.url.startsWith("/api/vibetest/")) {
    relayedVersions.push(req.headers["x-kayax-app-version"]);
    if (req.url === "/api/vibetest/access") return json({ signedIn: false, keyConnected: false, trialAvailable: true });
    res.statusCode = 404;
    return json({ error: "NOT_FOUND" });
  }
  try {
    if (!/^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya)$/.test(req.url)) throw new Error("Unsupported resource");
    if (offline) { res.statusCode = 503; return res.end(); }
    res.end(await readFile(join(current, req.url)));
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}`;
let desktop;
try {
  desktop = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON, cwd: project,
    args: [fixture.shell, "--use-fake-device-for-media-stream"],
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: url, KAYAX_DESKTOP_FEED: url + "/" },
    timeout: 25000,
  });
  const store = await desktop.firstWindow();
  desktop.process().stderr?.on("data", (line) => process.stderr.write(line));
  const pageErrors = [];
  store.on("pageerror", (error) => pageErrors.push(error.message));
  await store.emulateMedia({ reducedMotion: "reduce" });
  const tour = store.getByRole("dialog", { name: /^(Présentation de kayaXstudio Desktop|kayaXstudio Desktop introduction)$/ });
  await tour.waitFor();
  await tour.getByRole("button", { name: /^(Passer|Skip)$/ }).click();
  await tour.waitFor({ state: "hidden" });
  await store.getByRole("button", { name: "FR", exact: true }).click();
  const installed = async (id) => (await store.evaluate(() => window.kaya.action("installed"))).find((item) => item.id === id)?.version;
  const dialog = (name) => store.getByRole("dialog", { name: `Mise à jour de ${name} disponible` });
  const anyUpdate = store.getByRole("dialog", { name: /^Mise à jour de .+ disponible$/ });
  const refresh = () => store.getByRole("button", { name: "Actualiser le catalogue" }).click();
  async function noDialogFor(ms) {
    await store.waitForTimeout(ms);
    assert.equal(await anyUpdate.count(), 0);
  }

  // Version 1.6.0 of TestMe and 1.0.0 of an independent app are installed from the first release.
  await store.evaluate(async () => {
    await window.kaya.action("install", "vibetest", "fr");
    await window.kaya.action("install", "sample-app", "fr");
  });
  await store.reload();
  await store.getByRole("button", { name: "FR", exact: true }).click();
  await noDialogFor(1200);
  assert.equal(await installed("vibetest"), "1.6.0");

  // 1. Optional updates: the dialog offers "Plus tard", then stays quiet for that version.
  current = releases.optional;
  await refresh();
  const expected = { TestMe: "Deux nouveaux entraînements.", "Studio tiers": "Corrections." };
  for (let shown = 0; shown < 2; shown++) {
    await anyUpdate.waitFor();
    const title = await anyUpdate.getByRole("heading").first().textContent();
    const app = Object.keys(expected).find((candidate) => title.includes(candidate));
    assert.ok(app, `unexpected update dialog ${title}`);
    const offer = dialog(app);
    await offer.getByText(expected[app]).waitFor();
    delete expected[app];
    await offer.getByRole("button", { name: "Plus tard" }).click();
    await offer.waitFor({ state: "hidden" });
  }
  assert.deepEqual(expected, {});
  await refresh();
  await noDialogFor(1500);
  assert.equal(await installed("vibetest"), "1.6.0");
  assert.equal(await installed("sample-app"), "1.0.0");
  await store.locator(".update-badge").first().waitFor();

  // 2. Required update when opening the independent app: no "Plus tard"; it updates, then opens.
  current = releases.requiredSample;
  await store.getByRole("button", { name: "Mes applications" }).click();
  await store.getByRole("heading", { name: "Mes applications" }).waitFor();
  const sampleCard = store.locator('[data-app="sample-app"]');
  await sampleCard.waitFor();
  await sampleCard.getByRole("button", { name: "Ouvrir", exact: true }).click();
  const required = dialog("Studio tiers");
  await required.waitFor();
  assert.equal(await required.getByRole("button", { name: "Plus tard" }).count(), 0);
  const sampleWindow = desktop.waitForEvent("window");
  await required.getByRole("button", { name: "Mettre à jour" }).click();
  const opened = await sampleWindow;
  await opened.getByRole("heading", { name: "Studio tiers" }).waitFor();
  assert.equal(await installed("sample-app"), "1.2.0");
  await opened.close();

  // 3. Offline: the optional TestMe update already offered never blocks opening the installed copy.
  offline = true;
  const pendingAgent = desktop.waitForEvent("window");
  await store.locator('[data-app="vibetest"]').getByRole("button", { name: "Ouvrir", exact: true }).click();
  const agent = await pendingAgent;
  agent.on("pageerror", (error) => pageErrors.push(error.message));
  await agent.getByText("Le premier entraînement est offert.", { exact: false }).waitFor();
  assert.equal(await anyUpdate.count(), 0);
  assert.ok(relayedVersions.includes("1.6.0"), "the relay sends the installed TestMe version");

  // 4. A required release while TestMe is open: banner, session kept, dialog once TestMe is closed.
  offline = false;
  current = releases.requiredTestMe;
  await refresh();
  const banner = agent.locator("#update-banner");
  await banner.waitFor();
  assert.match(await banner.textContent(), /n’est plus prise en charge|plus prise en charge/);
  await noDialogFor(1000);
  assert.equal(agent.isClosed(), false);
  await agent.close();
  const requiredTestMe = dialog("TestMe");
  await requiredTestMe.waitFor();
  assert.equal(await requiredTestMe.getByRole("button", { name: "Plus tard" }).count(), 0);
  await requiredTestMe.getByText("Mise à jour obligatoire.").waitFor();
  await requiredTestMe.getByRole("button", { name: "Mettre à jour" }).click();
  // Polled from Node: waitForFunction does not wait for an async predicate's result.
  for (let waited = 0; await installed("vibetest") !== "1.7.1"; waited += 200) {
    assert.ok(waited < 20_000, "TestMe 1.7.1 was not installed");
    await store.waitForTimeout(200);
  }
  await refresh();
  await noDialogFor(1200);

  assert.deepEqual(pageErrors, []);
  console.log("App updates passed: optional with Plus tard, required at opening, offline, release during an open session, independent app.");
} finally {
  await desktop?.close();
  await new Promise((done) => server.close(done));
  await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 });
  await fixture.cleanup();
}

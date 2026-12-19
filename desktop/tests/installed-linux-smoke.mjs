import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright-core";

const executablePath = process.argv[2];
assert.ok(executablePath, "Pass the installed executable path");
const profile = await mkdtemp(join(tmpdir(), "kayax-desktop-smoke-"));
let app;
let store;
try {
  app = await electron.launch({
    executablePath, chromiumSandbox: true, args: ["--use-fake-device-for-media-stream"],
    env: { ...process.env, XDG_CONFIG_HOME: profile },
  });
  store = await app.firstWindow();
  await store.locator('[data-app="vibetest"]').first().waitFor({ timeout: 45_000 });
  const catalog = await store.evaluate(() => window.kaya.action("cached-catalog"));
  assert.deepEqual(catalog.map(({ id }) => id), ["vibetest"]);
  await assert.rejects(store.evaluate(() => window.kaya.action("install", "voiceme", "en")), /UNSUPPORTED_PLATFORM/);
  await store.evaluate(() => window.kaya.action("install", "vibetest", "en"));
  // Without an account, the Store first asks in a native dialog whether to add a Google AI Studio key; the guest trial continues.
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }); });
  const nextWindow = app.waitForEvent("window", { timeout: 30_000 });
  const [agent] = await Promise.all([nextWindow, store.evaluate(() => window.kaya.action("open", "vibetest", "en"))]);
  await agent.waitForURL("kayax://vibetest/**");
  assert.equal(await agent.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const tracks = stream.getAudioTracks();
    const live = tracks.some(track => track.readyState === "live");
    tracks.forEach(track => track.stop());
    return live;
  }), true);
  assert.equal(await app.evaluate(({ app, BrowserWindow }) =>
    !app.commandLine.hasSwitch("no-sandbox") &&
    BrowserWindow.getAllWindows().every(window => window.webContents.getLastWebPreferences().sandbox)), true);
  await agent.close();
  await store.evaluate(() => window.kaya.action("remove", "vibetest", "en"));
  assert.deepEqual(await store.evaluate(() => window.kaya.action("installed")), []);
  console.log("Installed package opened signed TestMe and captured simulated microphone audio with Chromium sandbox enabled.");
} catch (error) {
  // Show what the Store displayed, so a CI failure can be understood without a desktop.
  if (store) {
    console.error("Store text:", (await store.evaluate(() => document.body.innerText).catch((e) => String(e))).slice(0, 3000));
    if (process.env.KAYAX_SMOKE_SHOT) await store.screenshot({ path: process.env.KAYAX_SMOKE_SHOT }).catch(() => {});
  }
  throw error;
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}

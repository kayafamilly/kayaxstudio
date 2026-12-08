import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { _electron as electron } from "playwright-core";
import { oneForAllVideoFiles } from "../engine/oneforallvideo.mjs";
import { PackageStore } from "../engine/packages.mjs";

const project = resolve(fileURLToPath(new URL("../", import.meta.url)));
const profilePath = process.env.KAYAX_TEST_ONEFORALLVIDEO_PROFILE;
assert(profilePath, "Provide an isolated Windows profile with the complete signed OneForAllVideo package already installed.");
assert.equal(process.platform, "win32");
const profile = resolve(profilePath);
const feed = "http://127.0.0.1:1/";
const trust = await readFile(join(project, "trust", "public.pem"));
const { version } = JSON.parse(await readFile(join(project, "package.json"), "utf8"));
const store = new PackageStore(join(profile, "packages"), feed, trust, version);
const { item, bundle } = await store.load("oneforallvideo");
const files = Object.values(oneForAllVideoFiles(bundle));
console.log(`Signed OneForAllVideo ${item.version}, ${files.length} files, ${files.reduce((sum, file) => sum + file.size, 0)} bytes.`);

const powershell = join(process.env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const run = promisify(execFile);
const windowsEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "psmodulepath"));
let verified = false;
let device;
const access = createServer(async (request, response) => {
  if (request.url.startsWith("/fr/account?")) {
    response.setHeader("Content-Type", "text/html");
    return response.end("<h1>Compte de test</h1>");
  }
  if (request.url !== "/api/desktop/access") return response.writeHead(404).end();
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  assert.deepEqual(JSON.parse(Buffer.concat(chunks)), { appId: "oneforallvideo", action: "open" });
  const id = request.headers["x-kayax-desktop-device"];
  assert.match(id, /^[a-f0-9]{64}$/);
  device ||= id;
  assert.equal(id, device, "Changing the Desktop profile must not change the computer identity");
  response.writeHead(verified ? 200 : 403, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ policy: 2, ...(verified ? { allowed: true } : { error: "VIDEO_ACCOUNT_REQUIRED" }) }));
});
await new Promise(resolve => access.listen(0, "127.0.0.1", resolve));
access.unref();
const source = "http://127.0.0.1:" + access.address().port;
async function inspectEditor(pid, command) {
  const script = `try { $editor = [System.Diagnostics.Process]::GetProcessById(${pid}) } catch { exit 0 }
if ($editor.ProcessName -eq 'OneForAllVideo') { ${command} }`;
  const { stdout } = await run(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: windowsEnv, windowsHide: true,
  });
  return stdout.trim();
}

const desktop = await electron.launch({
  executablePath: process.env.KAYAX_TEST_ELECTRON || join(project, "node_modules", "electron", "dist", "electron.exe"),
  args: [project], cwd: project,
  env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_FEED: feed, KAYAX_DESKTOP_SOURCE: source },
});
let pid;
try {
  await desktop.evaluate(() => {
    const childProcess = process.getBuiltinModule("node:child_process");
    const spawn = childProcess.spawn;
    childProcess.spawn = (...args) => {
      const child = spawn(...args);
      if (args[0].endsWith("\\OneForAllVideo.exe")) globalThis.testEditor = { child, startedAt: Date.now() };
      return child;
    };
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
  });
  const page = await desktop.firstWindow();
  await page.locator("#fr").click();
  await page.locator("#refresh .sync-text").filter({ hasText: "Catalogue hors ligne" }).waitFor();
  await page.locator("#library-tab").click();
  const open = page.locator('article[data-app="oneforallvideo"]').getByRole("button", { name: "Ouvrir", exact: true });
  await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
  const account = desktop.waitForEvent("window");
  await open.click();
  const login = await account;
  await login.getByRole("heading", { name: "Compte de test" }).waitFor();
  assert.equal(await desktop.evaluate(() => Boolean(globalThis.testEditor)), false);
  await login.close();
  verified = true;
  await page.evaluate(() => {
    window.videoCheck = [];
    window.kaya.progress(({ id, value }) => {
      if (id === "oneforallvideo") window.videoCheck.push(value);
    });
  });
  const openedAt = Date.now();
  await open.click();
  const deadline = Date.now() + 180_000;
  let title;
  while (!title && Date.now() < deadline) {
    const notice = page.locator("#notice[role=alert]");
    if (await notice.count()) throw new Error(await notice.innerText());
    pid ||= await desktop.evaluate(() => globalThis.testEditor?.child.pid);
    if (pid) title = await inspectEditor(pid, "if ($editor.MainWindowHandle -ne 0) { $editor.MainWindowTitle }");
    if (!title) await wait(250);
  }
  assert(title, "The full editor did not show a native window after a cold Store start.");
  const progress = await page.evaluate(() => window.videoCheck);
  assert.equal(progress[0], 0);
  assert(progress.some(value => value > 0 && value < 1));
  assert.equal(progress.at(-1), 1);
  const spawnedAt = await desktop.evaluate(() => globalThis.testEditor.startedAt);
  console.log(`Offline Store library: "${title}" visible after ${((Date.now() - openedAt) / 1000).toFixed(1)} seconds, ${((spawnedAt - openedAt) / 1000).toFixed(1)} before starting the editor process.`);
} finally {
  if (pid) await inspectEditor(pid, "[void]$editor.CloseMainWindow()").catch(() => {});
  await desktop.close();
}

const temp = await realpath(tmpdir());
const incomplete = await mkdtemp(join(temp, "kayax-video-shortcut-"));
let shortcut;
try {
  const packages = join(incomplete, "packages");
  await mkdir(packages);
  await copyFile(join(profile, "packages", "oneforallvideo.installed"), join(packages, "oneforallvideo.installed"));
  shortcut = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON || join(project, "node_modules", "electron", "dist", "electron.exe"),
    args: [project, "--open-agent=oneforallvideo"], cwd: project,
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: incomplete, KAYAX_DESKTOP_FEED: feed, KAYAX_DESKTOP_SOURCE: source },
  });
  const page = await shortcut.firstWindow();
  await page.getByRole("alert").filter({ hasText: /OneForAllVideo.*(endommagés|damaged)/ }).waitFor();
  console.log("Windows shortcut: the Store explains how to recover from a missing runtime.");
} finally {
  await shortcut?.close();
  access.closeAllConnections();
  access.close();
  if (dirname(incomplete) === temp) await rm(incomplete, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
}

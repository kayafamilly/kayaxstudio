// Installs, opens, focuses and removes the real VibeCodingStudio portable build through the Store UI.
// The catalog is signed with a throwaway key (tests/local-fixture.mjs): nothing touches kayaxstudio.com.
// Usage: npm run test:vibecodingstudio:windows
//   KAYAX_TEST_VIBECODINGSTUDIO_PORTABLE  portable folder with VibeCodingStudio.exe (default C:\VibeCodingStudio\release\win-unpacked)
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { _electron as electron } from "playwright-core";
import { fileDigest } from "../engine/voiceme-assets.mjs";
import { vibeCodingStudioAssetPath, vibeCodingStudioFiles } from "../engine/vibecodingstudio.mjs";
import { createFixture, packageFolder } from "./local-fixture.mjs";

assert.equal(process.platform, "win32");
const desktop = resolve(fileURLToPath(new URL("..", import.meta.url)));
const portable = resolve(process.env.KAYAX_TEST_VIBECODINGSTUDIO_PORTABLE || "C:/VibeCodingStudio/release/win-unpacked");
assert((await stat(join(portable, "VibeCodingStudio.exe"))).isFile(), "Build the VibeCodingStudio portable folder first.");

const powershell = join(process.env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const run = promisify(execFile);
const windowsEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "psmodulepath"));
async function inspectStudio(pid, command) {
  const script = `try { $app = [System.Diagnostics.Process]::GetProcessById(${pid}) } catch { exit 0 }
if ($app.ProcessName -eq 'VibeCodingStudio') { ${command} }`;
  const { stdout } = await run(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], { env: windowsEnv, windowsHide: true });
  return stdout.trim();
}

// The user's own sites must survive install, launch and removal.
const sites = join(process.env.LOCALAPPDATA, "VibeWebStudio");
const sitesBefore = await readdir(sites).catch(() => null);

const fixture = await createFixture();
const profile = await mkdtemp(join(tmpdir(), "kayax-studio-profile-"));
let store;
let pid;
const server = createServer();
try {
  // Package: the signed bundle lists every file of the portable build, the files are served from runtime/vibecodingstudio/.
  const stage = join(fixture.root, "vibecodingstudio-stage");
  await mkdir(stage, { recursive: true });
  await cp(join(desktop, "agents", "vibecodingstudio"), stage, { recursive: true });
  const files = Object.create(null);
  async function collect(relative = "") {
    for (const entry of await readdir(join(portable, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await collect(name);
      else files[name] = { size: (await stat(join(portable, name))).size, sha256: await fileDigest(join(portable, name)) };
    }
  }
  await collect();
  await writeFile(join(stage, "runtime.json"), JSON.stringify(files));
  const studio = await packageFolder(stage);
  const release = await fixture.release("release", [studio]);
  const bundle = JSON.parse(studio.raw);
  const runtime = vibeCodingStudioFiles(bundle);
  const total = Object.values(runtime).reduce((sum, file) => sum + file.size, 0);
  console.log(`Signed test package: VibeCodingStudio ${bundle.version}, ${Object.keys(runtime).length} files, ${(total / 1e6).toFixed(0)} MB.`);
  const assets = new Map(Object.entries(runtime).map(([name, file]) => ["/" + vibeCodingStudioAssetPath(bundle, name, file), join(portable, name)]));

  const accessRequests = [];
  server.on("request", async (request, response) => {
    if (request.url === "/api/desktop/access") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      accessRequests.push(JSON.parse(Buffer.concat(chunks)));
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ policy: 2, allowed: true }));
    }
    if (assets.has(request.url)) {
      response.setHeader("Content-Length", (await stat(assets.get(request.url))).size);
      return createReadStream(assets.get(request.url)).pipe(response);
    }
    if (/^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya)$/.test(request.url)) {
      return readFile(join(release, request.url)).then(body => response.end(body), () => response.writeHead(404).end());
    }
    response.writeHead(404).end();
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}`;

  store = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON || join(desktop, "node_modules", "electron", "dist", "electron.exe"),
    args: [fixture.shell], cwd: desktop,
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: url, KAYAX_DESKTOP_FEED: url + "/" },
    timeout: 25_000,
  });
  await store.evaluate(() => {
    const childProcess = process.getBuiltinModule("node:child_process");
    const spawn = childProcess.spawn;
    globalThis.studioSpawns = [];
    childProcess.spawn = (...args) => {
      const child = spawn(...args);
      if (args[0].endsWith("\\VibeCodingStudio.exe")) globalThis.studioSpawns.push({ pid: child.pid, args: args[1], env: args[2]?.env });
      return child;
    };
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
  });
  const page = await store.firstWindow();
  const tour = page.getByRole("dialog", { name: /^(Présentation de kayaXstudio Desktop|kayaXstudio Desktop introduction)$/ });
  await tour.waitFor();
  await tour.getByRole("button", { name: /^(Passer|Skip)$/ }).click();
  await page.getByRole("button", { name: "FR", exact: true }).click();

  // Install from the catalog card.
  const card = page.locator('[data-app="vibecodingstudio"]').first();
  await card.waitFor();
  const installStarted = Date.now();
  await card.getByRole("button", { name: "Installer", exact: true }).click();
  const open = card.getByRole("button", { name: "Ouvrir", exact: true });
  await Promise.race([open.waitFor({ timeout: 600_000 }), page.locator("#notice[role=alert]").waitFor({ timeout: 600_000 }).then(async () => {
    throw new Error(await page.locator("#notice").innerText());
  })]);
  console.log(`Installed through the Store in ${((Date.now() - installStarted) / 1000).toFixed(1)} s.`);
  const runtimes = join(profile, "runtimes", "vibecodingstudio");
  assert.equal((await readdir(runtimes)).length, 1);

  // Open: the Store checks access, verifies every file and starts the program with its own profile.
  const openedAt = Date.now();
  await open.click();
  let title;
  while (!title && Date.now() - openedAt < 120_000) {
    if (await page.locator("#notice[role=alert]").count()) throw new Error(await page.locator("#notice").innerText());
    pid ||= await store.evaluate(() => globalThis.studioSpawns[0]?.pid);
    if (pid) title = await inspectStudio(pid, "if ($app.MainWindowHandle -ne 0) { $app.MainWindowTitle }");
    if (!title) await wait(250);
  }
  assert(title, "VibeCodingStudio did not show a window.");
  const [spawned] = await store.evaluate(() => globalThis.studioSpawns.map(({ args, env }) => ({ args, flag: env.KAYAX_VIBECODINGSTUDIO, profile: env.KAYAX_VIBECODINGSTUDIO_PROFILE, language: env.KAYAX_LANGUAGE })));
  assert.equal(spawned.flag, "1");
  assert.equal(spawned.language, "fr", "VibeCodingStudio did not get the Store's language.");
  assert.deepEqual(spawned.args, [`--user-data-dir=${join(profile, "agent-profiles", "vibecodingstudio")}`]);
  assert.deepEqual(accessRequests.at(-1), { appId: "vibecodingstudio", action: "open" });
  console.log(`Opened: "${title}" after ${((Date.now() - openedAt) / 1000).toFixed(1)} s.`);

  // Open again: the running window comes back, no second program starts.
  await inspectStudio(pid, "Add-Type -Namespace W -Name U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h, int c);'; [void][W.U]::ShowWindow($app.MainWindowHandle, 6)");
  await wait(800);
  await open.click();
  await wait(2_000);
  assert.equal(await store.evaluate(() => globalThis.studioSpawns.length), 1, "A second VibeCodingStudio was started.");
  const restored = await inspectStudio(pid, "Add-Type -Namespace W -Name V -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr h);'; [W.V]::IsIconic($app.MainWindowHandle)");
  assert.equal(restored, "False", "Open did not bring the minimized window back.");
  console.log("Open again: the same window came back to the front.");

  // While it runs, the Store refuses to remove or replace it.
  assert.match(await page.evaluate(() => window.kaya.action("remove", "vibecodingstudio", "fr").then(() => "", error => String(error.message))), /APP_BUSY/);

  // Close VibeCodingStudio, then uninstall.
  await inspectStudio(pid, "[void]$app.CloseMainWindow()");
  const closing = Date.now();
  while (await inspectStudio(pid, "'running'") && Date.now() - closing < 30_000) await wait(250);
  assert.equal(await inspectStudio(pid, "'running'"), "", "VibeCodingStudio did not close.");
  pid = undefined;
  await wait(500);
  await page.evaluate(() => window.kaya.action("remove", "vibecodingstudio", "fr"));
  assert.equal(await lstat(runtimes).catch(error => error.code), "ENOENT");
  assert.deepEqual(await page.evaluate(() => window.kaya.action("installed")), []);
  const sitesAfter = new Set(await readdir(sites).catch(() => []));
  assert((sitesBefore ?? []).every(name => sitesAfter.has(name)), "The user's VibeWebStudio data changed.");
  console.log("Uninstalled: the program is gone, the user's sites are still there.");
} finally {
  if (pid) await inspectStudio(pid, "Stop-Process -Id $app.Id -Force").catch(() => {});
  await store?.close().catch(() => {});
  server.closeAllConnections?.();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 });
  await fixture.cleanup();
}

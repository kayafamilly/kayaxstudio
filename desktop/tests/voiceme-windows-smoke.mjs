import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { fileDigest, modelAssetPath, modelFiles, modelPaths, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { wavDuration } from "../engine/voiceme.mjs";

const project = fileURLToPath(new URL("..", import.meta.url));
const agent = join(project, "agents", "voiceme");
const manifest = JSON.parse(await readFile(join(agent, "manifest.json"), "utf8"));
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const folder = await mkdtemp(join(tmpdir(), "kayax-voiceme-windows-"));
const shell = join(folder, "shell");
const profile = join(folder, "profile");
const operations = [];
const downloads = [];
const servedAssets = new Map();
const fixture = process.env.KAYAX_VOICEME_TEST_MODEL_DIR || process.env.KAYAX_VOICEME_TEST_PRESET;
const cloneReference = process.env.KAYAX_VOICEME_TEST_REFERENCE_WAV;
const archive = process.env.KAYAX_VOICEME_TEST_RUNTIME_ZIP;
let rejectFirstDownload = true;
let trialOpened = false;
const unavailable = Object.fromEntries(Object.entries(modelFiles).map(([name, size]) => [name, { size, sha256: "0".repeat(64) }]));
const models = { fr: { ...unavailable }, en: unavailable };
if (fixture) {
  if (!archive) throw new Error("Set KAYAX_VOICEME_TEST_RUNTIME_ZIP to the official Pocket TTS archive.");
  for (const name of Object.keys(modelFiles)) {
    const file = join(fixture, name);
    const descriptor = { size: (await stat(file)).size, sha256: await fileDigest(file) };
    models.fr[name] = descriptor;
    servedAssets.set("/" + modelAssetPath(name, descriptor), file);
  }
  servedAssets.set("/" + modelAssetPath(runtimeArchive.name, runtimeArchive), archive);
}
const files = Object.fromEntries(await Promise.all(["index.html", "agent.css", "agent.js", "geist.woff2"].map(async (file) => [
  file, (await readFile(file === "geist.woff2" ? join(project, "ui", "assets", file) : join(agent, file))).toString("base64"),
])));
files["models.json"] = Buffer.from(JSON.stringify(models)).toString("base64");
const bundle = Buffer.from(JSON.stringify({ format: 1, ...manifest, files }));
const item = {
  ...manifest, bytes: bundle.length, sha256: createHash("sha256").update(bundle).digest("hex"),
  package: `packages/voiceme-${manifest.version}.kaya`,
};
const payload = Buffer.from(JSON.stringify({ format: 1, apps: [item] }));
const catalog = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
const server = createServer(async (request, response) => {
  if (request.url === "/catalog.json") return response.end(catalog);
  if (request.url === "/" + item.package) return response.end(bundle);
  if (request.url === "/fr/account?mode=login&from=voiceme") {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.setHeader("set-cookie", "test_account=verified; Path=/; HttpOnly");
    return response.end('<a href="/fr/account/settings?desktop=return">Revenir à VoiceMe</a>');
  }
  if (request.url.startsWith("/models/voiceme/")) {
    downloads.push({ path: request.url, authenticated: Boolean(request.headers.authorization) });
    if (rejectFirstDownload) {
      rejectFirstDownload = false;
      return response.writeHead(503).end();
    }
    const file = servedAssets.get(request.url);
    if (file) return createReadStream(file).pipe(response);
    return response.destroy();
  }
  if (request.url === "/api/desktop/access") {
    const parts = [];
    for await (const chunk of request) parts.push(chunk);
    const operation = JSON.parse(Buffer.concat(parts).toString());
    operations.push(operation);
    response.setHeader("content-type", "application/json");
    if (operation.action === "open" && !request.headers.cookie?.includes("test_account=verified")) {
      if (trialOpened) return response.writeHead(403).end('{"error":"ACCOUNT_REQUIRED"}');
      trialOpened = true;
    }
    return response.end('{"allowed":true}');
  }
  response.writeHead(404).end();
});
let desktop;
try {
  await mkdir(join(shell, "trust"), { recursive: true });
  await Promise.all([
    ...["engine", "ui", "package.json"].map((file) => cp(join(project, file), join(shell, file), { recursive: true })),
    writeFile(join(shell, "trust", "public.pem"), publicKey.export({ type: "spki", format: "pem" })),
  ]);
  if (fixture && !cloneReference) {
    // Use Kyutai's public preset for WAV rendering, or supply a consenting speaker and official cloning weights.
    const model = modelPaths(join(profile, "voiceme"), "fr");
    await mkdir(model.directory, { recursive: true });
    await cp(join(fixture, "voice.safetensors"), model.profile);
  }
  const abandonedJob = join(profile, "voiceme", "job-Ab123X");
  const keep = join(profile, "voiceme", "job-not-temporary");
  await Promise.all([mkdir(abandonedJob, { recursive: true }), mkdir(keep, { recursive: true })]);
  await writeFile(join(abandonedJob, "reference.wav"), "interrupted recording");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  desktop = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON,
    args: [shell, "--use-fake-device-for-media-stream"],
    cwd: project,
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: url, KAYAX_DESKTOP_FEED: url + "/", KAYAX_VOICEME_DRAFTS: "0" },
    timeout: 25_000,
  });
  const store = await desktop.firstWindow();
  await store.getByRole("button", { name: "FR", exact: true }).click();
  await assert.rejects(stat(abandonedJob), { code: "ENOENT" });
  assert.ok((await stat(keep)).isDirectory());
  await store.getByRole("button", { name: "VoiceMe", exact: true }).waitFor();
  assert.equal(await store.evaluate(() => Boolean(window.voiceMe)), false);
  const install = store.getByRole("button", { name: "Installer", exact: true });
  const open = store.getByRole("button", { name: "Ouvrir", exact: true });
  await install.click();
  await store.getByText("Le modèle de VoiceMe n’a pas pu être installé.", { exact: false }).waitFor();
  assert.deepEqual(operations.map(({ action }) => action), ["check"]);
  assert.equal(await open.count(), 0);
  console.log("The failed download leaves VoiceMe uninstalled and does not reserve the guest trial.");
  if (fixture) {
    await install.click();
    await open.waitFor({ timeout: 90_000 });
    const opened = desktop.waitForEvent("window");
    await open.click();
    const page = await opened;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.getByRole("heading", { name: "VoiceMe", exact: true }).waitFor();
    assert.equal(await page.locator("#draft-form").isHidden(), true);
    assert.equal(await page.locator('input[type="password"]').count(), 0);
    assert.equal(await page.evaluate(() => Boolean(window.kayaAgent)), false);
    if (cloneReference) {
      await page.locator("#consent").check();
      await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
      await page.getByRole("button", { name: "Arrêter l’enregistrement", exact: true }).click();
      await page.getByText("Utilisez un enregistrement lisible de 10 à 30 secondes où votre voix est audible.", { exact: true }).waitFor();
      await page.evaluate(() => {
        const prototype = OfflineAudioContext.prototype;
        const decode = prototype.decodeAudioData;
        prototype.decodeAudioData = function (bytes) {
          prototype.decodeAudioData = decode;
          return new Promise((resolve, reject) => {
            window.finishTestDecode = () => decode.call(this, bytes).then(resolve, reject);
          });
        };
      });
      await page.locator("#file").setInputFiles(cloneReference);
      await page.waitForFunction(() => typeof window.finishTestDecode === "function");
      await page.locator("#cancel").click();
      await page.evaluate(() => { void window.finishTestDecode(); });
      await page.getByText("Opération annulée.", { exact: true }).waitFor({ timeout: 10_000 });
      assert.equal((await stat(modelPaths(join(profile, "voiceme"), "fr").profile).catch(() => null)), null);
      await page.locator("#file").setInputFiles(cloneReference);
    }
    const audioFile = join(folder, "export.custom");
    const existingFile = audioFile + ".wav";
    await writeFile(existingFile, "existing export");
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, audioFile);
    await page.getByText("Votre voix est prête").waitFor({ timeout: 90_000 });
    await page.locator("#text").fill("Bonjour. Cette démonstration vérifie que VoiceMe peut générer et enregistrer une phrase en français.");
    await page.locator("#generate").click();
    await page.locator("#result").waitFor({ timeout: 150_000 });
    await page.locator("#save").click();
    await page.getByText("WAV enregistré.").waitFor();
    const wav = await readFile(audioFile);
    assert.equal(await readFile(existingFile, "utf8"), "existing export");
    assert.ok(wavDuration(wav) > 2);
    console.log(`WAV export: ${wavDuration(wav).toFixed(1)} seconds, ${wav.length} bytes`);
    await page.locator("#language").selectOption("en");
    await page.getByRole("button", { name: "Télécharger le modèle" }).waitFor();
    await page.getByRole("button", { name: "Télécharger le modèle" }).click();
    await page.getByText("Le téléchargement a échoué. Vérifiez votre connexion, puis réessayez.").waitFor();
    assert.equal(downloads.length, 6);
    assert.deepEqual(errors, []);
    assert.deepEqual(operations.map(({ appId, action }) => [appId, action]), [
      ["voiceme", "check"], ["voiceme", "check"], ["voiceme", "reserve"], ["voiceme", "open"],
    ]);
    await page.close();
    const accountOpened = desktop.waitForEvent("window");
    await open.click();
    const account = await accountOpened;
    await account.waitForURL(/from=voiceme$/);
    const accountWindow = await desktop.browserWindow(account);
    const accountId = await accountWindow.evaluate((window) => window.id);
    await account.getByRole("link", { name: "Revenir à VoiceMe" }).waitFor();
    await account.evaluate(() => {
      setTimeout(() => window.location.replace("/fr/account/settings?desktop=return"), 0);
    });
    const deadline = Date.now() + 6000;
    while (await desktop.evaluate(({ BrowserWindow }, id) => Boolean(BrowserWindow.fromId(id)), accountId)) {
      if (Date.now() > deadline) throw new Error("The VoiceMe account window did not close on return: " + account.url());
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    const returned = desktop.waitForEvent("window");
    await open.click();
    await (await returned).getByRole("heading", { name: "VoiceMe", exact: true }).waitFor();
    console.log("VoiceMe signed installation, local runtime, and WAV export passed on Windows.");
  }
  assert.ok(downloads.length);
  assert.ok(downloads.every((download) => !download.authenticated));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await desktop?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(folder, { force: true, recursive: true, maxRetries: 10, retryDelay: 250 });
}

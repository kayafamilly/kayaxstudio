import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { fileDigest, modelAssetPath, modelFiles, modelPaths, qualityFiles, runtimeArchive, voiceQualityPaths } from "../engine/voiceme-assets.mjs";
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
// Windows profiles on slower volumes can take longer to write the model and verification tools.
const installationTimeout = 240_000;
const cloneReference = process.env.KAYAX_VOICEME_TEST_REFERENCE_WAV;
const archive = process.env.KAYAX_VOICEME_TEST_RUNTIME_ZIP;
const quality = process.env.KAYAX_VOICEME_QUALITY_DIR || join(project, ".local", "voiceme-quality");
let rejectFirstDownload = true;
let trialConsumed = false;
let accountConnected = false;
let pausedAccess;
function pauseAccess(action) {
  let arrived, release;
  const started = new Promise((resolve) => { arrived = resolve; });
  const wait = new Promise((resolve) => { release = resolve; });
  pausedAccess = { action, arrived, wait };
  return {
    async waitForRequest(timeout) {
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Expected desktop access request: " + action)), timeout);
      });
      try { await Promise.race([started, deadline]); } finally { clearTimeout(timer); }
    },
    release,
  };
}
const unavailable = Object.fromEntries(Object.entries(modelFiles).map(([name, size]) => [name, { size, sha256: "0".repeat(64) }]));
const models = {
  fr: { ...unavailable }, en: unavailable,
  quality: Object.fromEntries(Object.keys(qualityFiles).map((name) => [name, { size: 1, sha256: "0".repeat(64) }])),
};
if (fixture) {
  if (!archive) throw new Error("Set KAYAX_VOICEME_TEST_RUNTIME_ZIP to the official Pocket TTS archive.");
  for (const name of Object.keys(modelFiles)) {
    const file = join(fixture, name);
    const descriptor = { size: (await stat(file)).size, sha256: await fileDigest(file) };
    models.fr[name] = descriptor;
    servedAssets.set("/" + modelAssetPath(name, descriptor), file);
  }
  servedAssets.set("/" + modelAssetPath(runtimeArchive.name, runtimeArchive), archive);
  for (const name of Object.keys(qualityFiles)) {
    const file = join(quality, name);
    const descriptor = { size: (await stat(file)).size, sha256: await fileDigest(file) };
    models.quality[name] = descriptor;
    servedAssets.set("/" + modelAssetPath(name, descriptor), file);
  }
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
function signedCatalog(item) {
  const payload = Buffer.from(JSON.stringify({ format: 1, apps: [item] }));
  return JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
}
const catalog = signedCatalog(item);
const server = createServer(async (request, response) => {
  if (request.url === "/catalog.json") return response.end(catalog);
  if (request.url === "/" + item.package) return response.end(bundle);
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
    assert.match(request.headers["x-kayax-desktop-device"], /^[a-f0-9]{64}$/);
    if (pausedAccess?.action === operation.action) {
      const gate = pausedAccess;
      pausedAccess = undefined;
      gate.arrived();
      await gate.wait;
    }
    if (trialConsumed && !accountConnected) return response.writeHead(403, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "ACCOUNT_REQUIRED", policy: 2 }));
    if (operation.action === "consume") trialConsumed = true;
    return response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ allowed: true, policy: 2 }));
  }
  if (request.url.startsWith("/fr/account?")) {
    accountConnected = true;
    return response.writeHead(200, { "Content-Type": "text/html" }).end('<h1>Compte de test</h1><a href="/fr/account?desktop=return">Continuer</a>');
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
  const install = store.locator("article[data-app=voiceme]").getByRole("button", { name: "Installer", exact: true });
  const open = store.locator("article[data-app=voiceme]").getByRole("button", { name: "Ouvrir", exact: true });
  await install.click();
  await store.getByText("Le modèle de VoiceMe n’a pas pu être installé.", { exact: false }).waitFor();
  assert.deepEqual(operations, []);
  assert.equal(await open.count(), 0);
  console.log("The failed download leaves VoiceMe uninstalled and does not reserve the guest trial.");
  if (fixture) {
    await install.click();
    await open.waitFor({ timeout: installationTimeout });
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
    await page.locator("#text").fill("Bonjour. Cette démonstration vérifie que VoiceMe génère une phrase en français. Plusieurs phrases servent ensuite à vérifier le remplacement d’une voix locale. La première voix doit rester intacte tant que le nouveau profil ne peut pas être créé.");
    const preflight = pauseAccess("check");
    try {
      await page.locator("#generate").click();
      await preflight.waitForRequest(30_000);
      await page.locator("#cancel").click();
      await page.getByText("Opération annulée.", { exact: true }).waitFor({ timeout: 5000 });
      assert.equal(trialConsumed, false);
      assert.equal(await page.locator("#result").isHidden(), true);
    } finally { preflight.release(); }
    const commit = pauseAccess("consume");
    try {
      await page.locator("#generate").click();
      await page.getByText("Génération…", { exact: true }).waitFor();
      await page.locator("#generation-animation").waitFor();
      await page.locator("#cancel").waitFor({ state: "hidden", timeout: 150_000 });
      await commit.waitForRequest(30_000);
      await page.evaluate(() => window.voiceMe.invoke("cancel"));
    } finally { commit.release(); }
    await page.locator("#result").waitFor({ timeout: 150_000 });
    assert.equal(await page.locator("#audio").evaluate((element) => element.controlsList.contains("nodownload")), true);
    assert.equal(await page.locator("#generation-animation").isHidden(), true);
    await page.getByRole("button", { name: "Télécharger", exact: true }).click();
    await page.getByText("WAV enregistré.").waitFor();
    const wav = await readFile(audioFile);
    assert.equal(await readFile(existingFile, "utf8"), "existing export");
    assert.ok(wavDuration(wav) > 2);
    await desktop.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true }); });
    await page.getByRole("button", { name: "Télécharger", exact: true }).click();
    await page.getByRole("button", { name: "Télécharger", exact: true }).waitFor();
    assert.deepEqual(await readFile(audioFile), wav);
    const voicePaths = modelPaths(join(profile, "voiceme"), "fr");
    const beforeReplacement = await fileDigest(voicePaths.profile);
    await page.locator("#consent").check();
    page.once("dialog", async (confirm) => {
      assert.match(confirm.message(), /voix française/);
      await confirm.dismiss();
    });
    await page.getByRole("button", { name: "Réenregistrer ma voix" }).click();
    assert.equal(await page.locator("#recording").isHidden(), true);
    await page.locator("#file").setInputFiles({ name: "unreadable.wav", mimeType: "audio/wav", buffer: Buffer.from("invalid WAV") });
    await page.getByText("Utilisez un enregistrement lisible de 10 à 30 secondes où votre voix est audible.").waitFor();
    assert.equal(await fileDigest(voicePaths.profile), beforeReplacement);
    page.once("dialog", confirm => confirm.accept());
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Remplacer depuis un fichier" }).click();
    await (await chooser).setFiles({ name: "synthetic-reference.wav", mimeType: "audio/wav", buffer: wav });
    await page.getByText("Voix française mise à jour").waitFor({ timeout: 180_000 });
    assert.notEqual(await fileDigest(voicePaths.profile), beforeReplacement);
    console.log("Cancelled and failed French replacement preserve the old voice. A successful replacement updates it.");
    console.log(`WAV export: ${wavDuration(wav).toFixed(1)} seconds, ${wav.length} bytes`);
    await page.locator("#language").selectOption("en");
    await page.getByRole("button", { name: "Télécharger le modèle" }).waitFor();
    await page.getByRole("button", { name: "Télécharger le modèle" }).click();
    await page.getByText("Le téléchargement a échoué. Vérifiez votre connexion, puis réessayez.").waitFor();
    assert.equal(downloads.length, 6 + Object.keys(qualityFiles).length);
    assert.deepEqual(errors, []);
    assert.deepEqual(operations, ["open", "check", "check", "consume"].map(action => ({ appId: "voiceme", action })));
    await page.locator("#language").selectOption("fr");
    await page.getByText("Votre voix est prête").waitFor();
    await desktop.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (_parent, options) => { globalThis.qaGate = options; return { response: options.cancelId }; };
    });
    await page.locator("#generate").click();
    await page.getByText("Votre essai est terminé.", { exact: false }).waitFor();
    assert.equal(desktop.windows().length, 2);
    assert.deepEqual(await desktop.evaluate(() => globalThis.qaGate.buttons), ["Se connecter", "Créer un compte", "Annuler"]);
    await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
    const account = desktop.waitForEvent("window");
    await page.locator("#generate").click();
    const login = await account;
    await login.getByRole("heading", { name: "Compte de test" }).waitFor();
    await login.getByRole("link", { name: "Continuer" }).click();
    await page.locator("#text").fill("Le compte de test permet la synthèse locale sans clé.");
    await page.locator("#generate").click();
    await page.waitForFunction(() => !document.querySelector("#result").hidden && !document.querySelector("#generate").disabled, { timeout: 150_000 });
    assert.deepEqual(operations.map(operation => operation.action), ["open", "check", "check", "consume", "check", "check", "check", "consume"]);
    await page.close();
    await store.locator("#library-tab").click();
    const voiceCard = store.locator("article[data-app=voiceme]");
    async function uninstall(deleteVoice) {
      await voiceCard.getByRole("button", { name: "Désinstaller", exact: true }).click();
      const confirm = store.getByRole("dialog");
      if (deleteVoice) await confirm.getByRole("checkbox").check();
      await confirm.getByRole("button", { name: "Désinstaller", exact: true }).click();
      await store.getByText("Votre bibliothèque est vide", { exact: true }).waitFor();
      await assert.rejects(stat(voicePaths.weights), { code: "ENOENT" });
      await assert.rejects(stat(voicePaths.executable), { code: "ENOENT" });
      await assert.rejects(stat(voiceQualityPaths(join(profile, "voiceme"), models).verifier), { code: "ENOENT" });
      assert.ok(wavDuration(await readFile(audioFile)) > 2);
    }
    await uninstall(false);
    const preservedVoice = await fileDigest(voicePaths.profile);
    const previousVersion = "1.0.1";
    const previousFiles = { ...files, "models.json": Buffer.from(JSON.stringify({ fr: models.fr, en: models.en })).toString("base64") };
    const previousBundle = Buffer.from(JSON.stringify({ format: 1, ...manifest, version: previousVersion, files: previousFiles }));
    const previousItem = { ...item, version: previousVersion, minEngineVersion: "1.7.7", bytes: previousBundle.length,
      sha256: createHash("sha256").update(previousBundle).digest("hex"), package: `packages/voiceme-${previousVersion}.kaya` };
    await writeFile(join(profile, "packages", "voiceme.installed"), JSON.stringify({
      bundle: previousBundle.toString("base64"), catalog: Buffer.from(signedCatalog(previousItem)).toString("base64"),
    }));
    await store.reload();
    await store.locator("#library-tab").click();
    const upgrade = voiceCard.getByRole("button", { name: "Mettre à jour", exact: true });
    await upgrade.click();
    await voiceCard.locator('[data-control="update"]').waitFor({ state: "detached", timeout: installationTimeout });
    const updated = JSON.parse(await readFile(join(profile, "packages", "voiceme.installed"), "utf8"));
    assert.equal(JSON.parse(Buffer.from(updated.bundle, "base64")).version, manifest.version);
    assert.equal(await fileDigest(voicePaths.profile), preservedVoice);
    console.log("Updating the legacy VoiceMe package preserves the enrolled voice.");
    await uninstall(true);
    await assert.rejects(stat(voicePaths.profile), { code: "ENOENT" });
    console.log("VoiceMe uninstall preserves the voice by default, removes models, and honors explicit deletion.");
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

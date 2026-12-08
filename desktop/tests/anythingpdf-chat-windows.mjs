import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import electronPath from "electron";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { readFileModules, fileModulePath } from "../engine/anythingpdf/modules.mjs";

const project = fileURLToPath(new URL("..", import.meta.url));
const root = await mkdtemp(join(process.env.ANYTHINGPDF_QA_ROOT || tmpdir(), "anythingpdf-chat-"));
const stage = resolve(process.env.ANYTHINGPDF_QA_STAGE || join(project, ".local", "vibepdf-1.1.0"));
const shell = join(root, "shell");
const exportFolder = join(root, "export");
const input = join(root, "sample.csv");
await mkdir(exportFolder);
await writeFile(input, "Nom,Total\nAtelier,42\n");
await mkdir(join(shell, "trust"), { recursive: true });
await Promise.all(["engine", "ui", "package.json"].map(name => cp(join(project, name), join(shell, name), { recursive: true })));

async function files(dir, parent = "") {
  const collected = {};
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = parent + entry.name;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) Object.assign(collected, await files(path, name + "/"));
    else if (name !== "manifest.json") collected[name] = (await readFile(path)).toString("base64");
  }
  return collected;
}

const manifest = JSON.parse(await readFile(join(stage, "manifest.json"), "utf8"));
const { id, version, entry, permissions, network } = manifest;
const packagedFiles = await files(stage);
const bundle = Buffer.from(JSON.stringify({ format: 1, id, version, entry, permissions, network, files: packagedFiles }));
const modules = readFileModules({ files: packagedFiles });
const archives = process.env.ANYTHINGPDF_RUNTIME_ARCHIVES;
assert.ok(!modules || archives, "Configure ANYTHINGPDF_RUNTIME_ARCHIVES to serve the runtime archives from a release build");
const moduleRoutes = new Map(Object.entries(modules ?? {}).map(([name, file]) => ["/" + fileModulePath(name, file), { name, file }]));
const downloads = [];
const item = { ...manifest, package: `packages/${id}-${version}.kaya`, bytes: bundle.length, sha256: createHash("sha256").update(bundle).digest("hex") };
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
await writeFile(join(shell, "trust", "public.pem"), publicKey.export({ type: "spki", format: "pem" }));
const payload = Buffer.from(JSON.stringify({ format: 1, apps: [item] }));
const catalog = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
const seen = [];
let accountChecks = 0;
const server = createServer(async (request, response) => {
  if (request.url === "/catalog.json") return response.end(catalog);
  if (request.url === "/" + item.package) return response.end(bundle);
  const runtime = moduleRoutes.get(request.url);
  if (runtime) {
    downloads.push(runtime.name);
    const archive = createReadStream(join(archives, runtime.name + ".zip"));
    archive.on("error", () => response.destroy());
    response.setHeader("Content-Length", runtime.file.size);
    archive.pipe(response);
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
  const reply = (data, status = 200) => {
    response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  };
  if (request.url === "/api/desktop/access") {
    accountChecks++;
    return reply({ allowed: true, policy: 2 });
  }
  if (request.url === "/api/vibepdf/session") return reply(request.method === "GET"
    ? { signedIn: true, keyConnected: true, localMode: true, trialAvailable: false }
    : { sessionId: "12345678-1234-4234-8234-123456789abc", expires: Date.now() + 180_000, personal: true });
  if (request.url === "/api/vibepdf/files") {
    seen.push(body);
    if (body.prompt === "Déverrouille le PDF protégé") {
      return reply({ action: "execute", message: "Déverrouiller le PDF précédent.", steps: [
        { operation: "pdf_unlock", inputs: ["$previous"], options: {} },
      ] });
    }
    if (body.selected[0]?.name.endsWith(".pdf")) {
      return reply({ action: "editor", message: "Ouvrir le PDF sélectionné.", editorFileId: body.selected[0].id, steps: [] });
    }
    if (body.selected[0]?.name === "atelier-office.md") {
      return reply({ action: "execute", message: "Produire le PDF.", steps: [
        { operation: "office_convert", inputs: [body.selected[0].id], options: { format: "pdf" } },
      ] });
    }
    if (process.env.ANYTHINGPDF_QA_LIVE === "1") {
      try {
        const { proposeFileWork } = await import("../../app_store/vibepdf/file-planner.ts");
        const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_Fallback].filter(Boolean);
        if (!keys.length) throw new Error("Missing QA provider credentials");
        return reply(await proposeFileWork(body, keys, Date.now() + 40_000, undefined, new AbortController().signal));
      } catch (error) {
        console.error(error.message);
        return reply({ error: "SERVICE_UNAVAILABLE" }, 503);
      }
    }
    return reply({
      action: "execute",
      message: body.locale === "fr" ? "Convertir la pièce jointe en Excel." : "Convert the attachment to Excel.",
      steps: [{ operation: "data_convert", inputs: [body.selected[0].id], options: { format: "xlsx" } }],
    });
  }
  if (request.url === "/api/vibepdf/agent") return reply({
    message: "Page numbering", operations: [{ type: "number_pages" }],
  });
  return reply({ error: "NOT_FOUND" }, 404);
});
await new Promise(ready => server.listen(0, "127.0.0.1", ready));
const origin = `http://127.0.0.1:${server.address().port}`;
let application;
try {
  application = await electron.launch({
    executablePath: electronPath, args: [shell], cwd: dirname(shell),
    env: { ...process.env, KAYAX_DESKTOP_PREVIEW: "true", KAYAX_DESKTOP_PROFILE: join(root, "profile"),
      KAYAX_DESKTOP_FEED: origin, KAYAX_DESKTOP_SOURCE: origin, KAYAX_VIBEPDF_PRIVATE_CHAT: "1" },
  });
  await application.evaluate(({ dialog }, destination) => {
    dialog.showOpenDialog = async (_window, options) => ({
      canceled: false, filePaths: [options.properties.includes("multiSelections") ? destination.input : destination.output],
    });
    dialog.showMessageBox = async () => { throw new Error("AnythingFile must prepare its engines without an installation dialog"); };
  }, { input, output: exportFolder });
  const store = await application.firstWindow();
  await store.waitForFunction(async () => (await window.kaya.action("catalog")).apps.some(app => app.id === "vibepdf"));
  const installed = await store.evaluate(() => window.kaya.action("install", "vibepdf", "fr"));
  assert.equal(installed.error, undefined);
  const pdfP = application.waitForEvent("window", { timeout: 65_000 });
  await Promise.all([pdfP, store.evaluate(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const opened = await window.kaya.action("open", "vibepdf", "fr");
        if (opened?.error) throw new Error(opened.error);
        return;
      } catch (error) {
        if (attempt === 2 || !String(error).includes("ACCESS_UNAVAILABLE")) throw error;
      }
    }
  })]);
  assert.ok(accountChecks > 0, "The Store must check account access before opening AnythingFile");
  const pdf = await pdfP;
  pdf.setDefaultTimeout(20_000);
  const field = pdf.getByRole("textbox", { name: "Votre demande à AnythingFile" });
  const guide = pdf.getByRole("dialog");
  await guide.getByRole("heading", { name: "Ajoutez vos fichiers" }).waitFor();
  await pdf.screenshot({ path: join(root, "anythingpdf-guide.png"), animations: "disabled" });
  await guide.getByRole("button", { name: "Suivant", exact: true }).click();
  await guide.getByRole("heading", { name: "Dites ce que vous voulez" }).waitFor();
  await guide.getByRole("button", { name: "Voir toutes les capacités" }).click();
  await guide.getByRole("searchbox").fill("factur-x");
  await guide.getByText("Valider une facture Factur-X", { exact: true }).waitFor();
  await guide.getByRole("button", { name: "Revoir la visite" }).click();
  await guide.getByRole("button", { name: "Mettre cet exemple dans le chat" }).click();
  assert.equal(await field.inputValue(), "Convertis ces photos en un PDF A4.");
  await pdf.waitForFunction(() => window.vibePdf.files.invoke("guide-status"));
  await pdf.getByRole("button", { name: "Guide et capacités" }).click();
  await guide.getByRole("heading", { name: "Toutes les capacités" }).waitFor();
  await pdf.screenshot({ path: join(root, "anythingpdf-capabilities.png"), animations: "disabled" });
  await pdf.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  console.log("PASS: first-use guide, catalog search, prompt example, replay, Escape and saved completion.");
  if (process.env.ANYTHINGPDF_QA_GUIDE_ONLY !== "1") {
  await field.fill("Convertis ce CSV en fichier Excel XLSX");
  // The first submit opens the native picker and keeps the actual draft.
  await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
  await pdf.getByText("sample.csv", { exact: true }).waitFor();
  assert.equal(await field.inputValue(), "Convertis ce CSV en fichier Excel XLSX");
  await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
  await pdf.getByRole("button", { name: "Exécuter", exact: true }).click({ timeout: 65_000 });
  await pdf.getByRole("button", { name: "sample.xlsx", exact: true }).waitFor({ timeout: modules ? 20 * 60_000 : 180_000 });
  await pdf.getByRole("button", { name: "Exporter le résultat" }).click();
  await pdf.getByText(/Fichiers exportés/).waitFor();
  const [directory] = await readdir(exportFolder);
  const result = await readFile(join(exportFolder, directory, "sample.xlsx"));
  assert.equal(result.subarray(0, 2).toString(), "PK");
  assert.ok(seen[0].selected[0].name === "sample.csv");
  assert.equal(JSON.stringify(seen[0]).includes(root), false);
  assert.equal(JSON.stringify(seen[0]).includes("Atelier"), false);
  console.log("PASS: desktop chat produced and exported a verified XLSX.");

  const revisedCsv = "Nom,Total\nAtelier révisé,142\n";
  await writeFile(input, revisedCsv);
  await pdf.getByRole("button", { name: "Joindre des fichiers" }).click();
  await pdf.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Votre demande à AnythingFile");
  await field.fill("Convertis la version actualisée du CSV en Excel");
  const revisedRequest = pdf.waitForResponse(response => response.url().endsWith("/api/vibepdf/files"));
  await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
  await revisedRequest;
  assert.equal(seen.at(-1).selected.length, 1);
  assert.equal(seen.at(-1).selected[0].bytes, Buffer.byteLength(revisedCsv));
  assert.notEqual(seen.at(-1).selected[0].id, seen[0].selected[0].id);
  await pdf.getByRole("form", { name: "Convertir la pièce jointe en Excel.", exact: true })
    .getByRole("button", { name: "Annuler", exact: true }).click();
  await pdf.getByRole("button", { name: "Retirer sample.csv" }).click();
  if (modules) {
    const officeFile = join(root, "atelier-office.md");
    await writeFile(officeFile, "# Atelier Rivage\n\nRéférence 18427.\n\n| Article | Prix |\n| --- | ---: |\n| Papier | 125 |\n");
    await application.evaluate(({ dialog }, destination) => {
      dialog.showOpenDialog = async (_window, options) => ({ canceled: false,
        filePaths: [options.properties.includes("multiSelections") ? destination.input : destination.output] });
    }, { input: officeFile, output: exportFolder });
    await pdf.getByRole("button", { name: "Joindre des fichiers" }).click();
    await pdf.getByText("atelier-office.md", { exact: true }).waitFor();
    await field.fill("Convertis ce document en PDF");
    await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
    await pdf.getByRole("button", { name: "Exécuter", exact: true }).click();
    await pdf.getByRole("button", { name: "atelier-office.pdf", exact: true }).waitFor({ timeout: 20 * 60_000 });
    await pdf.getByRole("button", { name: "Exporter le résultat" }).last().click();
    await pdf.waitForFunction(() => (document.body.innerText.match(/Fichiers exportés\./g)?.length ?? 0) === 2);
    const outputPath = (await readdir(exportFolder)).find(path => path !== directory);
    const officeResult = await readFile(join(exportFolder, outputPath, "atelier-office.pdf"));
    assert.equal((await PDFDocument.load(officeResult)).getPageCount(), 1);
    assert.equal(JSON.stringify(seen.at(-1)).includes("18427"), false);
    await pdf.screenshot({ path: join(root, "anythingpdf-office-chat.png") });
    const openWindows = application.windows().length;
    await pdf.getByRole("button", { name: "atelier-office.pdf", exact: true }).click();
    const closeConverted = pdf.getByRole("button", { name: "Fermer le document" });
    await closeConverted.waitFor();
    assert.equal(application.windows().length, openWindows, "The exported PDF opens in the existing editor window");
    await closeConverted.click();
    await pdf.getByRole("button", { name: "Retirer atelier-office.md" }).click();
    console.log("PASS: a clean Windows profile downloaded the signed Office engine automatically and exported its PDF from the chat.");
  }

  const original = await PDFDocument.create();
  const page = original.addPage();
  page.drawText("Any local PDF", { x: 72, y: 730, font: await original.embedFont(StandardFonts.Helvetica) });
  const fixture = join(root, "fixture.pdf");
  await writeFile(fixture, await original.save());
  await application.evaluate(({ dialog }, inputFile) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [inputFile] });
  }, fixture);
  await pdf.getByRole("button", { name: "Joindre des fichiers" }).click();
  await pdf.getByText("fixture.pdf", { exact: true }).waitFor();
  await field.fill("Numérote toutes les pages de la pièce jointe PDF");
  await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
  await pdf.getByRole("button", { name: "Appliquer", exact: true }).click();
  await pdf.getByText(/1 étape\(s\) dans l’historique/).waitFor();
  await pdf.getByRole("button", { name: "Fermer le document" }).waitFor();
  const attachedPdf = pdf.getByRole("button", { name: "Retirer fixture.pdf" });
  if (await attachedPdf.count()) await attachedPdf.click();
  await pdf.getByText("Outils manuels pour les fichiers", { exact: true }).click();
  await pdf.getByLabel("Action", { exact: true }).selectOption("pdf_numbers");
  await pdf.getByRole("button", { name: "Préparer", exact: true }).click();
  await pdf.getByRole("button", { name: "Exécuter", exact: true }).click();
  await pdf.getByRole("button", { name: "fixture-numbers.pdf", exact: true }).waitFor({ timeout: 180_000 });
  await pdf.getByLabel("Action", { exact: true }).selectOption("pdf_protect");
  await pdf.getByRole("button", { name: "Préparer", exact: true }).click();
  const password = pdf.getByLabel(/Mot de passe du PDF/);
  await password.fill("fixture local password");
  await pdf.getByRole("button", { name: "Exécuter", exact: true }).click();
  await pdf.getByRole("button", { name: "fixture-protect.pdf", exact: true }).waitFor();
  await field.fill("Déverrouille le PDF protégé");
  await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
  await password.fill("wrong local password");
  await pdf.getByRole("button", { name: "Exécuter", exact: true }).click();
  await pdf.getByRole("button", { name: "Reprendre les échecs", exact: true }).click();
  await password.fill("fixture local password");
  await pdf.getByRole("button", { name: "Exécuter", exact: true }).click();
  await pdf.getByRole("button", { name: "fixture-protect-unlock.pdf", exact: true }).waitFor();
  assert.ok(seen.every(request => !JSON.stringify(request).includes("local password")));
  console.log("PASS: reattaching a changed file replaces its old revision and the password retry stays local.");
  if (modules) assert.deepEqual(downloads, ["documents", "office"], "The signed engines are downloaded once as needed by the chat");
  await pdf.screenshot({ path: join(root, "anythingpdf-chat.png") });
  console.log("PASS: Windows Store, empty chat, attachments, prompt preservation, planner, XLSX export, PDF editor handoff and manual processing of the open revision");
  }
  console.log("Windows QA artifacts:", root);
} catch (error) {
  const active = application?.windows().find(window => window.url().startsWith("kayax://vibepdf/"));
  if (active) {
    await active.screenshot({ path: join(root, "failure.png"), timeout: 5000 }).catch(() => {});
    console.error((await active.locator("body").innerText({ timeout: 5000 }).catch(() => "")).slice(-1800));
  }
  console.error("Windows QA artifacts:", root);
  throw error;
} finally {
  await application?.close();
  server.closeAllConnections();
  await new Promise(ready => server.close(ready));
  if (application) await rm(join(root, "profile"), { recursive: true, force: true }).catch(() => {});
}

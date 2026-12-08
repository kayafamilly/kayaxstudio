import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { PDFDocument, StandardFonts } from "pdf-lib";

const project = resolve(fileURLToPath(new URL("../", import.meta.url)));
const shell = process.env.KAYAX_TEST_SHELL || project;
const release = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(project, ".local", "vibepdf-release"));
const profile = await mkdtemp(join(tmpdir(), "kayax-vibepdf-"));
const accessActions = [];
const server = createServer(async (req, res) => {
  if (req.url === "/api/desktop/access") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks).toString());
    if (request.appId !== "store") accessActions.push(request.action);
    assert.match(req.headers["x-kayax-desktop-device"], /^[a-f0-9]{64}$/);
    return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ allowed: true, policy: 2 }));
  }
  if (!/^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya)$/.test(req.url)) return res.writeHead(404).end();
  try { res.end(await readFile(join(release, req.url))); }
  catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const privateSource = process.env.KAYAX_TEST_VIBEPDF_PRIVATE_SOURCE;
const publicSource = process.env.KAYAX_TEST_VIBEPDF_PUBLIC_SOURCE;
let desktop;
try {
  desktop = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON,
    cwd: project, args: [shell],
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: privateSource || publicSource || origin, KAYAX_VIBEPDF_PRIVATE_CHAT: privateSource ? "1" : "0", KAYAX_DESKTOP_FEED: publicSource ? publicSource + "/downloads/desktop/" : origin + "/" },
  });
  const store = await desktop.firstWindow();
  const tour = store.getByRole("dialog", { name: /^(Présentation de kayaXstudio Desktop|kayaXstudio Desktop introduction)$/ });
  await tour.waitFor();
  await tour.getByRole("button", { name: /^(Passer|Skip)$/ }).click();
  await tour.waitFor({ state: "hidden" });
  await store.getByRole("button", { name: "FR", exact: true }).click();
  await store.waitForFunction(async () => (await window.kaya.action("catalog")).apps.some(app => app.id === "vibepdf"));
  const product = store.locator('[data-app="vibepdf"]');
  const search = store.locator("#search");
  await search.fill("AnythingFile");
  await product.getByRole("button", { name: "AnythingFile", exact: true }).waitFor();
  assert.equal(await store.locator("[data-development]").getByRole("button", { name: "AnythingFile", exact: true }).count(), 0);
  await search.fill("VibePDF");
  await product.getByRole("button", { name: "AnythingFile", exact: true }).waitFor();
  await search.fill("");
  if (publicSource) {
    await store.locator('[data-app="vibetest"]').waitFor();
    await store.locator('[data-app="voiceme"]').waitFor();
  }
  const mainAction = product.locator('[data-control="primary"]');
  await mainAction.click();
  await mainAction.getByText(/^(Ouvrir|Open)$/).waitFor({ timeout: 300_000 });
  await store.reload();
  await store.getByRole("button", { name: "Mes applications", exact: true }).click();
  await product.getByRole("button", { name: "AnythingFile", exact: true }).waitFor();
  desktop.on("window", page => {
    page.on("console", msg => { if (["warning", "error"].includes(msg.type())) console.error(msg.text()); });
    page.on("pageerror", error => console.error(error));
    page.on("requestfailed", request => console.error(request.url(), request.failure()));
  });
  const next = desktop.waitForEvent("window");
  await mainAction.click();
  const pdf = await next;
  await pdf.locator("h1").filter({ hasText: "AnythingFile" }).waitFor({ timeout: 8000 });
  if (await pdf.getByText("Guide et capacités", { exact: true }).count()) {
    await pdf.getByRole("button", { name: "Fermer le guide" }).click();
  }
  await pdf.getByRole("heading", { name: /AnythingFile/ }).waitFor({ timeout: 8000 });
  const original = await PDFDocument.create();
  const font = await original.embedFont(StandardFonts.Helvetica);
  original.addPage().drawText("VibePDF Windows smoke test", { font, x: 50, y: 700, size: 24 });
  await pdf.locator('input[type="file"]').first().setInputFiles({ name: "windows.pdf", mimeType: "application/pdf", buffer: Buffer.from(await original.save()) });
  await pdf.locator("canvas").first().waitFor();
  if (privateSource) {
    await pdf.getByRole("textbox", { name: "Votre demande à AnythingFile" }).fill("Tourne la première page de 90 degrés.");
    const response = pdf.waitForResponse(result => result.url().endsWith("/api/vibepdf/agent"), { timeout: 160_000 });
    await pdf.getByRole("button", { name: "Envoyer la demande" }).click();
    const received = await response;
    assert.equal(received.status(), 200, await received.text());
    await pdf.getByRole("button", { name: "Appliquer" }).waitFor({ timeout: 15000 });
    await pdf.getByRole("button", { name: "Annuler le plan" }).click();
    console.log("PASS: private Gemini edit through the Electron relay");
  }
  await pdf.getByText("Actions manuelles", { exact: true }).click();
  await pdf.getByRole("button", { name: "90°" }).click();
  await pdf.getByRole("button", { name: "Appliquer" }).click();
  await pdf.getByText(/1 étape/).waitFor();
  const output = join(profile, "verified-export.pdf");
  await desktop.evaluate(({ dialog }, file) => {
    let canceled = false;
    dialog.showSaveDialog = async () => {
      if (canceled) return { canceled: false, filePath: file };
      canceled = true;
      return { canceled: true };
    };
  }, output);
  await pdf.getByRole("button", { name: "Exporter" }).click();
  await pdf.waitForFunction(() => !document.querySelector('[role="status"]'));
  if (!publicSource && !privateSource) assert.deepEqual(accessActions, ["open"]);
  await pdf.getByRole("button", { name: "Exporter" }).click();
  await pdf.waitForFunction(() => !document.querySelector('[role="status"]'));
  if (!publicSource && !privateSource) assert.deepEqual(accessActions, ["open", "consume"]);
  const exported = await PDFDocument.load(await readFile(output));
  assert.equal(exported.getPage(0).getRotation().angle, 90);
  await pdf.getByRole("button", { name: "Annuler", exact: true }).click();
  await pdf.getByText(/0 étape/).waitFor();
  await pdf.getByRole("button", { name: "Fermer le document" }).click();
  const png = await pdf.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = "54px Arial";
    ctx.fillStyle = "black";
    ctx.fillText("Rapport de contrôle", 50, 100);
    ctx.fillText("Document de test 2026", 50, 190);
    return canvas.toDataURL();
  });
  const scanned = await PDFDocument.create();
  const page = scanned.addPage([500, 200]);
  page.drawImage(await scanned.embedPng(png), { x: 0, y: 0, width: 500, height: 200 });
  await pdf.locator('input[type="file"]').first().setInputFiles({
    name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await scanned.save()),
  });
  await pdf.getByText("Outils manuels (facultatifs)", { exact: true }).click();
  await pdf.getByRole("button", { name: "OCR local" }).click();
  await pdf.getByRole("button", { name: "Appliquer" }).waitFor({ timeout: 30_000 });
  await pdf.getByRole("button", { name: "Appliquer" }).click();
  await pdf.getByText(/1 étape/).waitFor();

  const manual = pdf.getByText("Actions manuelles", { exact: true });
  if (!await pdf.getByRole("button", { name: "Signer", exact: true }).isVisible()) await manual.click();
  await pdf.getByRole("button", { name: "Signer", exact: true }).click();
  const drawing = pdf.getByLabel("Zone de dessin de la signature");
  await drawing.waitFor();
  const box = await drawing.boundingBox();
  assert(box);
  await pdf.mouse.move(box.x + 25, box.y + 70);
  await pdf.mouse.down();
  await pdf.mouse.move(box.x + 70, box.y + 30, { steps: 6 });
  await pdf.mouse.move(box.x + 120, box.y + 78, { steps: 6 });
  await pdf.mouse.up();
  await pdf.getByRole("button", { name: "Utiliser cette signature", exact: true }).click();
  await pdf.getByRole("button", { name: "Confirmer l’emplacement", exact: true }).click();
  await pdf.getByText(/2 étape/).waitFor();

  await pdf.close();
  const englishWindow = desktop.waitForEvent("window");
  await store.evaluate(() => window.kaya.action("open", "vibepdf", "en"));
  const english = await englishWindow;
  await english.getByText("Windows file agent", { exact: true }).waitFor();
  await english.locator('input[type="file"]').first().setInputFiles({
    name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await scanned.save()),
  });
  await english.getByText("Manual tools (optional)", { exact: true }).click();
  await english.getByRole("button", { name: "Local OCR" }).click();
  await english.getByRole("button", { name: "Apply", exact: true }).waitFor({ timeout: 30_000 });

  assert.match(await store.evaluate(() => window.kaya.action("remove", "vibepdf", "fr").then(() => "", error => String(error.message))), /APP_CLOSE_FIRST/);
  await english.close();
  await store.evaluate(() => window.kaya.action("remove", "vibepdf", "fr"));
  assert.deepEqual(await store.evaluate(() => window.kaya.action("installed")), []);
  console.log("PASS: signed install, open, native PDF rotation, Save As, reimport, French and English OCR, drawn signature and uninstall");
} finally {
  await desktop?.close();
  server.close();
}

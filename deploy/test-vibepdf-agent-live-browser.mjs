import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const fixture = await PDFDocument.create(), font = await fixture.embedFont(StandardFonts.Helvetica);
fixture.addPage([420, 595]).drawText("Company Example - preserve this page", { x: 30, y: 500, size: 16, font });
fixture.addPage([420, 595]).drawText("ACME | SIRET : 12345678900011 | Paris", { x: 30, y: 500, size: 14, font });
const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-agent-live-browser-"));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const requests = [];
  page.on("request", request => { if (request.url().endsWith("/api/vibepdf/agent")) requests.push(request.postDataJSON()); });
  await page.goto(`${process.env.VIBEPDF_TEST_URL || "http://localhost:3029"}/fr/labs/vibepdf`);
  await page.getByText("Clé locale · Sans limite d’essai", { exact: true }).waitFor();
  await page.getByLabel("Ouvrir un PDF", { exact: true }).setInputFiles({ name: "synthetic-business.pdf", mimeType: "application/pdf", buffer: Buffer.from(await fixture.save()) });
  await page.waitForFunction(() => document.querySelector('[data-testid="element-editor"]')?.getAttribute("data-ready") === "true");
  await page.getByLabel("Votre demande à VibePDF").fill("Supprime mon numéro de SIRET 12345678900011 et sa mention SIRET dans ce document. Conserve ACME, Paris et les autres textes. Je ne veux pas sélectionner d’éléments manuellement.");
  await page.getByLabel("Votre demande à VibePDF").press("Enter");
  await Promise.race([
    page.getByRole("button", { name: "Appliquer", exact: true }).waitFor({ timeout: 180000 }),
    page.locator('p[role="alert"]').waitFor({ timeout: 180000 }).then(async () => { throw new Error(`Real provider blocked the test: ${await page.locator('p[role="alert"]').innerText()}`); }),
  ]);
  assert(requests.length >= 2, "Real Gemini must find the SIRET beyond the visible page and continue autonomously");
  assert(requests.some(body => body.document.scope === "search"));
  await page.getByRole("button", { name: "Appliquer", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('[role="status"]'));
  const pending = page.waitForEvent("download"); await page.getByRole("button", { name: "Exporter", exact: true }).click();
  const file = path.join(directory, "real-agent-result.pdf"); await (await pending).saveAs(file);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await getDocument({ data: new Uint8Array(readFileSync(file)), isEvalSupported: false }).promise;
  try {
    const texts = [];
    for (let p = 1; p <= pdf.numPages; p++) texts.push((await (await pdf.getPage(p)).getTextContent()).items.map(item => item.str || "").join(" "));
    assert(texts[0].includes("Company Example - preserve this page"));
    assert(texts[1].includes("ACME") && texts[1].includes("Paris"));
    assert(texts.every(text => !text.includes("12345678900011") && !text.includes("SIRET")));
  } finally { await pdf.destroy(); }
  await page.screenshot({ path: path.join(directory, "real-agent.png"), fullPage: true });
  console.log(`PASS: real browser + Gemini + local worker, autonomous search on another page, partial SIRET removal, one confirmation and actual exported text verification (${directory})`);
} finally { await browser.close(); }

import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
const { PDFDocument } = require("pdf-lib");
const pdf = await PDFDocument.create();
pdf.addPage([420, 595]).drawText("Local VibePDF test", { x: 30, y: 540 });
const buffer = Buffer.from(await pdf.save());
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.clock.install();
  await page.goto(`${process.env.VIBEPDF_TEST_URL || "http://localhost:3029"}/fr/labs/vibepdf`);
  await page.getByText("Clé locale · Sans limite d’essai", { exact: true }).waitFor();
  const access = await (await page.request.get(new URL("/api/vibepdf/session", page.url()).href)).json();
  assert.equal(access.localMode, true);
  await page.getByText("Actions manuelles", { exact: true }).click();
  for (const name of ["first-local.pdf", "second-local.pdf"]) {
    await page.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await page.getByLabel("Ouvrir un PDF", { exact: true }).setInputFiles({ name, mimeType: "application/pdf", buffer });
    await page.locator("canvas").waitFor();
    await page.getByRole("button", { name: "90°", exact: true }).click();
    await page.getByRole("button", { name: "Appliquer", exact: true }).click();
    await page.getByText(/opération\(s\) appliquée/).waitFor();
    await page.clock.fastForward(601000);
    assert(await page.getByLabel("Votre demande à VibePDF").isEnabled(), "Local use must remain available after ten minutes");
    assert.equal(await page.getByRole("link", { name: "Me connecter pour continuer" }).count(), 0);
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Fermer le document", exact: true }).click();
    await page.getByRole("heading", { name: /Vos PDF/ }).waitFor();
  }
  console.log("PASS: actual local session routes, local-key labels, editing after ten minutes and second PDF without authentication");
} finally { await browser.close(); }

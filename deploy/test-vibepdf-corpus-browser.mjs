import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { nativeModule, inspectElements } from "../app_store/vibepdf/native-engine.ts";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
await nativeModule(new Uint8Array(readFileSync("node_modules/@embedpdf/pdfium/dist/pdfium.wasm")));
const { PDFDocument } = require("pdf-lib");
const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-corpus-browser-"));
const browser = await chromium.launch({ headless: true });
const report = [];
try {
  for (const [index, file] of process.argv.slice(2).entries()) {
    if (process.env.VIBEPDF_CORPUS_INDICES && !process.env.VIBEPDF_CORPUS_INDICES.split(",").map(Number).includes(index)) continue;
    const source = readFileSync(file), sourceHash = createHash("sha256").update(source).digest("hex");
    const original = await PDFDocument.load(source), count = original.getPageCount();
    let originalHeading = "";
    let headingY = 0, headingHeight = 0;
    let originalPaths = 0;
    if (index < 2) {
      const sourcePdf = await getDocument({ data: new Uint8Array(source), isEvalSupported: false }).promise;
      try {
        const items = (await (await sourcePdf.getPage(1)).getTextContent()).items.filter(item => item.str?.trim());
        const largest = Math.max(...items.map(item => item.height));
        const headingItems = items.filter(item => item.height >= largest * 0.95);
        headingY = headingItems[0].transform[5]; headingHeight = largest;
        originalHeading = headingItems.map(item => item.str).join("").replace(/[^\p{L}\p{N}]/gu, "");
      } finally { await sourcePdf.destroy(); }
    }
    if (index >= 2 && index <= 4) {
      originalPaths = (await inspectElements(new Uint8Array(source), 1)).elements.filter(e => e.kind === "path").length;
    }
    const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
    page.on("dialog", dialog => dialog.accept());
    const errors = [], requests = [], plans = [], workerErrors = [];
    page.on("console", entry => { if (entry.text().startsWith("VIBEPDF_TEST_WORKER_ERROR:")) workerErrors.push(entry.text()); });
    await page.addInitScript(() => {
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message", event => { if (event.data?.error) console.warn("VIBEPDF_TEST_WORKER_ERROR:", event.data.error); });
        }
      };
    });
    let noPlan;
    const noPlanResult = new Promise(resolve => { noPlan = resolve; });
    page.on("response", response => {
      if (response.url().endsWith("/api/vibepdf/agent") && response.status() === 200) void response.json().then(body => { plans.push(body); if (index === 6 && body.model && Array.isArray(body.operations) && !body.operations.length) noPlan("unsupported"); }).catch(() => {});
    });
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (request.url().endsWith("/api/vibepdf/agent")) requests.push(request.postDataJSON()); });
    try {
      await page.goto(`${process.env.VIBEPDF_TEST_URL || "http://localhost:3029"}/fr/labs/vibepdf`);
      await page.getByText("Clé locale · Sans limite d’essai", { exact: true }).waitFor();
      await page.getByLabel("Ouvrir un PDF", { exact: true }).setInputFiles(file);
      await page.waitForFunction(() => document.querySelector('[data-testid="element-editor"]')?.getAttribute("data-ready") === "true", undefined, { timeout: 60000 });
      await page.getByRole("checkbox", { name: /Joindre une capture/ }).uncheck();
      const marker = `VibePDF validation ${index + 1}`;
      const prompt = index < 2
        ? `Remplace uniquement le titre principal de la première page par le texte exact '${marker}'. Conserve tous les autres textes et éléments. Décide toi-même du bon bloc à modifier, recherche localement si nécessaire. Prépare la modification, sans me demander de sélectionner.`
        : index === 6
          ? `Cette page est une image. Utilise l'OCR local puis remplace son grand titre DELIA par le texte exact '${marker}'. Identifie le titre en haut à gauche, pas sa répétition dans le pied de page. Préserve les autres informations et prépare un seul aperçu avec l'avertissement de reconstruction.`
        : index === 5
          ? "Duplique la première page de ce document et tourne uniquement la copie de 90 degrés. Prépare directement cette transaction."
          : `Sur la première page, ajoute en haut une petite composition vectorielle éditable : texte exact '${marker}', deux cercles bleus reliés par une ligne. Conserve tout le document existant. Même si la page est une image, ajoute ces éléments par-dessus sans OCR ni reconstruction. Choisis les coordonnées et dimensions toi-même et prépare la transaction.`;
      let unsupported = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        await page.getByLabel("Votre demande à VibePDF").fill(prompt);
        await page.getByLabel("Votre demande à VibePDF").press("Enter");
        try {
          const outcome = await Promise.race([
            page.getByRole("button", { name: "Appliquer", exact: true }).waitFor({ timeout: 240000 }).then(() => "plan"),
            ...(index === 6 ? [noPlanResult] : []),
            page.locator('p[role="alert"]').waitFor({ timeout: 240000 }).then(async () => { throw new Error(await page.locator('p[role="alert"]').innerText()); }),
          ]);
          unsupported = outcome === "unsupported";
          break;
        } catch (error) {
          if (index === 6 && /L’agent n’a pas terminé sa recherche/.test(error.message)) { unsupported = true; break; }
          if (attempt === 2 || !/momentanément indisponible|quota/i.test(error.message)) throw error;
          await page.getByLabel("Votre demande à VibePDF").waitFor({ state: "visible" });
          console.log(`Retry provider for document ${index + 1}, attempt ${attempt + 2}`);
        }
      }
      if (unsupported) {
        assert.equal(index, 6);
        assert.equal(await page.getByRole("button", { name: "Appliquer", exact: true }).count(), 0);
        const pending = page.waitForEvent("download"); await page.getByRole("button", { name: "Exporter", exact: true }).click();
        const output = path.join(directory, `${index}-unchanged.pdf`); await (await pending).saveAs(output);
        assert.equal(createHash("sha256").update(readFileSync(output)).digest("hex"), sourceHash, "Unsupported OCR replacement preserves the original byte for byte");
        throw new Error("The graphic title was not replaced; preserving the original is safe but does not pass this functional test");
      }
      assert(requests.length > 0);
      for (const body of requests) {
        assert.equal(body.reference, undefined, "The capture opt-out is respected");
        assert(!JSON.stringify(body).includes("base64"));
        assert(!body.document.assets?.some(asset => "png" in asset || "rgba" in asset));
      }
      let ocrTitle;
      if (index === 6) {
        ocrTitle = requests.flatMap(body => body.document.inspectedPages?.flatMap(p => p.elements) || body.document.elements || []).find(e => e.text?.trim() === "DELIA" && e.y < original.getPage(0).getHeight() * .35);
        assert(ocrTitle, "Local OCR recognizes the actual large title, not just a footer repetition");
        assert(plans.some(plan => plan.operations?.some(op => op.type === "edit_elements" && op.changes.some(change => change.id === ocrTitle.id && ["update", "delete"].includes(change.action)))), "The real agent targets the recognized title at its original position");
      }
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas[aria-label^="PDF"]');
        if (!canvas?.width || !canvas.height || canvas.dataset.renderReady !== "true") return false;
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        for (let n = 0; n < data.length; n += 64) if (data[n + 3] > 0 && data[n] + data[n + 1] + data[n + 2] < 700) return true;
        return false;
      });
      await page.screenshot({ path: path.join(directory, `${index}-preview.png`), fullPage: true });
      await page.getByRole("button", { name: "Appliquer", exact: true }).click();
      await page.getByRole("button", { name: "Exporter", exact: true }).waitFor();
      await page.waitForFunction(() => { const b = Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Exporter")); return b && !b.disabled; });
      const download = page.waitForEvent("download"); await page.getByRole("button", { name: "Exporter", exact: true }).click();
      const output = path.join(directory, `${index}-agent.pdf`); await (await download).saveAs(output);
      const pdf = await getDocument({ data: new Uint8Array(readFileSync(output)), isEvalSupported: false }).promise;
      try {
        if (index === 5) { assert.equal(pdf.numPages, count + 1); assert.equal((await pdf.getPage(2)).rotate, ((await pdf.getPage(1)).rotate + 90) % 360); }
        else {
          assert.equal(pdf.numPages, count);
          const items = (await (await pdf.getPage(1)).getTextContent()).items;
          const text = items.map(item => item.str || "").join(" ");
          assert(text.includes(marker), "The requested text exists in the actual exported PDF");
          if (originalHeading.length > 5) assert(!items.filter(item => item.str && Math.abs(item.transform[5] - headingY) < headingHeight * 1.3).map(item => item.str).join("").replace(/[^\p{L}\p{N}]/gu, "").includes(originalHeading), "The actual largest heading must be replaced, not an unrelated sidebar label or footer");
          if (index >= 2 && index <= 4) assert((await inspectElements(new Uint8Array(readFileSync(output)), 1)).elements.filter(e => e.kind === "path").length >= originalPaths + 3, "The requested two circles and connecting line remain real PDF paths");
          if (index === 6) {
            const graph = await inspectElements(new Uint8Array(readFileSync(output)), 1);
            assert(!graph.elements.some(e => e.text?.trim() === "DELIA" && Math.abs(e.y - ocrTitle.y) < ocrTitle.height), "The old title's OCR target is removed from the export");
            assert(graph.elements.some(e => e.text?.includes(marker) && !e.invisible && Math.abs(e.y - ocrTitle.y) < 2 && Math.abs(e.x - ocrTitle.x) < 2 && e.width <= ocrTitle.width + 1 && e.height <= ocrTitle.height + 1), "The editable replacement fits the original title rectangle without overlapping its neighbors");
            execFileSync(process.env.VIBEPDF_PDFTOPPM || "pdftoppm", ["-singlefile", "-scale-to", "1200", "-png", output, path.join(directory, "6-export-render")]);
          }
        }
      } finally { await pdf.destroy(); }
      await page.getByRole("button", { name: "Annuler", exact: true }).click();
      await page.getByRole("button", { name: "Rétablir", exact: true }).waitFor({ state: "visible" });
      assert(await page.getByRole("button", { name: "Rétablir", exact: true }).isEnabled(), "Export does not erase undo history");
      await page.getByRole("button", { name: "Rétablir", exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('[role="status"]'));
      await page.getByRole("button", { name: "Fermer le document", exact: true }).click();
      await page.getByRole("button", { name: "Fermer le document", exact: true }).waitFor({ state: "detached" });
      assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), sourceHash);
      assert.deepEqual(errors, []);
      report.push({ file: path.basename(file), status: "PASS", requests: requests.length, checks: "real Gemini, one confirmation, local worker, exported text/pages, undo/redo after export, close, original hash, image privacy" });
      console.log(`PASS real corpus browser ${index + 1}: ${requests.length} agent requests`);
    } catch (error) {
      writeFileSync(path.join(directory, `${index}-failed-plans.json`), JSON.stringify({ plans, workerErrors }, null, 2));
      await page.screenshot({ path: path.join(directory, `${index}-failure.png`), fullPage: true });
      report.push({ file: path.basename(file), status: "FAIL", error: error.message, requests: requests.length });
      console.log(`FAIL real corpus browser ${index + 1}: ${error.message} (${requests.length} agent requests)`);
      process.exitCode = 1;
    } finally { await page.close(); writeFileSync(path.join(directory, "report.json"), JSON.stringify(report, null, 2)); }
  }
  console.log(`Corpus browser results: ${directory}`);
} finally { await browser.close(); }

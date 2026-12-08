import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
const { PDFDocument, PDFDict, PDFName, degrees } = require("pdf-lib");
const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-signature-"));
const source = await PDFDocument.create();
const first = source.addPage([420, 595]); first.setCropBox(20, 30, 380, 540); first.setRotation(degrees(90));
source.addPage([420, 595]);
const buffer = Buffer.from(await source.save());
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true, reducedMotion: "reduce" });
const errors = [], bodies = [];
context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
context.on("request", request => { if (request.postData() && request.url().includes("/api/")) bodies.push(request.postData()); });
let byok = false, starts = 0;
await context.route("**/api/vibepdf/session", async route => {
  if (route.request().method() === "GET") return route.fulfill({ json: { signedIn: byok, keyConnected: byok, verificationRequired: false, trialAvailable: starts === 0 } });
  if (route.request().method() === "DELETE") return route.fulfill({ json: { ok: true } });
  starts++;
  const now = await route.request().frame().evaluate(() => Date.now());
  return route.fulfill({ json: { sessionId: "12345678-1234-4234-8234-123456789abc", expires: now + 86400000, trial: false, personal: byok } });
});
let agentBody;
await context.route("**/api/vibepdf/agent", async route => {
  agentBody = route.request().postDataJSON();
  return route.fulfill({ json: { message: "Dessinez votre signature, puis confirmez son emplacement.", model: "gemini-test", operations: [{ type: "place_signature", page: 1, x: 20, y: 30, width: 120 }] } });
});
const page = await context.newPage();
const url = process.env.VIBEPDF_TEST_URL || "http://localhost:3029";
async function upload(target, locale = "fr") {
  await target.goto(`${url}/${locale}/labs/vibepdf`);
  await target.waitForFunction(()=>document.querySelector('input[aria-label="Ouvrir un PDF"], input[aria-label="Open a PDF"]')?.disabled===false);await target.getByLabel(locale === "fr" ? "Ouvrir un PDF" : "Open a PDF", { exact: true }).setInputFiles({ name: "signature.pdf", mimeType: "application/pdf", buffer });
  await target.waitForFunction(() => document.querySelector("canvas")?.width > 0);
  await target.getByText(locale === "fr" ? "Actions manuelles" : "Manual actions", { exact: true }).click();
}
async function draw(target, kind, locale = "fr") {
  const box = await target.getByLabel(locale === "fr" ? "Zone de dessin de la signature" : "Signature drawing area").boundingBox();
  assert(box);
  const points = [[0.15, 0.7], [0.3, 0.2], [0.25, 0.65], [0.5, 0.5], [0.6, 0.7], [0.8, 0.3]].map(([x, y]) => ({ x: box.x + box.width * x, y: box.y + box.height * y }));
  if (kind === "mouse") {
    await target.mouse.move(points[0].x, points[0].y); await target.mouse.down();
    for (const point of points.slice(1)) await target.mouse.move(point.x, point.y, { steps: 4 });
    await target.mouse.up();
  } else {
    const cdp = await context.newCDPSession(target);
    if (kind === "touch") {
      const touch = point => [{ ...point, id: 1, radiusX: 4, radiusY: 4, force: 0.7 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touch(points[0]) });
      for (const point of points.slice(1)) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touch(point) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...points[0], button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.7 });
      for (const point of points.slice(1)) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, button: "left", buttons: 1, pointerType: "pen", force: 0.7 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...points.at(-1), button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
    }
    await cdp.detach();
  }
}
async function exportPdf(target, label, name) {
  const pending = target.waitForEvent("download");
  await target.getByRole("button", { name: label, exact: true }).click();
  const download = await pending, filename = path.join(directory, name);
  await download.saveAs(filename);
  return PDFDocument.load(readFileSync(filename), { updateMetadata: false });
}
function imageCount(pdf, index) {
  const images = pdf.getPage(index).node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  return images?.keys().filter(key => {
    const object = images.lookup(key);
    const dictionary = object instanceof PDFDict ? object : object.dict;
    return dictionary?.get(PDFName.of("Subtype"))?.toString() === "/Image";
  }).length || 0;
}
async function openLocalSignature(target, locale = "fr") {
  const sign = target.getByRole("button", { name: locale === "fr" ? "Signer" : "Sign", exact: true });
  if (!await sign.isVisible()) {
    await target.getByText(locale === "fr" ? "Actions manuelles" : "Manual actions", { exact: true }).click();
  }
  await sign.click();
}
try {
  await page.clock.install();
  await upload(page);
  await openLocalSignature(page);
  const use = page.getByRole("button", { name: "Utiliser cette signature", exact: true });
  await page.getByRole("dialog").waitFor();
  assert.equal(starts, 0, "Local drawing requires neither an agent session nor public quota");
  assert(await use.isDisabled(), "An empty drawing cannot be accepted");
  await draw(page, "mouse");
  assert(await use.isEnabled());
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  assert(await use.isDisabled());
  await draw(page, "touch");
  await use.click();
  const overlay = page.getByRole("group", { name: "Déplacer la signature", exact: true });
  await overlay.waitFor();
  const image = await overlay.locator("img").evaluate(async image => {
    await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0);
    return { width: canvas.width, height: canvas.height, cornerAlpha: ctx.getImageData(0, 0, 1, 1).data[3] };
  });
  assert(image.width < 1000 && image.height < 400 && image.cornerAlpha === 0, "The signature must be cropped with transparent margins");
  const originalBox = await overlay.boundingBox();
  await page.mouse.move(originalBox.x + originalBox.width / 2, originalBox.y + originalBox.height / 2); await page.mouse.down();
  await page.mouse.move(originalBox.x + originalBox.width / 2 + 35, originalBox.y + originalBox.height / 2 + 20, { steps: 5 }); await page.mouse.up();
  // Wait for the final pointer delta before locating the resize handle. An
  // intermediate React render can otherwise turn the resize click into a move.
  await page.waitForFunction(({ x, y }) => { const box = document.querySelector('[role="group"][aria-label="Déplacer la signature"]').getBoundingClientRect(); return Math.abs(box.x-x-35)<.5 && Math.abs(box.y-y-20)<.5; }, originalBox);
  const movedBox = await overlay.boundingBox();
  assert(movedBox.x > originalBox.x + 20 && movedBox.y > originalBox.y + 10, JSON.stringify({ originalBox, movedBox, style: await overlay.getAttribute("style") }));
  const handle = await overlay.locator("[data-resize]").boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 25, handle.y + handle.height / 2 + 10, { steps: 5 }); await page.mouse.up();
  const resizeDelta=Math.max(25,10/(originalBox.height/originalBox.width));
  await page.waitForFunction(({width,delta}) => Math.abs(document.querySelector('[role="group"][aria-label="Déplacer la signature"]').getBoundingClientRect().width-width-delta)<.5, {width:movedBox.width,delta:resizeDelta});
  const resizedBox = await overlay.boundingBox();
  assert(resizedBox.width > movedBox.width);
  assert(Math.abs(resizedBox.height / resizedBox.width - originalBox.height / originalBox.width) < 0.01);
  const position = await overlay.getAttribute("style");
  await page.getByLabel("Zoom", { exact: true }).selectOption("1.3");
  await page.waitForFunction(width => document.querySelector('[role="group"][aria-label="Déplacer la signature"]').getBoundingClientRect().width > width * 1.3, resizedBox.width);
  assert.equal(await overlay.getAttribute("style"), position, "Zoom must not change PDF coordinates");
  await overlay.focus(); await overlay.press("ArrowRight");
  await page.waitForFunction(style => document.querySelector('[role="group"][aria-label="Déplacer la signature"]').getAttribute("style") !== style, position);
  assert.notEqual(await overlay.getAttribute("style"), position, "Keyboard placement must work");
  await page.getByLabel("Page de la signature", { exact: true }).selectOption("2");
  await page.getByRole("button", { name: "Confirmer l’emplacement", exact: true }).click();
  await overlay.waitFor({ state: "hidden" });
  const signed = await exportPdf(page, "Exporter", "signed.pdf");
  assert.equal(imageCount(signed, 0), 0); assert.equal(imageCount(signed, 1), 1);
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  const undone = await exportPdf(page, "Exporter", "undone.pdf");
  assert.equal(imageCount(undone, 1), 0);
  await page.getByRole("button", { name: "Rétablir", exact: true }).click();
  const redone = await exportPdf(page, "Exporter", "redone.pdf");
  assert.equal(imageCount(redone, 1), 1);
  await openLocalSignature(page);
  await page.getByRole("button", { name: "Réutiliser ma signature", exact: true }).click();
  await page.getByRole("button", { name: "Redessiner", exact: true }).click();
  await draw(page, "pen"); await use.click();await page.getByRole("region",{name:"Placement de la signature",exact:true}).waitFor();
  await page.clock.fastForward(601000);
  assert(await page.getByRole("region",{name:"Placement de la signature",exact:true}).isVisible(),"Signing remains available after ten minutes without an account");
  assert.equal(await page.getByRole("link",{name:"Me connecter pour continuer"}).count(),0);
  await page.getByRole("button",{name:"Annuler le placement",exact:true}).click();
  byok=true;await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await openLocalSignature(page);await page.getByRole("button",{name:"Réutiliser ma signature",exact:true}).click();
  assert.equal(starts,0,"BYOK does not send or consume the local drawing");await page.getByRole("button",{name:"Annuler le placement",exact:true}).click();
  await page.getByLabel("Numéro de page", { exact: true }).fill("2");
  await page.getByLabel("Votre demande à VibePDF").fill("Place ma signature sur la page 1");
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await page.getByRole("dialog").waitFor();
  assert.equal(agentBody.document.currentPage, 2);
  assert(!JSON.stringify(agentBody).match(/data:image|blob:|signaturePng|"png"/));
  await page.getByRole("button", { name: "Réutiliser ma signature", exact: true }).click();
  assert.equal(await page.getByLabel("Page de la signature").inputValue(), "1");
  const agentStyle = await overlay.getAttribute("style");
  assert(Math.abs(await overlay.evaluate(element => parseFloat(element.style.left)) - 20 / 540 * 100) < 0.01, agentStyle);
  await page.screenshot({ path: path.join(directory, "placement-desktop.png"), fullPage: true });
  await page.getByRole("button", { name: "Confirmer l’emplacement", exact: true }).click();
  await overlay.waitFor({ state: "hidden" });
  const agentSigned = await exportPdf(page, "Exporter", "agent-signed.pdf");
  assert.equal(imageCount(agentSigned, 0), 1);
  assert(!bodies.some(body => /data:image\/png|blob:|signaturePng/.test(body)), "The drawing must never be sent to an API");
  assert(!await page.evaluate(() => /data:image\/png|blob:/.test(JSON.stringify({ ...localStorage, ...sessionStorage }))), "The drawing must not persist in browser storage");
  console.log("PASS: mouse/touch/pen, empty/clear, proportional placement, page choice, zoom, undo/redo, PDF export, free local signing, BYOK, agent and image privacy");

  const english = await context.newPage();
  await english.setViewportSize({ width: 390, height: 844 });
  await upload(english, "en");
  await openLocalSignature(english, "en");
  await english.getByRole("dialog").waitFor();
  assert.equal(await english.getByRole("button", { name: "Reuse my signature", exact: true }).count(), 0, "Another tab must not inherit the drawing");
  await draw(english, "touch", "en");
  await english.getByRole("button", { name: "Use this signature", exact: true }).click();
  await english.getByRole("group", { name: "Move signature", exact: true }).waitFor();
  assert(await english.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await english.screenshot({ path: path.join(directory, "placement-mobile.png"), fullPage: true });
  await english.getByRole("button", { name: "Cancel placement", exact: true }).click();
  await english.close();

  byok = false; starts = 0;
  const expiring = await context.newPage();
  await upload(expiring);
  await openLocalSignature(expiring);
  await expiring.getByRole("dialog").waitFor();
  await draw(expiring, "mouse");
  await expiring.clock.fastForward(601000);
  assert(await expiring.getByRole("dialog").isVisible(),"No arbitrary time gate for local drawing");
  assert(await expiring.getByRole("button",{name:"Utiliser cette signature",exact:true}).isEnabled(),"Unconfirmed drawing stays in tab memory");
  await expiring.getByRole("button", { name: "Utiliser cette signature", exact: true }).click();
  await expiring.getByRole("group", { name: "Déplacer la signature", exact: true }).waitFor();
  assert(await expiring.getByRole("group", { name: "Déplacer la signature", exact: true }).isVisible());
  await expiring.close();
  assert.deepEqual(errors, []);
  console.log("PASS: FR/EN, mobile layout, per-tab memory, drawing preserved after ten minutes, no runtime errors");
  console.log(`Signature artifacts: ${directory}`);
} catch (error) {
  console.error("Browser runtime errors:", errors);
  for (const target of context.pages()) console.error("Page state:", (await target.locator("body").innerText()).slice(0, 2000));
  await page.screenshot({ path: path.join(directory, "failure.png"), fullPage: true, timeout: 5000 }).catch(() => {});
  console.error(`Signature artifacts: ${directory}`);
  throw error;
} finally { await browser.close(); }

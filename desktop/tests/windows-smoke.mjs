import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";

const project = resolve(fileURLToPath(new URL("..", import.meta.url)));
const shell = process.env.KAYAX_TEST_SHELL || project;
const release = process.env.KAYAX_DESKTOP_RELEASE || join(project, "release");
const category = process.env.KAYAX_TEST_CATEGORY || "job-interview";
const categoryNames = { "job-interview": "Job Interview", "business-pitch": "Business Pitch", "test-my-language": "TestMyLanguage", "test-on-my-subject": "TestOnMySubject" };
const isJob = category === "job-interview";
const isLanguage = category === "test-my-language";
const isSubject = category === "test-on-my-subject";
const labels = {
  "job-interview": { prepare: "Préparer les questions", start: "Démarrer l’entretien", restart: "Nouvel entretien" },
  "business-pitch": { prepare: "Préparer la simulation", start: "Démarrer la simulation", restart: "Rejouer la situation" },
  "test-my-language": { prepare: "Préparer la conversation", start: "Démarrer la conversation", restart: "Nouvelle conversation" },
  "test-on-my-subject": { prepare: "Analyser mes documents", start: "Démarrer l’oral", restart: "Nouvel oral" },
}[category];
const profile = await mkdtemp(join(tmpdir(), "kayax-windows-"));
let sentInterviewAudio = false;
let authenticatedRequests = 0;
let reconnectAttempts = 0;
let reportAttempts = 0;
let trialUsed = false;
let selectedApp;
let offlineCatalog = false;
let failDownload = false;
let slowDownload = false;
let updatedCatalog = false;
const updateRelease = process.env.KAYAX_TEST_UPDATE_RELEASE;
const server = createServer(async (req, res) => {
  function json(value) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); }
  if (req.url.startsWith("/fr/account?")) {
    res.setHeader("Set-Cookie", "test_account=verified; Path=/; HttpOnly; SameSite=Lax");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end('<h1>Compte de test</h1><a href="/fr/account?desktop=return">Reprendre l’entretien</a>');
    return;
  }
  if (req.url === "/api/vibetest/access") {
    res.setHeader("Set-Cookie", "vibetest_visitor=known-cookie; Path=/; HttpOnly; SameSite=Lax");
    const connected = !!req.headers.cookie?.includes("test_account=verified");
    json({ signedIn: connected, keyConnected: connected, trialAvailable: !trialUsed && !connected,
      categories: { "test-my-language": true, "test-on-my-subject": true }, languageProgress: [] });
    return;
  }
  if (req.url === "/api/desktop/access") {
    assert.match(req.headers["x-kayax-desktop-device"], /^[a-f0-9]{64}$/);
    if (req.headers.cookie?.includes("test_account=verified")) return json({ allowed: true, policy: 2 });
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { appId, action } = JSON.parse(Buffer.concat(chunks).toString());
    res.setHeader("Set-Cookie", "vibetest_visitor=known-cookie; Path=/; HttpOnly; SameSite=Lax");
    if (trialUsed || selectedApp && selectedApp !== appId) {
      res.statusCode = 403;
      return json({ error: trialUsed ? "ACCOUNT_REQUIRED" : "TRIAL_RESERVED" });
    }
    if (action === "open") selectedApp = appId;
    return json({ allowed: true, policy: 2 });
  }
  if (req.url.startsWith("/api/vibetest/")) {
    if (req.headers.cookie?.includes("vibetest_visitor=known-cookie")) authenticatedRequests++;
    else { res.statusCode = 403; return json({ error: "ACCOUNT_REQUIRED" }); }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = Buffer.concat(chunks).toString();
    if (req.url.endsWith("/prepare")) {
      assert.ok(request.includes(category));
      if (isJob) {
        assert.match(request, /Chef de projet/);
        assert.match(request, /filename="cv\.txt"/);
        assert.match(request, /CV de test.*experience en gestion de projet/);
        assert.ok(request.length < 30_000);
      } else if (isLanguage) {
        assert.doesNotMatch(request, /filename=|name="topics"|name="memory"/);
        assert.match(request, /name="targetLanguage"\r\n\r\nes\r\n/);
        assert.match(request, /name="level"\r\n\r\nA2\r\n/);
        assert.match(request, /name="supportLanguage"\r\n\r\nfr\r\n/);
        return json({ id: "preparation", role: "Espagnol · A2", category, topics: ["La cuisine", "Les vacances", "Le sport"], memory: null });
      } else if (isSubject) {
        // Text is extracted on the device: the server receives .txt files, the slides in order with their notes.
        assert.match(request, /filename="notes\.txt"/);
        assert.match(request, /filename="cours\.txt"[\s\S]*Diapositive 1\r?\nLa chlorophylle capte la lumière\.\r?\nNotes : Insister sur les chloroplastes/);
        assert.doesNotMatch(request, /filename="cours\.pptx"/);
        assert.match(request, /name="minutes"\r\n\r\n10\r\n/);
        return json({ id: "preparation", role: "La photosynthèse", category, title: "La photosynthèse", sections: ["Définition", "Phase claire"], unverified: false });
      } else {
        assert.doesNotMatch(request, /filename=|name="jobUrl"/);
        assert.match(request, /Atelier solaire/);
      }
      return json({ id: "preparation", role: "Chef de projet" });
    }
    if (req.url.endsWith("/session")) {
      trialUsed = true;
      return json({ token: "auth_tokens/smoke", recovery: "recovery", model: "gemini-3.8-live-extended-thinking" });
    }
    if (req.url.endsWith("/reconnect")) {
      const retry = JSON.parse(request);
      assert.equal(retry.recovery, "recovery");
      assert.equal(retry.resume, false);
      if (++reconnectAttempts === 1) {
        res.statusCode = 503;
        return json({ error: "PROVIDER_BUSY" });
      }
      return json({ token: "auth_tokens/retry", model: retry.model });
    }
    if (req.url.endsWith("/feedback")) {
      const transcript = JSON.parse(request).transcript;
      assert.ok(transcript.some((turn) => turn.speaker === "candidate" && turn.text.includes("équipe")));
      if (++reportAttempts === 1) {
        res.statusCode = 503;
        return json({ error: "PROVIDER_BUSY" });
      }
      return json({ summary: "Bilan de votre entretien.", strengths: [{ title: "Exemple concret", evidence: "J’ai guidé une équipe.", advice: "Précisez le résultat." }], improvements: [], nextSteps: ["Préparer un autre exemple."],
        ...(isLanguage ? { language: { observedLevel: "A2", confidence: "medium", corrections: [{ said: "J’ai guidé une équipe.", better: "He guiado a un equipo.", explanation: "Répondez en espagnol." }], vocabulary: [{ term: "el equipo", translation: "l’équipe" }] } } : {}),
        ...(isSubject ? { subject: { mastered: [{ notion: "Chloroplaste", evidence: "J’ai guidé une équipe." }], toReview: [{ notion: "Cycle de Calvin", evidence: "", missing: "Non abordé.", reread: "Phase claire" }], questions: [] } } : {}) });
    }
  }
  try {
    if (!/^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya)$/.test(req.url)) throw new Error("Unsupported resource");
    if (offlineCatalog && req.url === "/catalog.json" || failDownload && req.url.startsWith("/packages/vibetest-")) {
      res.statusCode = 503;
      return res.end();
    }
    const body = await readFile(join(updatedCatalog && updateRelease || release, req.url));
    res.setHeader("Content-Length", body.length);
    if (slowDownload && req.url.startsWith("/packages/vibetest-")) {
      res.write(body.subarray(0, Math.floor(body.length / 2)));
      await new Promise((resolve) => setTimeout(resolve, 680));
      return res.end(body.subarray(Math.floor(body.length / 2)));
    }
    res.end(body);
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}`;
let desktop;
try {
  desktop = await electron.launch({
    executablePath: process.env.KAYAX_TEST_ELECTRON, cwd: project,
    args: [shell, "--use-fake-device-for-media-stream"],
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: url, KAYAX_DESKTOP_FEED: url + "/" },
    timeout: 25000,
  });
  const window = await desktop.firstWindow();
  desktop.process().stderr?.on("data", (line) => process.stderr.write(line));
  const pageErrors = [];
  window.on("pageerror", (error) => pageErrors.push(error.message));
  const blockedStyles = [];
  window.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Content Security Policy")) blockedStyles.push(message.text());
  });
  await window.emulateMedia({ reducedMotion: "reduce" });
  const tour = window.getByRole("dialog", { name: /^(Présentation de kayaXstudio Desktop|kayaXstudio Desktop introduction)$/ });
  await tour.waitFor();
  await tour.getByRole("button", { name: /^(Passer|Skip)$/ }).click();
  await tour.waitFor({ state: "hidden" });
  await window.getByRole("button", { name: "FR", exact: true }).click();
  await window.keyboard.press("Control+k");
  assert.equal(await window.locator("#search").evaluate((search) => search === document.activeElement), true);
  const nativeWindow = await desktop.browserWindow(window);
  const wideSize = await nativeWindow.evaluate((item) => item.getContentSize());
  await nativeWindow.evaluate((item) => item.setContentSize(710, 610));
  await window.waitForFunction(() => innerWidth <= 720);
  assert.equal(await window.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await nativeWindow.evaluate((item, size) => item.setContentSize(...size), wideSize);
  await window.waitForFunction((width) => innerWidth >= width - 2, wideSize[0]);
  console.log(`Windows viewport scale: ${await window.evaluate(() => devicePixelRatio * 100)}%`);
  await window.getByRole("button", { name: "Mes applications" }).click();
  await window.getByText("Votre bibliothèque est vide").waitFor();
  await window.getByRole("button", { name: "Explorer le store" }).click();
  const hero = window.locator("#hero");
  const waveform = hero.locator("canvas");
  await waveform.waitFor();
  const projectSearch = window.locator("#search");
  await projectSearch.fill("NomadRent");
  const development = window.getByRole("region", { name: "Bientôt sur le Store" });
  const projectCard = development.locator('[data-development]');
  await projectCard.getByText("Disponible sur le web", { exact: true }).waitFor();
  assert.equal(await projectCard.getByRole("button", { name: "Installer", exact: true }).count(), 0);
  await projectCard.getByRole("button", { name: "NomadRent", exact: true }).click();
  await window.getByRole("heading", { name: "NomadRent", exact: true }).waitFor();
  assert.equal(await window.locator("#detail-action").count(), 0);
  await window.keyboard.press("Escape");
  await window.waitForFunction(() => document.activeElement?.textContent === "NomadRent");
  assert.equal(await projectSearch.inputValue(), "NomadRent");
  await projectSearch.fill("");
  await hero.waitFor();
  const sampleApp = window.locator('[data-app="sample-app"]');
  if (await sampleApp.count()) {
    await window.getByRole("tab", { name: "Applications", exact: true }).click();
    await sampleApp.waitFor();
    assert.equal(await hero.isVisible(), false);
    await window.locator("#search").fill("independante");
    await sampleApp.waitFor();
    await sampleApp.getByRole("button", { name: "Studio tiers" }).click();
    await window.locator("#detail-title").filter({ hasText: "Studio tiers" }).waitFor();
    await window.keyboard.press("Escape");
    assert.equal(await window.locator("#search").inputValue(), "independante");
    await window.getByRole("button", { name: "Effacer les filtres" }).waitFor({ state: "hidden" });
    await window.locator("#search").fill("");
    await window.getByRole("tab", { name: "Tout", exact: true }).click();
    await hero.waitFor();
  }
  await window.emulateMedia({ reducedMotion: "no-preference" });
  const frame = await waveform.evaluate((canvas) => canvas.toDataURL());
  await window.waitForFunction((previous) => document.querySelector("#waveform").toDataURL() !== previous, frame);
  const cover = hero.locator(".cover");
  await cover.hover();
  assert.notEqual(await cover.evaluate((art) => art.style.getPropertyValue("--art-x")), "");
  await window.evaluate(() => {
    document.getElementById("library-tab").click();
    document.getElementById("store-tab").click();
    document.getElementById("library-tab").click();
  });
  await window.getByRole("heading", { name: "Mes applications" }).waitFor();
  await window.getByRole("button", { name: "App Store", exact: true }).click();
  await hero.waitFor();
  const detailTrigger = hero.getByRole("button", { name: "Voir la fiche" });
  await detailTrigger.click();
  const detail = window.locator("#detail");
  await detail.getByRole("heading", { name: "TestMe" }).waitFor();
  await window.locator("html[data-scene-moving]").waitFor({ state: "detached" });
  if (process.env.KAYAX_TEST_SCENES) await window.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "fiche.png"), animations: "disabled" });
  await window.keyboard.press("Escape");
  await detail.waitFor({ state: "hidden" });
  await window.waitForFunction(() => document.activeElement?.id === "hero-detail");
  await window.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await waveform.evaluate(async (canvas) => {
    await new Promise((done) => requestAnimationFrame(done));
    const frozen = canvas.toDataURL();
    await new Promise((done) => setTimeout(done, 120));
    return canvas.toDataURL() === frozen;
  }), true);
  await hero.getByRole("button", { name: "Voir la fiche" }).click();
  await detail.getByRole("heading", { name: "TestMe" }).waitFor();
  await detail.getByRole("button", { name: "Retour", exact: true }).click();
  if (process.env.KAYAX_TEST_SCREENSHOT) await window.screenshot({ path: process.env.KAYAX_TEST_SCREENSHOT, animations: "disabled" });
  if (process.env.KAYAX_TEST_EN_SCREENSHOT) {
    await window.getByRole("button", { name: "EN", exact: true }).click();
    await hero.getByText("Get ready for your next interview.", { exact: true }).waitFor();
    await window.screenshot({ path: process.env.KAYAX_TEST_EN_SCREENSHOT, animations: "disabled" });
    await window.getByRole("button", { name: "FR", exact: true }).click();
  }
  failDownload = true;
  await hero.getByRole("button", { name: "Installer", exact: true }).click();
  await window.getByRole("alert").filter({ hasText: "L’action a échoué." }).waitFor();
  assert.equal(selectedApp, undefined);
  failDownload = false;
  slowDownload = true;
  await hero.getByRole("button", { name: "Installer", exact: true }).click();
  await hero.getByRole("progressbar").waitFor();
  if (process.env.KAYAX_TEST_SCENES) await window.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "installation.png") });
  await hero.getByRole("button", { name: "Ouvrir", exact: true }).waitFor();
  slowDownload = false;
  assert.equal(selectedApp, undefined);

  offlineCatalog = true;
  await window.getByRole("button", { name: "Actualiser le catalogue" }).click();
  await window.getByText("Catalogue hors ligne", { exact: true }).first().waitFor();
  await hero.getByRole("button", { name: "Ouvrir", exact: true }).waitFor();
  offlineCatalog = false;
  updatedCatalog = Boolean(updateRelease);
  await window.getByRole("button", { name: "Actualiser le catalogue" }).click();
  if (updatedCatalog) {
    await hero.getByRole("button", { name: "Mettre à jour", exact: true }).click();
    await hero.getByRole("button", { name: "Ouvrir", exact: true }).waitFor();
    assert.equal((await window.evaluate(() => window.kaya.action("installed")))[0].version, "1.5.1");
  }
  await window.getByRole("button", { name: "EN", exact: true }).click();
  const englishWindow = desktop.waitForEvent("window");
  await hero.getByRole("button", { name: "Open", exact: true }).click();
  const englishAgent = await englishWindow;
  englishAgent.on("pageerror", (error) => pageErrors.push(error.message));
  await englishAgent.getByRole("button", { name: /Job Interview/ }).click();
  await englishAgent.getByRole("heading", { name: "Prepare for your interview" }).waitFor();
  assert.equal(await englishAgent.title(), "TestMe");
  const englishNative = await desktop.browserWindow(englishAgent);
  await englishNative.evaluate((item) => item.setContentSize(710, 610));
  await englishAgent.waitForFunction(() => innerWidth <= 720);
  assert.equal(await englishAgent.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.KAYAX_TEST_SCENES) await englishAgent.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "preparation-en-compact.png"), animations: "disabled" });
  await englishAgent.close();
  await window.getByRole("button", { name: "FR", exact: true }).click();
  const pendingAgent = desktop.waitForEvent("window", { timeout: 10_000 }).catch(async (error) => {
    const failure = await window.locator("#notice").textContent();
    throw new Error(failure || error.message, { cause: error });
  });
  await hero.getByRole("button", { name: "Ouvrir", exact: true }).click();
  const agent = await pendingAgent;
  agent.on("pageerror", (error) => pageErrors.push(error.message));
  await agent.emulateMedia({ reducedMotion: "no-preference" });
  await agent.getByText("Le premier entraînement est offert.", { exact: false }).waitFor();
  await agent.getByRole("button", { name: new RegExp(categoryNames[category]) }).click();
  if (process.env.KAYAX_TEST_AGENT_SCREENSHOT) await agent.screenshot({ path: process.env.KAYAX_TEST_AGENT_SCREENSHOT, animations: "disabled" });
  if (isJob) {
    await agent.getByLabel("Intitulé du poste").fill("Chef de projet");
    const cv = await PDFDocument.create();
    cv.addPage().drawText("CV de test avec une experience en gestion de projet et une equipe de cinq personnes.");
    await cv.attach(randomBytes(6 * 1024 * 1024), "illustration.bin");
    const cvBytes = Buffer.from(await cv.save());
    assert.ok(cvBytes.length > 5 * 1024 * 1024);
    await agent.locator("#cv").setInputFiles({ name: "cv-volume.pdf", mimeType: "application/pdf", buffer: cvBytes });
  } else if (isLanguage) {
    await agent.getByLabel("Langue à pratiquer").selectOption("es");
    await agent.getByLabel("Votre niveau").selectOption("A2");
    assert.equal(await agent.getByLabel("Langue des corrections").inputValue(), "fr");
  } else if (isSubject) {
    const zip = new JSZip();
    zip.file("ppt/slides/slide1.xml", "<p:sld><a:p><a:r><a:t>La chlorophylle capte la lumière.</a:t></a:r></a:p></p:sld>");
    zip.file("ppt/slides/_rels/slide1.xml.rels", '<Relationships><Relationship Target="../notesSlides/notesSlide1.xml"/></Relationships>');
    zip.file("ppt/notesSlides/notesSlide1.xml", '<p:notes><p:sp><p:ph type="body"/><a:p><a:r><a:t>Insister sur les chloroplastes</a:t></a:r></a:p></p:sp></p:notes>');
    await agent.locator("#documents").setInputFiles([
      { name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Photosynthèse\nLa photosynthèse convertit l’énergie lumineuse en énergie chimique.") },
      { name: "cours.pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", buffer: await zip.generateAsync({ type: "nodebuffer" }) },
    ]);
    await agent.getByLabel("Durée").selectOption("10");
  } else {
    await agent.getByLabel("Nom du projet").fill("Atelier solaire");
    await agent.getByLabel("Décrivez votre projet").fill("Un atelier solaire pour les copropriétés avec un prototype déjà testé.");
  }
  await agent.getByRole("button", { name: labels.prepare }).click();
  await agent.getByRole("heading", { name: "Prêt à vous entraîner ?" }).waitFor();
  if (isLanguage) await agent.locator("#ready-details").getByText("Les vacances").waitFor();
  if (isSubject) await agent.locator("#ready-details").getByText("Phase claire").waitFor();
  await agent.locator("html[data-scene-moving]").waitFor({ state: "detached" });
  if (process.env.KAYAX_TEST_SCENES) await agent.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "pret.png"), animations: "disabled" });

  await agent.evaluate(() => {
    window.actualMicrophone = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Denied", "NotAllowedError"));
  });
  const start = agent.getByRole("button", { name: labels.start });
  await start.click();
  await agent.getByRole("alert").filter({ hasText: "Le micro est inaccessible" }).waitFor();
  await agent.evaluate(() => { navigator.mediaDevices.getUserMedia = window.actualMicrophone; });
  let rejectedOnce = false;
  await agent.routeWebSocket("wss://generativelanguage.googleapis.com/**", (socket) => {
    if (!rejectedOnce) {
      rejectedOnce = true;
      socket.close({ code: 1011, reason: "Temporary service interruption" });
      return;
    }
    socket.onMessage((message) => {
      const payload = JSON.parse(message);
      if (payload.setup) socket.send(JSON.stringify({ setupComplete: {} }));
      if (payload.realtimeInput?.audio && !sentInterviewAudio) {
        sentInterviewAudio = true;
        socket.send(JSON.stringify({ serverContent: { inputTranscription: { text: "J’ai guidé une équipe." }, outputTranscription: { text: "Pouvez-vous préciser ?" }, turnComplete: true } }));
      }
    });
  });
  await start.click();
  await agent.getByRole("alert").filter({ hasText: "TestMe est temporairement indisponible" }).waitFor();
  await start.click();
  await agent.locator("#transcript").getByText("J’ai guidé une équipe.", { exact: false }).waitFor();
  await agent.locator("html[data-scene-moving]").waitFor({ state: "detached" });
  await agent.waitForFunction(() => {
    const meter = document.querySelector(".audio-display");
    return Number(meter.style.getPropertyValue("--volume")) > 0
      && getComputedStyle(meter.querySelector(".orbit")).transform !== "matrix(1, 0, 0, 1, 0, 0)";
  });
  if (process.env.KAYAX_TEST_LIVE_SCREENSHOT) await agent.screenshot({ path: process.env.KAYAX_TEST_LIVE_SCREENSHOT, animations: "disabled" });
  await Promise.all([
    agent.waitForFunction(() => document.getAnimations().some((effect) => effect.animationName === "shade-out")),
    agent.getByRole("button", { name: "Terminer et voir le bilan" }).click(),
  ]);
  await agent.getByText("Gemini met trop de temps à répondre.", { exact: false }).waitFor();
  await agent.getByRole("button", { name: "Réessayer le bilan" }).click();
  await agent.getByText("Bilan de votre entretien.", { exact: true }).waitFor();
  if (isLanguage) await agent.getByText("He guiado a un equipo.", { exact: true }).waitFor();
  if (isSubject) await agent.getByText("Non abordé", { exact: true }).waitFor();
  await agent.locator("html[data-scene-moving]").waitFor({ state: "detached" });
  if (process.env.KAYAX_TEST_SCENES) await agent.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "bilan.png"), animations: "disabled" });
  assert.equal(authenticatedRequests, 6);
  assert.equal(reconnectAttempts, 2);
  assert.equal(reportAttempts, 2);
  assert.equal(sentInterviewAudio, true);

  await agent.getByRole("button", { name: labels.restart }).click();
  await agent.getByRole("alert").filter({ hasText: "connectez-vous ou créez un compte gratuit" }).waitFor();
  await agent.locator("#back-to-categories").click();
  await agent.getByRole("button", { name: isJob ? /Business Pitch/ : /Job Interview/ }).click();
  await agent.getByRole("alert").filter({ hasText: "connectez-vous ou créez un compte gratuit" }).waitFor();
  assert.equal(await agent.locator("#prepare-form").evaluate((form) => form.checkValidity()), false);
  await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
  const pendingAccount = desktop.waitForEvent("window");
  await agent.locator("#prepare-action").click();
  const account = await pendingAccount;
  await account.getByRole("link", { name: "Reprendre l’entretien" }).click();
  await agent.getByText("Votre accès IA est prêt.").waitFor();
  assert.match(await window.evaluate(() => window.kaya.action("install", "vibetest", "fr").then(() => "", (error) => String(error.message))), /APP_CLOSE_FIRST/);
  await agent.close();
  await window.waitForFunction(() => document.activeElement?.id === "hero-action");
  await window.getByRole("button", { name: "Mes applications" }).click();
  await window.getByRole("heading", { name: "Mes applications" }).waitFor();
  await window.locator("html[data-scene-moving]").waitFor({ state: "detached" });
  if (process.env.KAYAX_TEST_SCENES) await window.screenshot({ path: join(process.env.KAYAX_TEST_SCENES, "bibliotheque.png"), animations: "disabled" });
  await window.getByRole("button", { name: "Désinstaller", exact: true }).click();
  await window.getByRole("dialog").getByRole("button", { name: "Désinstaller" }).click();
  await window.getByText("Votre bibliothèque est vide").waitFor();
  await window.getByRole("button", { name: "Explorer le store" }).click();
  if (await sampleApp.count()) {
    await sampleApp.getByRole("button", { name: "Installer", exact: true }).click();
    const thirdParty = desktop.waitForEvent("window");
    await sampleApp.getByRole("button", { name: "Ouvrir", exact: true }).click();
    const opened = await thirdParty;
    await opened.getByRole("heading", { name: "Studio tiers" }).waitFor();
    await opened.close();
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(blockedStyles, []);
  console.log("Windows store, independent installation, microphone denial, audio, report, personal key transition and removal passed.");
} finally {
  await desktop?.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 });
}

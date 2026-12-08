import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { Detection } from "../app_store/VibeDetector/contracts";

async function main() {
  const temp = mkdtempSync(path.join(tmpdir(), "vibedetector-browser-"));
  const origin = "http://127.0.0.1:3035";
  Object.assign(process.env, {
    KAYAX_ACCOUNT_DB_PATH: path.join(temp, "accounts.sqlite"), VIBETEST_DB_PATH: path.join(temp, "vibetest.sqlite"), PUBLIC_REVIEWS_DB_PATH: path.join(temp, "reviews.sqlite"),
    BETTER_AUTH_URL: origin, NEXT_PUBLIC_SITE_URL: origin, BETTER_AUTH_SECRET: "isolated-browser-test-secret-at-least-32-characters", BREVO_API_KEY: "",
    VIBETEST_SIGNING_SECRET: "isolated-browser-test-signing-secret-at-least-32", KAYAX_ANALYTICS_ENABLED: "false",
    VIBEDETECTOR_ENABLED: "true", VIBEDETECTOR_TESTER_EMAILS: "tester@example.test", OPENROUTER_API_KEY: "mock-not-live",
    VIBEDETECTOR_WORKER_TOKEN: "isolated-browser-worker-token-at-least-32", VIBEDETECTOR_WORKER_URL: "http://127.0.0.1:3036",
    VIBEDETECTOR_DB_PATH: path.join(temp, "detector.sqlite"), KAYAX_NEXT_DIST_DIR: ".next-vibedetector-browser",
  });
  const { auth } = await import("../lib/auth");
  const { accountDb } = await import("../lib/account-db");
  const { getMigrations } = await import("better-auth/db/migration");
  const { hashPassword } = await import("better-auth/crypto");
  await (await getMigrations(auth.options)).runMigrations();
  const db = accountDb();
  const password = "test-password-private-123";
  db.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,acquisitionSource,newsletterConsent) VALUES (?,?,?,?,?,?,?,?)").run("browser-tester", "Tester", "tester@example.test", 1, Date.now(), Date.now(), "internet", 0);
  db.prepare("INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?)").run("browser-account", "browser-tester", "credential", "browser-tester", await hashPassword(password), Date.now(), Date.now());
  const health = createServer((_, response) => { response.setHeader("Content-Type", "application/json"); response.end('{"ready":true}'); });
  await new Promise<void>(resolve => health.listen(3036, "127.0.0.1", resolve));
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3035", "--hostname", "127.0.0.1"], { env: process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = ""; child.stdout.on("data", data => { output = (output + data).slice(-4000); }); child.stderr.on("data", data => { output = (output + data).slice(-4000); });
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    for (let i = 0; i < 90; i++) {
      try { const response = await fetch(`${origin}/fr/labs/vibedetector`, { signal: AbortSignal.timeout(1500) }); if (response.ok) break; } catch { /* Waiting for dev compiler. */ }
      if (i === 89) throw new Error(`Preview failed: ${output}`);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors: string[] = []; page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(`${origin}/fr/labs/vibedetector`);
    await page.getByRole("heading", { name: "VibeDetector", exact: true }).waitFor();
    await page.getByText("MVP · tests locaux sans quota", { exact: true }).waitFor();
    const denied = await context.request.post(`${origin}/api/vibedetector/analyze`, { headers: { origin: "https://other.example" }, multipart: { image: { name: "fixture.png", mimeType: "image/png", buffer: Buffer.from("invalid") } } });
    assert.equal(denied.status(), 403);
    await page.getByRole("heading", { name: "VibeDetector", exact: true }).waitFor();
    const result: Detection = {
      id: "12345678-1234-4234-8234-123456789abc", verdict: "edited", calibrated: false, createdAt: new Date().toISOString(), elapsedMs: 1250,
      width: 900, height: 900, model: "cloudflare/clef", embeddingModel: "google/gemini-embedding-2", referenceCount: 0, neighbors: [],
      regions: [{ x: 0, y: 0, width: 1 / 3, height: 1 / 3, score: 0.95 }], signals: ["regional_disagreement"], warnings: ["uncalibrated", "regions_experimental", "reference_corpus_small"],
      diagnostics: { global: 0.5, probabilities: { real: 0.01, generated: 0.01, edited: 0.97, uncertain: 0.01 }, statistics: { noise: 0.01, blockiness: 0.01, highFrequency: 0.2, dctHighFrequency: 0.1 }, provenance: { exifPresent: false, cameraDeclared: false, c2pa: "unavailable", aiDeclared: false }, costUsd: null },
    };
    let feedback: unknown;
    let finishFeedback: (() => void) | undefined;
    await page.route("**/api/vibedetector/analyze", (route: { fulfill: (o: unknown) => Promise<void> }) => route.fulfill({ json: result }));
    await page.route("**/api/vibedetector/feedback", async (route: { request: () => { postDataJSON: () => unknown }; fulfill: (o: unknown) => Promise<void> }) => { feedback = route.request().postDataJSON(); await new Promise<void>(resolve => { finishFeedback = resolve; }); await route.fulfill({ json: { ok: true } }); });
    // Browser-created PNG fixture: visual/UI test only, no real model call.
    const png = await page.evaluate(() => { const canvas = document.createElement("canvas"); canvas.width = 900; canvas.height = 900; const c = canvas.getContext("2d")!; const gradient = c.createLinearGradient(0, 0, 900, 900); gradient.addColorStop(0, "#8e96ff"); gradient.addColorStop(1, "#e7e3da"); c.fillStyle = gradient; c.fillRect(0, 0, 900, 900); c.fillStyle = "#0d0e12"; c.fillRect(300, 300, 300, 300); return canvas.toDataURL("image/png").split(",")[1]; });
    const image = { name: "controlled-fixture.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
    await page.locator('input[type="file"]').setInputFiles(image);
    await page.getByRole("button", { name: "Analyser l’image" }).click();
    await page.getByRole("heading", { name: "Modification partielle suspectée" }).waitFor();
    await page.getByLabel("Afficher les régions suspectes en orange").check();
    assert(await page.getByRole("button", { name: "Enregistrer mon retour" }).isDisabled(), "Ground truth must be explicitly selected");
    await page.getByLabel("Retouchée par IA", { exact: true }).check();
    await page.getByRole("button", { name: "Enregistrer mon retour" }).click();
    await page.getByRole("button", { name: "Enregistrement…" }).waitFor();
    assert(await page.locator('input[type="file"]').isDisabled(), "Cannot replace the image during feedback saving");
    assert(await page.getByRole("button", { name: "Analyser l’image" }).isDisabled());
    assert(await page.getByLabel("Retouchée par IA", { exact: true }).isDisabled(), "Pending feedback cannot change");
    assert(await page.locator("textarea").isDisabled());
    for (let i = 0; !finishFeedback && i < 50; i++) await page.waitForTimeout(50);
    assert(finishFeedback, "Feedback request reached the mock provider");
    finishFeedback();
    await page.getByRole("button", { name: "Retour enregistré" }).waitFor();
    assert.deepEqual(feedback, { id: result.id, truth: "edited", note: "" });
    const screenshots = path.resolve(".data/vibedetector-preview"); mkdirSync(screenshots, { recursive: true });
    await page.screenshot({ path: path.join(screenshots, "desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(screenshots, "mobile.png"), fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "No horizontal overflow on mobile");
    await page.getByRole("button", { name: "Analyser l’image" }).click();
    await page.getByRole("heading", { name: "Modification partielle suspectée" }).waitFor();
    assert(await page.getByRole("button", { name: "Enregistrer mon retour" }).isDisabled(), "A repeated analysis requires a fresh ground-truth choice");
    assert(!(await page.getByLabel("Retouchée par IA", { exact: true }).isChecked()));
    await page.goto(`${origin}/en/labs/vibedetector`);
    await page.locator('input[type="file"]').setInputFiles(image);
    await page.getByRole("button", { name: "Analyze image" }).click();
    await page.getByRole("heading", { name: "Possible local AI editing" }).waitFor();
    await page.route("**/api/vibedetector/analyze", (route: { fulfill: (o: unknown) => Promise<void> }) => route.fulfill({ json: {
      ...result, basis: "metadata", verdict: "generated", model: "metadata:xmp+c2patool", embeddingModel: "not_used", regions: [],
      signals: ["metadata_ai_declaration"], warnings: ["metadata_declaration_unverified"],
      diagnostics: { ...result.diagnostics, global: null, probabilities: null, statistics: null, costUsd: 0 },
    } }));
    await page.getByRole("button", { name: "Analyze image" }).click();
    await page.getByRole("heading", { name: "AI generation declared in the file" }).waitFor();
    assert.equal(await page.getByLabel("Show suspicious regions in orange").count(), 0, "Metadata-only analysis has no fabricated pixel regions");
    assert.deepEqual(errors, []);
    console.log("VibeDetector browser: local access, CSRF denial, upload, feedback, FR/EN, mobile and metadata-only disclosure passed (mock analysis).");
    console.log(`Screenshots: ${screenshots}`);
    await context.close();
  } finally {
    await browser?.close();
    child.kill();
    health.close();
    db.close();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Six ordered corpus files: native CV, guide, course, raster page, vector page, report.
const files = process.argv.slice(2);
assert.equal(files.length, 6, "Supply the six corpus PDF paths; originals are never overwritten");
const directory = mkdtempSync(path.join(os.tmpdir(), "vibepdf-release-"));
const source = name => ["--conditions=react-server", "--import", "tsx", `deploy/${name}.ts`];
const live = name => ["--env-file=.env.local", ...source(name)];
const suites = [
  ...["test-vibepdf", "test-vibepdf-elements", "test-vibepdf-agent", "test-vibepdf-keys", "test-vibepdf-agent-context", "test-vibepdf-ocr", "test-vibepdf-design", "test-vibepdf-design-provider"].map(name => ({ name, args: source(name) })),
  { name: "test-vibepdf-corpus", args: ["--import", "tsx", "deploy/test-vibepdf-corpus.ts", ...files] },
  ...["test-vibepdf-browser", "test-vibepdf-local-browser", "test-vibepdf-agent-browser", "test-vibepdf-signature-browser", "test-vibepdf-elements-browser"].map(name => ({ name, args: [`deploy/${name}.mjs`] })),
  {name:"test-vibepdf-autonomous-browser",args:["--conditions=react-server","--import","tsx","deploy/test-vibepdf-autonomous-browser.mjs"]},
  {name:"test-vibepdf-autonomous-live",args:["--conditions=react-server","--import","tsx","deploy/test-vibepdf-autonomous-browser.mjs","--live"]},
  ...["test-vibepdf-keys-live", "test-vibepdf-agent-live", "test-vibepdf-live"].map(name => ({ name, args: live(name) })),
  { name: "test-vibepdf-agent-live-browser", args: ["deploy/test-vibepdf-agent-live-browser.mjs"] },
  { name: "test-vibepdf-corpus-browser", args: ["--import", "tsx", "deploy/test-vibepdf-corpus-browser.mjs", ...files, files[3]] },
];
const results = [];
console.log(`Validation artifacts: ${directory}`);
for (const suite of suites) {
  if (suite.name === "test-vibepdf-browser") {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try { ready = (await fetch(new URL("/api/vibepdf/session", process.env.VIBEPDF_TEST_URL || "http://localhost:3029"), { signal: AbortSignal.timeout(3000) })).ok; } catch {}
      if (ready) break;
      await delay(3000);
    }
    assert(ready, "Start the VibePDF server before running browser suites");
  }
  const start = Date.now();
  // Ensure a previous filtered debug run cannot silently omit corpus scenarios.
  const env = { ...process.env }; delete env.VIBEPDF_CORPUS_INDICES;
  const result = spawnSync(process.execPath, suite.args, { env, encoding: "utf8", timeout: 900000, maxBuffer: 16 * 1024 * 1024 });
  const log = `${result.stdout || ""}${result.stderr || ""}${result.error ? `\n${result.error.message}` : ""}`;
  writeFileSync(path.join(directory, `${suite.name}.log`), log);
  const passed = result.status === 0 && !result.error;
  results.push({ name: suite.name, status: passed ? "PASS" : "FAIL", durationMs: Date.now() - start });
  writeFileSync(path.join(directory, "report.json"), JSON.stringify({ total: suites.length, passed: results.filter(r => r.status === "PASS").length, results }, null, 2));
  console.log(`${passed ? "PASS" : "FAIL"} ${results.length}/${suites.length}: ${suite.name}`);
  if (!passed) { console.error(log); process.exitCode = 1; break; }
}
if (!process.exitCode) console.log(`PASS: ${results.length}/${suites.length} suites, including real Gemini and all seven corpus scenarios (${directory})`);

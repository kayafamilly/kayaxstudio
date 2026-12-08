import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { type Forensic, probabilitiesSchema, referenceManifestSchema } from "../app_store/VibeDetector/contracts";
import { fuse, cosine } from "../app_store/VibeDetector/fusion";

async function main() {
const directory = mkdtempSync(path.join(tmpdir(), "vibedetector-test-"));
process.env.VIBEDETECTOR_DB_PATH = path.join(directory, "detector.sqlite");
process.env.KAYAX_ACCOUNT_DB_PATH = path.join(directory, "accounts.sqlite");
process.env.BETTER_AUTH_SECRET = "isolated-detector-test-secret-at-least-32-characters";
process.env.OPENROUTER_API_KEY = "test-not-a-live-key";
process.env.VIBEDETECTOR_WORKER_TOKEN = "isolated-worker-test-token-at-least-32-characters";
process.env.VIBEDETECTOR_ENABLED = "true";
process.env.VIBEDETECTOR_TESTER_EMAILS = "tester@example.test";
process.env.VIBEDETECTOR_DAILY_LIMIT = "50";
process.env.VIBEDETECTOR_USER_DAILY_LIMIT = "20";

const { embedImage, decide, inspectImage, localConfig, EMBEDDING_MODEL } = await import("../app_store/VibeDetector/providers");
const { detectorDb, reserve, release, nearest, addReference, saveFeedback, exportRuns } = await import("../app_store/VibeDetector/store");
const { testerAllowed, requireTester, detectorError } = await import("../app_store/VibeDetector/access");
const { analyze } = await import("../app_store/VibeDetector/analyze");
const { csvCell } = await import("../app/api/vibedetector/export/route");
const { POST: analyzeRoute } = await import("../app/api/vibedetector/analyze/route");
const { NextRequest } = await import("next/server");
const { isLocalTestRequest, LOCAL_TESTER_ID } = await import("../app_store/VibeDetector/local-testing");

const p = { real: 0.93, generated: 0.02, edited: 0.02, uncertain: 0.03 };
const forensic: Forensic = { width: 900, height: 900, image: "data:image/jpeg;base64,dGVzdA==", global: 0.05, regions: Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) / 3, y: Math.floor(i / 3) / 3, width: 1 / 3, height: 1 / 3, score: 0.1 })), statistics: { noise: 0.03, highFrequency: 0.2, dctHighFrequency: 0.1, blockiness: 0.04 }, provenance: { exifPresent: false, cameraDeclared: false, c2pa: "unavailable", aiDeclared: false }, model: "UnivFD-test" };
assert.equal(fuse(forensic, p).verdict, "uncertain", "Agreement with a low detector response is not proof of a real photo");
assert(fuse(forensic, p).warnings.includes("authenticity_unverified"));
assert(!fuse(forensic, p).signals.includes("pixel_real"));
assert.equal(fuse({ ...forensic, global: 0.95 }, p).verdict, "uncertain", "Contradiction must abstain");
assert.equal(fuse(forensic, { real: 0.1, generated: 0.85, edited: 0.02, uncertain: 0.03 }).verdict, "uncertain", "Clef cannot accuse a real image alone");
assert.equal(fuse({ ...forensic, global: 0.95, regions: forensic.regions.map(r => ({ ...r, score: 0.95 })) }, { real: 0.02, generated: 0.93, edited: 0.02, uncertain: 0.03 }).verdict, "generated");
assert.equal(fuse({ ...forensic, global: 0.95 }, { real: 0.02, generated: 0.93, edited: 0.02, uncertain: 0.03 }).verdict, "uncertain", "A generated center alone does not establish full-image generation");
assert.equal(fuse({ ...forensic, regions: forensic.regions.map((r, i) => ({ ...r, score: i === 0 ? 0.95 : 0.1 })) }, { real: 0.02, generated: 0.02, edited: 0.93, uncertain: 0.03 }).verdict, "edited");
assert.equal(fuse(forensic, { real: 0.02, generated: 0.02, edited: 0.93, uncertain: 0.03 }).verdict, "uncertain");
assert.equal(fuse({ ...forensic, provenance: { ...forensic.provenance, aiDeclared: true } }, p).verdict, "uncertain");
assert.equal(probabilitiesSchema.safeParse({ ...p, real: Number.NaN }).success, false);
assert.equal(probabilitiesSchema.safeParse({ ...p, real: 0.1 }).success, false);
assert.equal(referenceManifestSchema.safeParse([{ file: "x", label: "real", source: "source" }]).success, false, "Rights statement required");
assert.equal(cosine([1, 0], [1, 0]), 1);
assert.equal(cosine([0, 0], [1, 0]), 0);
assert(testerAllowed("TESTER@example.test", true));
assert(!testerAllowed("outsider@example.test", true));
assert(!testerAllowed("tester@example.test", false));
process.env.VIBEDETECTOR_ENABLED = "false";
assert(!testerAllowed("tester@example.test", true));
process.env.VIBEDETECTOR_ENABLED = "true";
await assert.rejects(requireTester(new Headers()), /SIGN_IN_REQUIRED/);
const unauthorizedForm = new FormData(); unauthorizedForm.set("image", new Blob(["x"], { type: "image/png" }), "x.png");
const unauthorized = await analyzeRoute(new NextRequest("http://localhost/api/vibedetector/analyze", { method: "POST", headers: { origin: "http://localhost", host: "localhost" }, body: unauthorizedForm }));
assert.equal(unauthorized.status, 401, "API cannot be bypassed via direct upload");
const crossOrigin = await analyzeRoute(new NextRequest("http://localhost/api/vibedetector/analyze", { method: "POST", headers: { origin: "https://evil.example", host: "localhost" } }));
assert.equal(crossOrigin.status, 403);
process.env.VIBEDETECTOR_WORKER_URL = "https://public.example";
assert.throws(localConfig, /NOT_CONFIGURED/);
delete process.env.VIBEDETECTOR_WORKER_URL;

let calls: { url: string; body: Record<string, unknown> }[] = [];
const mocked: typeof fetch = async (url, init) => {
  const address = String(url);
  if (address.includes("127.0.0.1")) return Response.json(forensic);
  const body = JSON.parse(String(init?.body)); calls.push({ url: address, body });
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer test-not-a-live-key");
  if (address.endsWith("/embeddings")) return Response.json({ data: [{ index: 0, embedding: Array(768).fill(0.1) }], usage: { cost: 0.001 } });
  assert.equal(address, "https://openrouter.ai/api/alpha/decisions");
  assert.deepEqual((body.state as unknown[])[1], { type: "image_url", image_url: { url: forensic.image } });
  assert.equal(body.images, undefined);
  assert(!JSON.stringify(body.state).includes("secret-image-name"));
  return Response.json({ answers: { origin: { probabilities: p } }, usage: { cost: 0.002 } });
};
assert.equal((await inspectImage(new Uint8Array([1]), mocked)).global, 0.05);
const embedded = await embedImage(forensic.image, mocked);
assert.equal(embedded.vector.length, 768);
assert.equal((calls[0].body.input as { content: { type: string }[] }[])[0].content[0].type, "image_url");
await decide(forensic, [], mocked);
await assert.rejects(embedImage(forensic.image, async () => Response.json({ data: [{ index: 0, embedding: ["bad"] }] })), /INVALID_PROVIDER_RESPONSE/);
await assert.rejects(embedImage(forensic.image, async () => Response.json({ data: {} })), /INVALID_PROVIDER_RESPONSE/);
await assert.rejects(embedImage(forensic.image, async () => Response.json({ data: [null] })), /INVALID_PROVIDER_RESPONSE/);
await assert.rejects(inspectImage(new Uint8Array([1]), async () => new Response("not JSON")), /LOCAL_ENGINE_UNAVAILABLE/);
await assert.rejects(decide(forensic, [], async () => Response.json({ answers: {} })), /INVALID_PROVIDER_RESPONSE/);
await assert.rejects(embedImage(forensic.image, async () => new Response("sensitive-provider-body", { status: 429 })), /PROVIDER_QUOTA/);
assert.equal((await detectorError(new Error("sensitive key and image" )).json()).error, "SERVICE_UNAVAILABLE");

const bytes = new Uint8Array([1, 2, 3]);
const hash = createHash("sha256").update(bytes).digest("hex");
addReference(hash, EMBEDDING_MODEL, "generated", "same image", "owned", embedded.vector);
addReference("other", EMBEDDING_MODEL, "real", "licensed source", "owned", embedded.vector);
assert.equal(nearest(embedded.vector, EMBEDDING_MODEL, hash).count, 1, "Exclude exact image from reference comparison");
const originalFetch = globalThis.fetch;
globalThis.fetch = mocked;
try {
  calls = [];
  const result = await analyze(bytes, "tester-a");
  assert.equal(result.verdict, "uncertain");
  assert.equal(result.calibrated, false);
  assert.equal(result.diagnostics.costUsd, 0.003);
  assert.equal(calls.length, 2, "Exactly two paid calls per completed analysis");
  assert.equal(exportRuns("tester-b").length, 0);
  assert.throws(() => saveFeedback("tester-b", result.id, "real", ""), /NOT_FOUND/);
  saveFeedback("tester-a", result.id, "real", "=HYPERLINK(\"https://example.test\")");
  assert.equal(exportRuns("tester-a")[0].truth, "real");
  assert(!JSON.stringify(exportRuns("tester-a")).includes("data:image"), "Never persist images");
  const sharedKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  let metadataCalls = 0;
  globalThis.fetch = async url => {
    assert(String(url).endsWith("/metadata"), "Explicit metadata must bypass pixel inference and all paid providers");
    metadataCalls++;
    return Response.json({ width: 900, height: 900, provenance: { ...forensic.provenance, metadataOrigin: "generated", metadataSources: ["xmp"] } });
  };
  try {
    const declared = await analyze(bytes, "metadata-tester");
    assert.equal(declared.basis, "metadata");
    assert.equal(declared.verdict, "generated");
    assert.equal(declared.diagnostics.global, null, "Never fabricate a pixel score for metadata-only analysis");
    assert.equal(declared.diagnostics.probabilities, null);
    assert.equal(declared.diagnostics.costUsd, 0);
    assert(declared.warnings.includes("metadata_declaration_unverified"));
    assert.equal(metadataCalls, 1);
  } finally { process.env.OPENROUTER_API_KEY = sharedKey; globalThis.fetch = mocked; }
  const held = randomUUID(); reserve(held, "tester-a", "hash");
  assert.throws(() => reserve(randomUUID(), "tester-a", "hash"), /DETECTOR_BUSY/);
  release(held);
  const beforeFailure = (detectorDb().prepare("SELECT count(*) n FROM detector_run").get() as { n: number }).n;
  globalThis.fetch = async () => new Response("", { status: 503 });
  await assert.rejects(analyze(bytes, "tester-a"), /LOCAL_ENGINE_UNAVAILABLE/);
  assert.equal((detectorDb().prepare("SELECT count(*) n FROM detector_run").get() as { n: number }).n, beforeFailure + 1, "Failure remains counted");
  assert.equal(detectorDb().prepare("SELECT 1 FROM detector_lock").get(), undefined, "Failure releases lease");
  process.env.VIBEDETECTOR_DAILY_LIMIT = "1";
  assert.throws(() => reserve(randomUUID(), "tester-c", "hash"), /DAILY_LIMIT/);
  const previousNodeEnv = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: "development", VIBEDETECTOR_ENABLED: "false", VIBEDETECTOR_TESTER_EMAILS: "" });
  try {
    const localHeaders = new Headers({ host: "127.0.0.1:3037" });
    assert.equal((await requireTester(localHeaders)).id, LOCAL_TESTER_ID, "Local testing needs no account or email");
    for (const host of ["public.example", "127.0.0.1.example", "localhost@evil.example"]) assert(!isLocalTestRequest(new Headers({ host })));
    assert(!isLocalTestRequest(new Headers({ host: "localhost:3037", "x-forwarded-host": "public.example" })));
    assert(!isLocalTestRequest(new Headers({ host: "localhost:3037", "x-forwarded-for": "203.0.113.1" })));
    for (let i = 0; i < 25; i++) { const id = randomUUID(); reserve(id, LOCAL_TESTER_ID, "local-hash"); release(id); }
    Object.assign(process.env, { NODE_ENV: "production" });
    assert(!isLocalTestRequest(localHeaders), "Production never enables local access bypass");
    await assert.rejects(requireTester(localHeaders), /SIGN_IN_REQUIRED/);
    assert.throws(() => reserve(randomUUID(), LOCAL_TESTER_ID, "local-hash"), /DAILY_LIMIT/, "Production keeps quotas");
  } finally {
    if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: previousNodeEnv });
  }
} finally { globalThis.fetch = originalFetch; detectorDb().close(); }
assert(csvCell("=HYPERLINK(\"x\")").startsWith('"\''));
assert(csvCell("\t+1").startsWith('"\''));
assert.equal(csvCell('hello,"world"'), '"hello,""world"""');
console.log("VibeDetector: fusion, API payloads, access denial, isolation, quota, reference exclusion and failure tests passed (mock providers; no paid calls).");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

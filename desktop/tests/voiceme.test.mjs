import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { atomicWrite, readBundle } from "../engine/packages.mjs";
import { downloadVerified, modelFiles, modelPaths, readModelCatalog } from "../engine/voiceme-assets.mjs";
import { createVoiceMe, wavDuration } from "../engine/voiceme.mjs";

test("only VoiceMe may use the local synthesis permission", async () => {
  const manifest = JSON.parse(await readFile(new URL("../agents/voiceme/manifest.json", import.meta.url)));
  const model = Object.fromEntries(Object.entries(modelFiles).map(([name, size]) => [name, { size, sha256: "0".repeat(64) }]));
  const models = Buffer.from(JSON.stringify({ fr: model, en: model })).toString("base64");
  const bundle = { format: 1, ...manifest, files: { "index.html": "YQ==", "models.json": models } };
  function verify(id) {
    const data = Buffer.from(JSON.stringify({ ...bundle, id }));
    return readBundle(data, { ...manifest, id, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") });
  }
  assert.equal(verify("voiceme").id, "voiceme");
  assert.throws(() => verify("sample-agent"), /INVALID_PACKAGE/);
  assert.throws(() => readModelCatalog(JSON.stringify({ fr: model })), /INVALID_PACKAGE/);
});

test("WAV validation measures playback duration and rejects truncated or differently formatted audio", () => {
  const wav = Buffer.alloc(48044);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(48000, 40);
  assert.equal(wavDuration(wav), 1);
  assert.throws(() => wavDuration(wav.subarray(0, -1)), /INVALID_AUDIO/);
  wav.writeUInt32LE(16000, 24);
  assert.throws(() => wavDuration(wav), /INVALID_AUDIO/);
});

test("profile removal is scoped to the selected model and leaves other languages on disk", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "kayax-voiceme-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const voice = createVoiceMe({ root });
  for (const language of ["fr", "en"]) {
    const path = modelPaths(root, language);
    await mkdir(path.directory, { recursive: true });
    await writeFile(path.profile, "voice-test");
  }
  assert.deepEqual(await voice.invoke("status", { language: "fr" }), { ready: false, voice: true, drafting: false });
  assert.deepEqual(await voice.invoke("delete", { language: "../en" }), { error: "INVALID_INPUT" });
  assert.deepEqual(await voice.invoke("delete", { language: "fr" }), { voice: false });
  assert.equal((await voice.invoke("status", { language: "en" })).voice, true);
  assert.deepEqual(await voice.invoke("generate", { language: "fr", text: "Bonjour.", tone: "neutral" }), { error: "MODEL_REQUIRED" });
  assert.deepEqual(await voice.invoke("draft", { prompt: "Bonjour." }), { error: "DRAFT_UNAVAILABLE" });
});

test("a model retry replaces a corrupt transfer only after its digest matches", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "kayax-voiceme-download-"));
  const target = join(root, "local.yaml");
  const good = Buffer.from("valid");
  const descriptor = { size: good.length, sha256: createHash("sha256").update(good).digest("hex") };
  let payload = Buffer.from("wrong");
  const server = createServer((_request, response) => response.end(payload));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  await assert.rejects(downloadVerified(url, target, AbortSignal.timeout(5000), descriptor), /DOWNLOAD_FAILED/);
  assert.deepEqual(await readdir(root), []);
  payload = good;
  await downloadVerified(url, target, AbortSignal.timeout(5000), descriptor);
  payload = Buffer.from("wrong");
  await assert.rejects(downloadVerified(url, target, AbortSignal.timeout(5000), descriptor), /DOWNLOAD_FAILED/);
  assert.deepEqual(await readFile(target), good);
});

test("canceling an atomic export leaves the prior WAV intact", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "kayax-voiceme-save-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "export.wav");
  await writeFile(target, "original export");
  await assert.rejects(atomicWrite(target, "replacement", AbortSignal.abort()), { name: "AbortError" });
  assert.equal(await readFile(target, "utf8"), "original export");
  assert.deepEqual(await readdir(root), ["export.wav"]);
});

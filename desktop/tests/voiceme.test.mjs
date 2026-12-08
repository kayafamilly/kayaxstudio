import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { atomicWrite, readBundle } from "../engine/packages.mjs";
import { downloadVerified, modelFiles, modelPaths, qualityFiles, readModelCatalog } from "../engine/voiceme-assets.mjs";
import { createVoiceMe, wavDuration } from "../engine/voiceme.mjs";
import { compareVoiceTranscript, generateVerifiedVoice, voiceBlocks } from "../engine/voiceme-quality.mjs";
import { encodeWav } from "../engine/voiceme-wav.mjs";

test("only VoiceMe may use the local synthesis permission", async () => {
  const manifest = JSON.parse(await readFile(new URL("../agents/voiceme/manifest.json", import.meta.url)));
  const model = Object.fromEntries(Object.entries(modelFiles).map(([name, size]) => [name, { size, sha256: "0".repeat(64) }]));
  const quality = Object.fromEntries(Object.keys(qualityFiles).map((name) => [name, { size: 1, sha256: "0".repeat(64) }]));
  const models = Buffer.from(JSON.stringify({ fr: model, en: model, quality })).toString("base64");
  const bundle = { format: 1, ...manifest, files: { "index.html": "YQ==", "models.json": models } };
  function verify(id) {
    const data = Buffer.from(JSON.stringify({ ...bundle, id }));
    return readBundle(data, { ...manifest, id, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") });
  }
  assert.equal(verify("voiceme").id, "voiceme");
  assert.throws(() => verify("sample-agent"), /INVALID_PACKAGE/);
  assert.throws(() => readModelCatalog(JSON.stringify({ fr: model })), /INVALID_PACKAGE/);
  assert.throws(() => readModelCatalog(JSON.stringify({ fr: model, en: model, quality: {} })), /INVALID_PACKAGE/);
});

test("segments keep short replies in context and bound scripts with repeated short phrases", () => {
  const text = "Les outils peuvent-ils remplacer tout notre travail quotidien ? Probablement pas.\n\nAbsolument ! Cette phrase appartient au deuxième paragraphe.";
  assert.deepEqual(voiceBlocks(text, "fr"), [
    { text: "Les outils peuvent-ils remplacer tout notre travail quotidien ? Probablement pas.", paragraphEnd: true },
    { text: "Absolument ! Cette phrase appartient au deuxième paragraphe.", paragraphEnd: true },
  ]);
  const many = "Ciao ! ".repeat(90).trim();
  const blocks = voiceBlocks(many, "fr");
  assert.equal(blocks.map(block => block.text).join(" "), many);
  assert.ok(blocks.every(block => block.text.split("Ciao").length - 1 <= 26));
});

test("the verifier finds omitted replies and accepts numeric formatting", () => {
  const text = "Combien de temps passez-vous à monter vos vidéos ? Trois heures ? Une journée entière ?";
  assert.equal(compareVoiceTranscript(text, "Combien de temps passez-vous à monter vos vidéos. 3 heures. Une journée entière.", "fr").missing.size, 0);
  assert.equal(compareVoiceTranscript(text, "Combien de temps passez-vous à monter vos vidéos ?", "fr").missing.size, 5);
  const reply = "Cet outil va-t-il remplacer tous les monteurs ? Probablement pas.";
  assert.equal(compareVoiceTranscript(reply, "Cet outil va-t-il remplacer tous les monteurs ?", "fr").missing.size, 2);
  assert.ok(compareVoiceTranscript("Testons cette nouvelle synthèse.", "Bonjour vous êtes ailleurs.", "fr").missing.size > 0);
  assert.equal(compareVoiceTranscript("On ne doit pas publier ce fichier.", "On ne doit publier ce fichier.", "fr").missing.size, 1);
  assert.equal(compareVoiceTranscript("We shouldn't publish the file.", "We should not publish the file.", "en").missing.size, 0);
  assert.equal(compareVoiceTranscript("We won't publish the file.", "We will publish the file.", "en").missing.size, 1);
});

test("only the missing block is regenerated and neither incomplete take is published", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "kayax-voice-retry-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const text = "Cette app va-t-elle remplacer tous les monteurs ? Probablement pas. Trois heures ?\n\nLa deuxième partie reste intacte.";
  const pcm = Buffer.alloc(48000);
  for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(500, offset);
  const synthetic = encodeWav(pcm);
  const syntheses = [];
  let retryText = "Cette app va-t-elle remplacer tous les monteurs ? Probablement pas. Trois heures ?";
  let invalidTranscript = false;
  const run = async (exe, args, cwd, _signal, input) => {
    if (exe === "synth") {
      syntheses.push(input);
      await writeFile(args[args.indexOf("--output-path") + 1], synthetic);
    } else {
      for (let i = 0; i < args.length; i++) {
        if (args[i] !== "-of") continue;
        const name = args[++i];
        let recognized = "Cette app va-t-elle remplacer tous les monteurs ? Trois heures ?";
        if (name === "retry-0") recognized = retryText;
        if (name === "block-1") recognized = "La deuxième partie reste intacte.";
        await writeFile(join(cwd, name + ".json"), JSON.stringify({
          transcription: [{ text: invalidTranscript ? null : recognized }],
        }));
      }
    }
  };
  const generate = () => generateVerifiedVoice({
    text, tone: "neutral", language: "fr", paths: { executable: "synth", directory: temp, config: "config", profile: "profile" },
    quality: { verifier: "verify", weights: "weights" }, temp, signal: AbortSignal.timeout(5000), run,
  });
  const first = await generate();
  assert.ok(wavDuration(first.wav) > 2);
  assert.equal(syntheses.length, 3);
  assert.equal(syntheses[0], syntheses[2]);
  assert.equal(syntheses[1], "La deuxième partie reste intacte.");
  retryText = "Cette app va-t-elle remplacer tous les monteurs ? Trois heures ?";
  assert.deepEqual(await generate(), { suspect: syntheses[0] });
  retryText = "Cette app va-t-elle remplacer tous les monteurs ? Probablement pas.";
  const disjoint = await generate();
  assert.equal(disjoint.suspect, syntheses[0]);
  assert.equal(disjoint.wav, undefined);
  invalidTranscript = true;
  await assert.rejects(generate(), /VERIFICATION_FAILED/);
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

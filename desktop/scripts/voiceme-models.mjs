import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { downloadVerified, fileDigest, localModelConfig, matchesAsset, modelAssetPath, modelFiles,
  qualityFiles, readModelCatalog, runtimeArchive, voiceModels, weightsSize } from "../engine/voiceme-assets.mjs";
import { describeVoiceQuality, voiceQualitySource } from "./voiceme-quality-assets.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const sourceDirectory = () => resolve(process.env.KAYAX_VOICEME_MODELS_DIR || join(desktop, ".local", "voiceme-models"));
const hf = "https://huggingface.co/kyutai/";
const configs = "https://raw.githubusercontent.com/kyutai-labs/pocket-tts/v4.0.1/pocket_tts/config/";

async function copyVerified(source, destination, descriptor) {
  await mkdir(dirname(destination), { recursive: true });
  const temporary = destination + "." + randomUUID() + ".part";
  try {
    await copyFile(source, temporary);
    if ((await stat(temporary)).size !== descriptor.size || await fileDigest(temporary) !== descriptor.sha256) {
      throw new Error("VoiceMe model digest mismatch: " + source);
    }
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function prepareModelAssets(destination) {
  const root = sourceDirectory();
  const models = {};
  for (const language of Object.keys(voiceModels)) {
    const folder = join(root, language);
    models[language] = {};
    const provenance = JSON.parse(await readFile(join(folder, "provenance.json"), "utf8").catch(() => "{}"));
    if (provenance.repository !== "kyutai/pocket-tts" || provenance.revision !== voiceModels[language].weights ||
        !/^[0-9a-f]{64}$/.test(provenance.sha256 || "")) {
      throw new Error("Official cloning weights have not been provisioned for " + language + ". Run npm run voiceme:models.");
    }
    for (const name of Object.keys(modelFiles)) {
      const file = join(folder, name);
      const details = await stat(file).catch(() => null);
      if (!details?.isFile()) throw new Error("VoiceMe model assets are missing. Run npm run voiceme:models first: " + file);
      if (name === "local.yaml") {
        const config = await readFile(file, "utf8");
        if (localModelConfig(config) !== config) throw new Error("VoiceMe config must reference local files: " + file);
      }
      if (!details.size || details.size > modelFiles[name] || (name === "model.safetensors" && details.size !== weightsSize)) {
        throw new Error("Invalid VoiceMe model asset size: " + file);
      }
      models[language][name] = { size: details.size, sha256: await fileDigest(file) };
    }
    if (models[language]["model.safetensors"].sha256 !== provenance.sha256) throw new Error("Official cloning weights have changed for " + language + ".");
  }
  models.quality = await describeVoiceQuality();
  const catalog = JSON.stringify(models);
  await stageModelAssets(readModelCatalog(catalog), (language, name) =>
    language === "quality" ? join(voiceQualitySource(), name) : join(root, language, name), destination);
  const runtime = join(root, runtimeArchive.name);
  if (!(await matchesAsset(runtime, runtimeArchive))) {
    await downloadVerified(runtimeArchive.upstream, runtime, AbortSignal.timeout(180_000), runtimeArchive, undefined, "follow");
  }
  await stageRuntimeAsset(runtime, destination);
  return catalog;
}

export async function stageRuntimeAsset(source, destination) {
  await copyVerified(source, join(destination, modelAssetPath(runtimeArchive.name, runtimeArchive)), runtimeArchive);
}

export async function stageModelAssets(models, getSource, destination) {
  const copied = new Set();
  const groups = Object.keys(voiceModels).map((language) => [language, modelFiles]);
  if (models.quality) groups.push(["quality", qualityFiles]);
  for (const [language, files] of groups) {
    for (const name of Object.keys(files)) {
      const descriptor = models[language][name];
      const relative = modelAssetPath(name, descriptor);
      if (copied.has(relative)) continue;
      await copyVerified(getSource(language, name, descriptor), join(destination, relative), descriptor);
      copied.add(relative);
    }
  }
}

async function fetchWeights(spec, output, token) {
  const url = hf + "pocket-tts/resolve/" + spec.weights + "/languages/" + spec.model + "/model.safetensors";
  const signal = AbortSignal.timeout(900_000);
  let response = await fetch(url, { headers: { Authorization: "Bearer " + token }, redirect: "manual", signal });
  let linkedHash = response.headers.get("x-linked-etag")?.replaceAll('"', "");
  if ([302, 303, 307, 308].includes(response.status)) {
    const target = new URL(response.headers.get("location") || "", url);
    await response.body?.cancel();
    if (target.protocol !== "https:" ||
        !(target.hostname === "huggingface.co" || target.hostname.endsWith(".hf.co") || target.hostname.endsWith(".huggingface.co"))) {
      throw new Error("Unexpected Hugging Face model download host.");
    }
    response = await fetch(target, { signal });
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Kyutai model download returned HTTP " + response.status + ". Verify the studio account has accepted access.");
  }
  if (!/^[0-9a-f]{64}$/.test(linkedHash || "")) {
    linkedHash = response.headers.get("etag")?.replaceAll('"', "");
  }
  if (!/^[0-9a-f]{64}$/.test(linkedHash || "")) {
    await response.body.cancel();
    throw new Error("Hugging Face did not provide a SHA-256 digest for the official cloning weights.");
  }
  const temporary = output + "." + randomUUID() + ".part";
  let size = 0;
  const counter = new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      if (size > weightsSize) return done(new Error("Unexpected Kyutai weights size."));
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(temporary, { flags: "wx" }), { signal });
    if (size !== weightsSize || await fileDigest(temporary) !== linkedHash) {
      throw new Error("Kyutai weights failed integrity validation.");
    }
    await rename(temporary, output);
    return linkedHash;
  } finally {
    await rm(temporary, { force: true });
  }
}

async function publicText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("Could not download Pocket TTS support asset: HTTP " + response.status);
  return await response.text();
}

async function prepareSupportFiles(folder, spec) {
  const tokenizerUrl = hf + "pocket-tts-without-voice-cloning/resolve/" + spec.revision + "/languages/" + spec.tokenizer + "/tokenizer.json";
  const [tokenizer, config] = await Promise.all([
    publicText(tokenizerUrl), publicText(configs + spec.model + ".yaml"),
  ]);
  await Promise.all([
    writeFile(join(folder, "tokenizer.json"), tokenizer),
    writeFile(join(folder, "local.yaml"), localModelConfig(config)),
  ]);
}

function writeProvenance(folder, spec, sha256) {
  return writeFile(join(folder, "provenance.json"), JSON.stringify({
    repository: "kyutai/pocket-tts", revision: spec.weights, sha256,
  }));
}

async function importAuthorizedWeights([language, source, sha256]) {
  if (!Object.hasOwn(voiceModels, language) || !source || !/^[0-9a-f]{64}$/.test(sha256 || "")) {
    throw new Error("Usage: voiceme:models -- --import fr|en WEIGHTS_FILE HUGGING_FACE_SHA256");
  }
  const folder = join(sourceDirectory(), language);
  const spec = voiceModels[language];
  await copyVerified(resolve(source), join(folder, "model.safetensors"), { size: weightsSize, sha256 });
  await prepareSupportFiles(folder, spec);
  await writeProvenance(folder, spec, sha256);
  console.log("Imported verified official Pocket TTS weights for " + language + ".");
}

async function provision() {
  const cache = process.env.HF_HOME || join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "huggingface");
  const tokenFile = process.env.HF_TOKEN_PATH || join(cache, "token");
  const token = (process.env.KAYAX_VOICEME_HF_TOKEN || process.env.HF_TOKEN ||
    await readFile(tokenFile, "utf8").catch(() => "")).trim();
  if (!token) throw new Error("Missing the studio’s authorized Hugging Face login or KAYAX_VOICEME_HF_TOKEN.");
  for (const [language, spec] of Object.entries(voiceModels)) {
    const folder = join(sourceDirectory(), language);
    await mkdir(folder, { recursive: true });
    const weights = join(folder, "model.safetensors");
    const receipt = join(folder, "provenance.json");
    const provenance = JSON.parse(await readFile(receipt, "utf8").catch(() => "{}"));
    if (provenance.repository !== "kyutai/pocket-tts" || provenance.revision !== spec.weights ||
        !/^[0-9a-f]{64}$/.test(provenance.sha256 || "") ||
        !(await matchesAsset(weights, { size: weightsSize, sha256: provenance.sha256 }))) {
      console.log("Downloading Pocket TTS " + language + " cloning weights.");
      const sha256 = await fetchWeights(spec, weights, token);
      await writeProvenance(folder, spec, sha256);
    }
    await prepareSupportFiles(folder, spec);
  }
  console.log("Prepared Pocket TTS model assets in " + sourceDirectory());
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === "--import") await importAuthorizedWeights(process.argv.slice(3));
  else await provision();
}

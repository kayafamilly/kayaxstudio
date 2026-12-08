import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const archiveFolder = "pocket-tts-3.3.0-x86_64-pc-windows-msvc";
export const runtimeArchive = {
  name: "pocket-tts.zip",
  size: 7914990,
  sha256: "98753041f2e65744b989776f87bccb93f1f574a08afe1890c5427ec94cd6309c",
  upstream: "https://github.com/kyutai-labs/pocket-tts/releases/download/v4.0.1/" + archiveFolder + ".zip",
};
const executableHash = "813cabfc2f8fc7a4e5310deda6025426b3164610dd9f3c3098a6078e5cc1895a";
export const weightsSize = 219029196;
export const voiceModels = {
  fr: { model: "french", weights: "3e82814a68665eec246ff649b14c71331f955c06", tokenizer: "french", revision: "8843db76457a91db32077edf8dfcd1c0e3e755fd" },
  en: { model: "english_2026-10", weights: "db04f0e653473e5c7333c69686ac92b7460b0c1d", tokenizer: "english_2026-09", revision: "00eac05ed3d16bdc3f6b5d598874019c34a89214" },
};
export const modelFiles = { "model.safetensors": weightsSize, "tokenizer.json": 1_000_000, "local.yaml": 16_000 };
export const qualityFiles = {
  "ggml-base-q5_1.bin": 80_000_000,
  "whisper-cli.exe": 16_000_000,
  "voiceme-tempo.exe": 2_000_000,
  "whisper-license.txt": 20_000,
  "sonic-license.txt": 20_000,
};

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const sizeOf = (path) => stat(path).then((info) => info.isFile() ? info.size : 0, () => 0);

export async function fileDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export function readModelCatalog(raw) {
  const models = JSON.parse(raw);
  for (const language of Object.keys(voiceModels)) {
    for (const [name, limit] of Object.entries(modelFiles)) {
      const item = models?.[language]?.[name];
      if (!item || typeof item.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(item.sha256) ||
          !Number.isSafeInteger(item.size) || item.size < 1 || item.size > limit ||
          (name === "model.safetensors" && item.size !== weightsSize)) throw new Error("INVALID_PACKAGE");
    }
  }
  if (models.quality !== undefined) {
    for (const [name, limit] of Object.entries(qualityFiles)) {
      const item = models.quality?.[name];
      if (!/^[0-9a-f]{64}$/.test(item?.sha256 || "") || !Number.isSafeInteger(item?.size) ||
          item.size < 1 || item.size > limit) throw new Error("INVALID_PACKAGE");
    }
  }
  return models;
}

export function modelAssetPath(name, descriptor) {
  return "models/voiceme/" + descriptor.sha256 + "/" + name;
}

export function localModelConfig(config) {
  const local = config
    .replace(/^weights_path: .+$/m, "weights_path: model.safetensors")
    .replace(/^weights_path_without_voice_cloning: .+$/m, "")
    .replace(/^([ \t]*tokenizer_path): .+$/m, "$1: tokenizer.json");
  if (!/^weights_path: model\.safetensors$/m.test(local) || !/^\s*tokenizer_path: tokenizer\.json$/m.test(local) ||
      /(?:https?|hf):\/\//.test(local)) throw new Error("INVALID_PACKAGE");
  return local;
}

export async function downloadVerified(url, path, signal, { size: expected, sha256: digest }, progress, redirect = "error") {
  const temporary = path + "." + randomUUID() + ".part";
  const hash = createHash("sha256");
  let size = 0;
  try {
    const response = await fetch(url, { signal, redirect });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error("DOWNLOAD_FAILED");
    }
    const counter = new Transform({
      transform(chunk, _encoding, done) {
        size += chunk.length;
        if (size > expected) return done(new Error("DOWNLOAD_FAILED"));
        hash.update(chunk);
        progress?.(size / expected);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(temporary, { flags: "wx" }), { signal });
    if (size !== expected || hash.digest("hex") !== digest) {
      throw new Error("DOWNLOAD_FAILED");
    }
    signal.throwIfAborted();
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function modelPaths(root, language) {
  if (!Object.hasOwn(voiceModels, language)) throw new Error("INVALID_INPUT");
  const directory = join(root, "models", voiceModels[language].weights);
  return {
    directory,
    executable: join(root, "runtime-v4.0.1", "pocket-tts.exe"),
    weights: join(directory, "model.safetensors"),
    tokenizer: join(directory, "tokenizer.json"),
    config: join(directory, "local.yaml"),
    profile: join(directory, "voice.safetensors"),
  };
}

export function voiceQualityPaths(root, catalog) {
  if (!catalog?.quality) return null;
  const revision = sha256(Object.keys(qualityFiles).map((name) => catalog.quality[name].sha256).join(""));
  const directory = join(root, "quality-" + revision);
  return {
    directory,
    verifier: join(directory, "whisper-cli.exe"),
    weights: join(directory, "ggml-base-q5_1.bin"),
    tempo: join(directory, "voiceme-tempo.exe"),
  };
}

export async function removeVoiceMeAssets(root, deleteVoice) {
  const dirs = [root, join(root, "models"), join(root, "runtime-v4.0.1")];
  for (const language of Object.keys(voiceModels)) dirs.push(modelPaths(root, language).directory);
  for (const dir of dirs) {
    const stats = await lstat(dir).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (stats && !stats.isDirectory()) throw new Error("INVALID_PACKAGE");
  }
  const files = new Set();
  for (const language of Object.keys(voiceModels)) {
    const paths = modelPaths(root, language);
    for (const name of ["executable", "weights", "tokenizer", "config"]) files.add(paths[name]);
    if (deleteVoice) files.add(paths.profile);
  }
  const entries = await readdir(root, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    if (entry.isDirectory() && /^quality-[0-9a-f]{64}$/.test(entry.name)) {
      for (const name of Object.keys(qualityFiles)) files.add(join(root, entry.name, name));
    }
  }
  await Promise.all([...files].map(file => rm(file, { force: true })));
}

export async function matchesAsset(path, descriptor) {
  return await sizeOf(path) === descriptor.size && await fileDigest(path).catch(() => null) === descriptor.sha256;
}

export async function modelStatus(root, language, catalog) {
  const { executable, directory, profile } = modelPaths(root, language);
  const assets = catalog?.[language];
  const quality = voiceQualityPaths(root, catalog);
  const [bin, model, voice, verification] = await Promise.all([
    verifiedExecutable(executable).catch(() => null),
    assets ? Promise.all(Object.keys(modelFiles).map((name) => matchesAsset(join(directory, name), assets[name]))) : [],
    sizeOf(profile),
    quality ? Promise.all(Object.keys(qualityFiles).map((name) => matchesAsset(join(quality.directory, name), catalog.quality[name]))) : [],
  ]);
  return { ready: Boolean(bin && model.length && model.every(Boolean) && verification.every(Boolean)), voice: voice > 0 };
}

export async function verifiedExecutable(path) {
  const binary = await readFile(path).catch(() => null);
  if (!binary || sha256(binary) !== executableHash) throw new Error("RUNTIME_INVALID");
  return path;
}

async function installRuntime(executable, feed, signal, progress) {
  if (await verifiedExecutable(executable).catch(() => null)) return;
  const runtime = join(executable, "..");
  await mkdir(runtime, { recursive: true });
  const archive = join(runtime, randomUUID() + ".zip");
  const temporary = executable + "." + randomUUID() + ".part";
  try {
    await downloadVerified(new URL(modelAssetPath(runtimeArchive.name, runtimeArchive), feed), archive, signal, runtimeArchive, progress);
    const tar = join(process.env.SystemRoot || "C:/Windows", "System32", "tar.exe");
    const { stdout } = await exec(tar, ["-xOf", archive, archiveFolder + "/pocket-tts.exe"], {
      encoding: "buffer", maxBuffer: 32 * 1024 * 1024, signal, windowsHide: true,
    });
    if (sha256(stdout) !== executableHash) throw new Error("RUNTIME_INVALID");
    await writeFile(temporary, stdout, { flag: "wx" });
    await rename(temporary, executable);
  } finally {
    await rm(archive, { force: true });
    await rm(temporary, { force: true });
  }
}

export async function installModel(root, language, catalog, feed, signal, report) {
  if (process.platform !== "win32" || process.arch !== "x64") throw new Error("UNSUPPORTED_PLATFORM");
  const paths = modelPaths(root, language);
  const assets = catalog[language];
  await mkdir(paths.directory, { recursive: true });
  for (const name of Object.keys(modelFiles)) {
    const descriptor = assets[name];
    const target = join(paths.directory, name);
    if (await matchesAsset(target, descriptor)) continue;
    await downloadVerified(new URL(modelAssetPath(name, descriptor), feed), target, signal, descriptor,
      name === "model.safetensors" ? (value) => report("weights", value) : undefined);
  }
  report("runtime", 0);
  await installRuntime(paths.executable, feed, signal, (value) => report("runtime", value));
  const quality = voiceQualityPaths(root, catalog);
  if (!quality) return;
  await mkdir(quality.directory, { recursive: true });
  const names = Object.keys(qualityFiles);
  const total = names.reduce((sum, name) => sum + catalog.quality[name].size, 0);
  let downloaded = 0;
  report("quality", 0);
  for (const name of names) {
    const descriptor = catalog.quality[name];
    const target = join(quality.directory, name);
    if (!(await matchesAsset(target, descriptor))) {
      await downloadVerified(new URL(modelAssetPath(name, descriptor), feed), target, signal, descriptor,
        (value) => report("quality", (downloaded + value * descriptor.size) / total));
    }
    downloaded += descriptor.size;
    report("quality", downloaded / total);
  }
}

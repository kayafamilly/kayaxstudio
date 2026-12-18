import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { downloadVerified } from "./voiceme-assets.mjs";

// VibeCodingStudio is a complete Windows Electron app, delivered like OneForAllVideo:
// the signed package lists every file (runtime.json), the Store downloads and checks
// each one, then starts VibeCodingStudio.exe with its own profile and an IPC channel.
// This module mirrors oneforallvideo.mjs on purpose, so neither app changes the other.

// Electron exposes an ASAR archive as a virtual directory. Verify the bytes
// that will be launched, including app.asar itself.
const runtimeFs = process.versions.electron ? createRequire(import.meta.url)("original-fs") : fs;
const { lstat, mkdir, readFile, readdir, realpath, rename, rm } = runtimeFs.promises;

export const vibeCodingStudioId = "vibecodingstudio";
const entry = "VibeCodingStudio.exe";
let verifiedRuntime;
const fileName = /^(?:[a-zA-Z0-9_+@.-][a-zA-Z0-9_+@. -]*\/)*[a-zA-Z0-9_+@.-][a-zA-Z0-9_+@. -]*$/;

export function vibeCodingStudioFiles(bundle) {
  try {
    const files = JSON.parse(Buffer.from(bundle.files["runtime.json"] || "", "base64").toString("utf8"));
    const names = Object.keys(files);
    if (!Object.hasOwn(files, entry) || !Object.hasOwn(files, "resources/app.asar") ||
        names.length > 20_000 || new Set(names.map(name => name.toLowerCase())).size !== names.length) throw new Error();
    let total = 0;
    for (const [name, file] of Object.entries(files)) {
      if (name.length > 200 || !fileName.test(name) || name.split("/").some(part =>
        part === "." || part === ".." || /[ .]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) ||
        !file || !Number.isSafeInteger(file.size) || file.size < 0 || file.size > 950_000_000 ||
        !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error();
      total += file.size;
      if (total > 2_500_000_000) throw new Error();
    }
    return files;
  } catch {
    throw new Error("INVALID_PACKAGE");
  }
}

export function vibeCodingStudioAssetPath(bundle, name, file) {
  return `runtime/vibecodingstudio/${bundle.version}/${file.sha256}/${basename(name)}`;
}

function runtimeDirectory(root, bundle) {
  const hash = createHash("sha256").update(bundle.files["runtime.json"]).digest("hex");
  return join(root, bundle.version + "-" + hash);
}

function runtimeTree(directory, files) {
  return [directory, ...new Set(Object.keys(files).flatMap(name => {
    const parts = name.split("/");
    return parts.slice(0, -1).map((_, index) => join(directory, ...parts.slice(0, index + 1)));
  }))];
}

async function runtimeStamp(path, file) {
  const stats = await lstat(path, { bigint: true }).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!stats?.isFile() || stats.size !== BigInt(file.size)) return null;
  return [stats.dev, stats.ino, stats.ctimeNs, stats.mtimeNs, file.sha256].join(":");
}

async function checkRuntimeFile(path, file, previousStamp) {
  const stamp = await runtimeStamp(path, file);
  if (!stamp || stamp === previousStamp) return stamp;
  const hash = createHash("sha256");
  if (file.size <= 64 * 1024) {
    hash.update(await readFile(path));
  } else {
    for await (const chunk of runtimeFs.createReadStream(path, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  }
  return hash.digest("hex") === file.sha256 && await runtimeStamp(path, file) === stamp ? stamp : null;
}

async function verify(directory, files, progress) {
  if (!(await lstat(directory).catch(() => null))?.isDirectory()) return false;
  const directories = new Set(runtimeTree(directory, files));
  const remaining = new Set(Object.keys(files).map(name => join(directory, name)));
  const queue = [directory];
  while (queue.length) {
    const batch = queue.splice(0, 16);
    const results = await Promise.all(batch.map(async path => {
      const entries = await readdir(path, { withFileTypes: true });
      return entries.every(entry => {
        const target = join(path, entry.name);
        if (!entry.isDirectory()) return entry.isFile() && remaining.delete(target);
        if (!directories.has(target)) return false;
        queue.push(target);
        return true;
      });
    }));
    if (results.includes(false)) return false;
  }
  if (remaining.size) return false;

  const entries = Object.entries(files);
  const prior = verifiedRuntime?.directory === directory ? verifiedRuntime.stamps : undefined;
  const stamps = new Map();
  let next = 0;
  let checked = 0;
  let valid = true;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (valid && next < entries.length) {
      const [name, file] = entries[next++];
      const stamp = await checkRuntimeFile(join(directory, name), file, prior?.get(name));
      if (!stamp) {
        valid = false;
        return;
      }
      stamps.set(name, stamp);
      progress?.(++checked / entries.length);
    }
  }));
  if (valid) verifiedRuntime = { directory, stamps };
  return valid;
}

async function prepareStaging(root, staging, files) {
  const allowedFiles = new Set(Object.keys(files).map(name => join(staging, name)));
  const tree = runtimeTree(staging, files);
  const allowedDirs = new Set(tree);
  await mkdir(root, { recursive: true });
  if (!(await lstat(root)).isDirectory()) throw new Error("INVALID_PACKAGE");
  const created = await mkdir(staging).then(() => true, error => {
    if (error.code !== "EEXIST") throw error;
    return false;
  });
  if (created) return;
  if (!(await lstat(staging)).isDirectory()) throw new Error("INVALID_PACKAGE");

  async function inspect(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const target = join(path, entry.name);
      if (entry.isDirectory() && allowedDirs.has(target)) {
        await inspect(target);
        continue;
      }
      if (entry.isFile() && allowedFiles.has(target)) continue;
      // An interrupted process can leave an unverified temporary download.
      const original = target.replace(/\.[0-9a-f-]{36}\.part$/i, "");
      if (entry.isFile() && original !== target && allowedFiles.has(original)) await rm(target);
      else throw new Error("INVALID_PACKAGE");
    }
  }
  await inspect(staging);
}

async function downloadRuntimeFile(url, destination, signal, file) {
  let lastError;
  for (const delay of [0, 400, 1200]) {
    if (delay) await wait(delay, undefined, { signal });
    try {
      await downloadVerified(url, destination, AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]), file);
      return;
    } catch (error) {
      signal.throwIfAborted();
      lastError = error;
    }
  }
  throw lastError;
}

export async function installVibeCodingStudio(root, bundle, feed, progress) {
  if (process.platform !== "win32" || process.arch !== "x64") throw new Error("UNSUPPORTED_PLATFORM");
  const files = vibeCodingStudioFiles(bundle);
  const directory = runtimeDirectory(root, bundle);
  if (await verify(directory, files)) return;
  const staging = directory + ".partial";
  const controller = new AbortController();
  const signal = controller.signal;
  const entries = Object.entries(files);
  const total = entries.reduce((sum, [, item]) => sum + item.size, 0);
  let downloaded = 0;
  const stamps = new Map();
  const directories = new Map();
  await prepareStaging(root, staging, files);
  const workers = Array.from({ length: 6 }, async (_, start) => {
    try {
      for (let index = start; index < entries.length; index += 6) {
        signal.throwIfAborted();
        const [name, file] = entries[index];
        const destination = join(staging, name);
        let stamp = await checkRuntimeFile(destination, file);
        if (!stamp) {
          const parent = dirname(destination);
          if (!directories.has(parent)) directories.set(parent, mkdir(parent, { recursive: true }));
          await directories.get(parent);
          await downloadRuntimeFile(new URL(vibeCodingStudioAssetPath(bundle, name, file), feed), destination, signal, file);
          stamp = await runtimeStamp(destination, file);
          if (!stamp) throw new Error("INVALID_PACKAGE");
        }
        stamps.set(name, stamp);
        downloaded += file.size;
        progress(downloaded / Math.max(total, 1));
      }
    } catch (error) {
      controller.abort();
      throw error;
    }
  });
  const outcomes = await Promise.allSettled(workers);
  if (outcomes.some(result => result.status === "rejected")) throw new Error("VIBECODING_DOWNLOAD_FAILED");
  // Only an invalid installation of this exact runtime can be replaced here.
  await rm(directory, { recursive: true, force: true });
  await rename(staging, directory);
  // Reuse hashes only within this process and while Windows reports the same file identity and timestamps.
  verifiedRuntime = { directory, stamps };
}

export async function removeVibeCodingStudioRuntime(userData) {
  const runtimes = join(await realpath(resolve(userData)), "runtimes");
  const directory = join(runtimes, vibeCodingStudioId);
  try {
    if (!(await lstat(runtimes)).isDirectory() || !(await lstat(directory)).isDirectory() ||
        await realpath(directory) !== directory) throw new Error("INVALID_PACKAGE");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  await rm(directory, { recursive: true, force: true });
  verifiedRuntime = undefined;
}

/** locale: the Store's language (en|fr); VibeCodingStudio shows its interface in it. */
export async function launchVibeCodingStudio(root, profile, bundle, receive, progress, locale) {
  const directory = runtimeDirectory(root, bundle);
  progress?.(0);
  const valid = await verify(directory, vibeCodingStudioFiles(bundle), progress).catch(error => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return false;
    throw new Error("VIBECODING_START_FAILED", { cause: error });
  });
  if (!valid) throw new Error("VIBECODING_RUNTIME_INVALID");
  const env = { ...process.env, KAYAX_VIBECODINGSTUDIO: "1", KAYAX_VIBECODINGSTUDIO_PROFILE: profile, KAYAX_LANGUAGE: locale === "fr" ? "fr" : "en" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  const child = spawn(join(directory, entry), [`--user-data-dir=${profile}`], {
    env, cwd: directory, stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  child.on("message", message => receive(message, child));
  await new Promise((resolve, reject) => {
    child.once("error", () => reject(new Error("VIBECODING_START_FAILED")));
    child.once("spawn", resolve);
  });
  return child;
}

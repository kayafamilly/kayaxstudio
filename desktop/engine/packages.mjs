import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readModelCatalog } from "./voiceme-assets.mjs";
import { oneForAllVideoFiles } from "./oneforallvideo.mjs";
import { vibeCodingStudioFiles } from "./vibecodingstudio.mjs";
import { readFileModules } from "./anythingpdf/modules.mjs";

import { format, idPattern, compareVersion, readSignedCatalog } from "./catalog.mjs";
export { format, maxPackageBytes, idPattern, versionPattern, compareVersion, readSignedCatalog } from "./catalog.mjs";

const filePattern = /^(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+$/;
const actionOwners = { "vibetest-api": "vibetest", "voiceme-local": "voiceme", "vibepdf-local": "vibepdf", "oneforallvideo-local": "oneforallvideo", "vibecodingstudio-local": "vibecodingstudio" };
const httpsOrigin = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const fileTypes = {
  html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", woff2: "font/woff2",
  png: "image/png", webp: "image/webp", jpg: "image/jpeg", ico: "image/x-icon",
  svg: "image/svg+xml", wasm: "application/wasm",
};
const pdfFileTypes = { mjs: fileTypes.js, ttf: "font/ttf", pfb: "application/octet-stream",
  bcmap: "application/octet-stream", traineddata: "application/octet-stream" };
export function packageFileType(name, pdf = false) {
  if (pdf && /(?:^|\/)license(?:_[a-z0-9]+)*$/.test(name)) return "text/plain; charset=utf-8";
  const ext = extension(name);
  if (Object.hasOwn(fileTypes, ext)) return fileTypes[ext];
  return pdf && Object.hasOwn(pdfFileTypes, ext) ? pdfFileTypes[ext] : undefined;
}
const digest = (data) => createHash("sha256").update(data).digest("hex");
const extension = (name) => name.split(".").at(-1);
const relativeAsset = (name) => typeof name === "string" && filePattern.test(name) && Object.hasOwn(fileTypes, extension(name));
const need = (condition) => { if (!condition) throw new Error("INVALID_PACKAGE"); };
export function readBundle(raw, item) {
  need(raw.length === item.bytes && digest(raw) === item.sha256);
  const bundle = JSON.parse(raw);
  need(bundle.format === format && bundle.id === item.id && bundle.version === item.version);
  need(relativeAsset(bundle.entry) && extension(bundle.entry) === "html");
  need(Array.isArray(bundle.permissions) && new Set(bundle.permissions).size === bundle.permissions.length);
  need(bundle.permissions.every((action) => action === "microphone" ||
    (Object.hasOwn(actionOwners, action) && actionOwners[action] === item.id)));
  if (bundle.network !== undefined) {
    need(Array.isArray(bundle.network) && bundle.network.length <= 12 && new Set(bundle.network).size === bundle.network.length);
    need(bundle.network.every((origin) => typeof origin === "string" && origin.length < 255 && httpsOrigin.test(origin)));
  }
  need(bundle.files && Object.hasOwn(bundle.files, bundle.entry));
  const files = Object.entries(bundle.files);
  need(files.length > 0 && files.length <= 400);
  for (const [name, contents] of files) {
    need((relativeAsset(name) || (bundle.permissions.includes("vibepdf-local") && filePattern.test(name) && packageFileType(name, true))) && typeof contents === "string" && contents.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(contents));
  }
  if (bundle.permissions.includes("voiceme-local")) {
    try {
      const models = readModelCatalog(Buffer.from(bundle.files["models.json"] || "", "base64").toString("utf8"));
      if (compareVersion(bundle.version, "1.0.2") >= 0) need(Boolean(models.quality));
    }
    catch { throw new Error("INVALID_PACKAGE"); }
  }
  if (bundle.permissions.includes("oneforallvideo-local")) oneForAllVideoFiles(bundle);
  if (bundle.permissions.includes("vibecodingstudio-local")) vibeCodingStudioFiles(bundle);
  if (bundle.permissions.includes("vibepdf-local")) readFileModules(bundle);
  return bundle;
}

export async function limitedDownload(url, maxBytes, onProgress = () => {}, timeoutMs = 45_000) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok || !response.body) throw new Error("DOWNLOAD_FAILED");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) throw new Error("INVALID_PACKAGE");
      chunks.push(value);
      onProgress(total);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks);
}

// On Windows, an antivirus or a reader can hold the target for a moment: the rename is retried for about two seconds.
export async function renameWithRetry(from, to, attempts = 8, renameFile = rename) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await renameFile(from, to);
    } catch (error) {
      if (attempt >= attempts || !["EPERM", "EACCES", "EBUSY"].includes(error?.code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 60 * attempt));
    }
  }
}

export async function atomicWrite(filename, data, signal, beforeCommit) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { flag: "wx", signal });
    signal?.throwIfAborted();
    if (beforeCommit) await beforeCommit();
    await renameWithRetry(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}

export class PackageStore {
  constructor(directory, feed, publicKey, engineVersion, supports = () => true) {
    this.directory = directory;
    this.feed = new URL(feed);
    this.publicKey = publicKey;
    this.engineVersion = engineVersion;
    this.supports = supports;
  }

  cachedCatalog() {
    return readFile(join(this.directory, "catalog.json"))
      .then((raw) => readSignedCatalog(raw, this.publicKey).filter(({ id }) => this.supports(id))).catch(() => []);
  }

  async catalog(timeoutMs = 45_000) {
    await mkdir(this.directory, { recursive: true });
    const cache = join(this.directory, "catalog.json");
    try {
      const raw = await limitedDownload(new URL("catalog.json", this.feed), 512 * 1024, () => {}, timeoutMs);
      const apps = readSignedCatalog(raw, this.publicKey).filter(({ id }) => this.supports(id));
      await atomicWrite(cache, raw);
      return { apps, offline: false };
    } catch {
      return { apps: await this.cachedCatalog(), offline: true };
    }
  }

  async installed() {
    await mkdir(this.directory, { recursive: true });
    const files = (await readdir(this.directory)).filter((file) => file.endsWith(".installed"));
    const records = await Promise.all(files.map((file) => this.load(file.slice(0, -10)).then(({ item }) => item).catch(() => null)));
    return records.filter(Boolean);
  }

  async load(id) {
    need(idPattern.test(id));
    if (!this.supports(id)) throw new Error("UNSUPPORTED_PLATFORM");
    const packed = JSON.parse(await readFile(join(this.directory, `${id}.installed`), "utf8"));
    const item = readSignedCatalog(Buffer.from(packed.catalog, "base64"), this.publicKey).find((candidate) => candidate.id === id);
    need(item && compareVersion(this.engineVersion, item.minEngineVersion) >= 0);
    return { item, bundle: readBundle(Buffer.from(packed.bundle, "base64"), item) };
  }

  async install(id, onProgress, authorize = async () => {}) {
    need(idPattern.test(id));
    if (!this.supports(id)) throw new Error("UNSUPPORTED_PLATFORM");
    await mkdir(this.directory, { recursive: true });
    const rawCatalog = await readFile(join(this.directory, "catalog.json"));
    const item = readSignedCatalog(rawCatalog, this.publicKey).find((candidate) => candidate.id === id);
    need(item);
    if (compareVersion(this.engineVersion, item.minEngineVersion) < 0) throw new Error("ENGINE_UPDATE_REQUIRED");
    const previous = await this.load(id).catch(() => null);
    if (previous && compareVersion(previous.item.version, item.version) > 0) throw new Error("OLDER_VERSION");
    const rawBundle = await limitedDownload(new URL(item.package, this.feed), item.bytes, (bytes) => onProgress(bytes / item.bytes), 300_000);
    const bundle = readBundle(rawBundle, item);
    await authorize(bundle);
    await atomicWrite(join(this.directory, `${id}.installed`), JSON.stringify({
      catalog: rawCatalog.toString("base64"), bundle: rawBundle.toString("base64"),
    }));
    return item;
  }

  async remove(id) {
    need(idPattern.test(id));
    await rm(join(this.directory, `${id}.installed`), { force: true });
  }
}

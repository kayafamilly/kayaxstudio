import { createHash, randomUUID, verify } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readModelCatalog } from "./voiceme-assets.mjs";
import { oneForAllVideoFiles } from "./oneforallvideo.mjs";

export const format = 1;
export const maxPackageBytes = 32 * 1024 * 1024;
export const versionPattern = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
export const idPattern = /^[a-z][a-z0-9-]{1,39}$/;
const filePattern = /^(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+$/;
const actionOwners = { "vibetest-api": "vibetest", "voiceme-local": "voiceme", "vibepdf-local": "vibepdf", "oneforallvideo-local": "oneforallvideo" };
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
const localized = (value, max) => ["fr", "en"].every((language) =>
  typeof value?.[language] === "string" && value[language].trim().length && value[language].length <= max);

export function compareVersion(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

export function readSignedCatalog(raw, publicKey) {
  const envelope = JSON.parse(raw);
  const payload = Buffer.from(envelope.payload, "base64");
  need(verify(null, payload, publicKey, Buffer.from(envelope.signature, "base64")));
  const catalog = JSON.parse(payload);
  need(catalog.format === format && Array.isArray(catalog.apps) && catalog.apps.length <= 100);
  need(new Set(catalog.apps.map((item) => item.id)).size === catalog.apps.length);
  for (const item of catalog.apps) {
    need(idPattern.test(item.id) && versionPattern.test(item.version) && versionPattern.test(item.minEngineVersion));
    need(item.kind === "agent" || item.kind === "app");
    need(localized(item.name, 100) && localized(item.description, 480) && localized(item.category, 80));
    need(item.package === `packages/${item.id}-${item.version}.kaya` && /^[a-f0-9]{64}$/.test(item.sha256));
    need(Number.isSafeInteger(item.bytes) && item.bytes > 0 && item.bytes <= maxPackageBytes);
    if (item.downloadBytes !== undefined) need(["fr", "en"].every(lang =>
      Number.isSafeInteger(item.downloadBytes?.[lang]) && item.downloadBytes[lang] >= item.bytes && item.downloadBytes[lang] <= 3_000_000_000));
  }
  return catalog.apps;
}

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
    try { readModelCatalog(Buffer.from(bundle.files["models.json"] || "", "base64").toString("utf8")); }
    catch { throw new Error("INVALID_PACKAGE"); }
  }
  if (bundle.permissions.includes("oneforallvideo-local")) oneForAllVideoFiles(bundle);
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

export async function atomicWrite(filename, data, signal) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { flag: "wx", signal });
    signal?.throwIfAborted();
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}

export class PackageStore {
  constructor(directory, feed, publicKey, engineVersion) {
    this.directory = directory;
    this.feed = new URL(feed);
    this.publicKey = publicKey;
    this.engineVersion = engineVersion;
  }

  cachedCatalog() {
    return readFile(join(this.directory, "catalog.json"))
      .then((raw) => readSignedCatalog(raw, this.publicKey)).catch(() => []);
  }

  async catalog() {
    await mkdir(this.directory, { recursive: true });
    const cache = join(this.directory, "catalog.json");
    try {
      const raw = await limitedDownload(new URL("catalog.json", this.feed), 512 * 1024);
      const apps = readSignedCatalog(raw, this.publicKey);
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
    const packed = JSON.parse(await readFile(join(this.directory, `${id}.installed`), "utf8"));
    const item = readSignedCatalog(Buffer.from(packed.catalog, "base64"), this.publicKey).find((candidate) => candidate.id === id);
    need(item && compareVersion(this.engineVersion, item.minEngineVersion) >= 0);
    return { item, bundle: readBundle(Buffer.from(packed.bundle, "base64"), item) };
  }

  async install(id, onProgress, authorize = async () => {}) {
    need(idPattern.test(id));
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

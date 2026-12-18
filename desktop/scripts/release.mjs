import { createHash, createPublicKey, sign } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageTestMe } from "./testme.mjs";
import { compareVersion, format, idPattern, readBundle, readSignedCatalog, versionPattern } from "../engine/packages.mjs";
import { modelAssetPath, qualityFiles, readModelCatalog, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { prepareModelAssets, stageModelAssets, stageRuntimeAsset } from "./voiceme-models.mjs";
import { oneForAllVideoAssetPath, oneForAllVideoFiles } from "../engine/oneforallvideo.mjs";
import { stageOneForAllVideoFiles } from "./oneforallvideo.mjs";
import { vibeCodingStudioAssetPath, vibeCodingStudioFiles } from "../engine/vibecodingstudio.mjs";
import { stageVibeCodingStudioFiles } from "./vibecodingstudio.mjs";
import { fileModulePath } from "../engine/anythingpdf/modules.mjs";
import { stageFileModules } from "./anythingpdf-assets.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const output = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(desktop, "release"));
const privateKeyPath = process.env.KAYAX_DESKTOP_SIGNING_KEY;
if (!privateKeyPath) throw new Error("Set KAYAX_DESKTOP_SIGNING_KEY to the release signing key file.");
const privateKey = await readFile(privateKeyPath);
const publicKey = await readFile(join(desktop, "trust", "public.pem"));
if (!createPublicKey(privateKey).equals(createPublicKey(publicKey))) throw new Error("The private key does not match the engine's public key.");

const args = process.argv.slice(2);
const customFolders = args.filter((arg) => !arg.startsWith("--"));
const sources = customFolders.map((folder) => resolve(folder));
const inheritArg = args.find((arg) => arg.startsWith("--inherit="));
const inherit = inheritArg && resolve(inheritArg.slice("--inherit=".length));
const appsOnly = args.includes("--apps-only");
if (appsOnly && (!inherit || !args.includes("--no-default"))) {
  throw new Error("--apps-only requires --inherit and --no-default.");
}
const videoRuntimeArg = args.find((arg) => arg.startsWith("--oneforallvideo-runtime="));
const videoRuntime = videoRuntimeArg && resolve(videoRuntimeArg.slice("--oneforallvideo-runtime=".length));
const studioRuntimeArg = args.find((arg) => arg.startsWith("--vibecodingstudio-runtime="));
const studioRuntime = studioRuntimeArg && resolve(studioRuntimeArg.slice("--vibecodingstudio-runtime=".length));
const pdfRuntime = process.env.ANYTHINGPDF_RUNTIME_ARCHIVES && resolve(process.env.ANYTHINGPDF_RUNTIME_ARCHIVES);
// --min-version=id:x.y.z forces installed copies of that application under x.y.z to update before opening.
const minVersions = new Map(args.filter((arg) => arg.startsWith("--min-version=")).map((arg) => {
  const [id, version] = arg.slice("--min-version=".length).split(":");
  if (!idPattern.test(id || "") || !versionPattern.test(version || "")) throw new Error(`Invalid ${arg}; expected --min-version=id:1.2.3`);
  return [id, version];
}));
if (inherit === output) throw new Error("Use a separate output directory for an inherited release.");
const previous = inherit ? readSignedCatalog(await readFile(join(inherit, "catalog.json")), publicKey) : [];
const buildTestMe = args.includes("--testme") || (!args.includes("--no-default") && !previous.some((item) => item.id === "vibetest"));
if (buildTestMe) {
  sources.unshift(await stageTestMe());
}

if (args.includes("--voiceme") || (!args.includes("--no-default") && !previous.some((item) => item.id === "voiceme"))) {
  if (appsOnly) throw new Error("VoiceMe quality assets require full staging.");
  const voiceme = join(desktop, "agents", "voiceme");
  const voiceManifest = JSON.parse(await readFile(join(voiceme, "manifest.json"), "utf8"));
  const voiceStage = join(desktop, ".local", `voiceme-${voiceManifest.version}`);
  await mkdir(voiceStage, { recursive: true });
  await Promise.all([
    ...["index.html", "agent.css", "agent.js", "manifest.json"].map((file) => copyFile(join(voiceme, file), join(voiceStage, file))),
    copyFile(join(desktop, "ui", "assets", "geist.woff2"), join(voiceStage, "geist.woff2")),
    copyFile(join(desktop, "ui", "kaya-tokens.css"), join(voiceStage, "kaya-tokens.css")),
  ]);
  await writeFile(join(voiceStage, "models.json"), await prepareModelAssets(output));
  sources.splice(buildTestMe ? 1 : 0, 0, voiceStage);
}

async function collect(folder, relative = "") {
  const files = {};
  for (const entry of await readdir(join(folder, relative), { withFileTypes: true })) {
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    if (name === "manifest.json") continue;
    if (entry.isDirectory()) Object.assign(files, await collect(folder, name));
    else if (entry.isFile()) files[name] = (await readFile(join(folder, name))).toString("base64");
    else throw new Error(`Unsupported asset ${name}`);
  }
  return files;
}

await mkdir(join(output, "packages"), { recursive: true });
const apps = [...previous];
const packaged = new Set();
let inheritedVoiceModels;

function describeDownload(item, bundle) {
  if (bundle.permissions.includes("oneforallvideo-local")) {
    const bytes = Object.values(oneForAllVideoFiles(bundle)).reduce((sum, file) => sum + file.size, item.bytes);
    item.downloadBytes = { fr: bytes, en: bytes };
  } else if (bundle.permissions.includes("vibecodingstudio-local")) {
    const bytes = Object.values(vibeCodingStudioFiles(bundle)).reduce((sum, file) => sum + file.size, item.bytes);
    item.downloadBytes = { fr: bytes, en: bytes };
  } else if (bundle.permissions.includes("voiceme-local")) {
    const models = readModelCatalog(Buffer.from(bundle.files["models.json"], "base64").toString("utf8"));
    const verificationBytes = models.quality ? Object.keys(qualityFiles).reduce((sum, name) => sum + models.quality[name].size, 0) : 0;
    item.downloadBytes = Object.fromEntries(["fr", "en"].map((lang) => [
      lang, Object.values(models[lang]).reduce((sum, file) => sum + file.size, item.bytes + runtimeArchive.size + verificationBytes),
    ]));
  }
}
for (const item of previous) {
  const raw = await readFile(join(inherit, item.package));
  const bundle = readBundle(raw, item);
  if (bundle.permissions.includes("voiceme-local")) inheritedVoiceModels = bundle.files["models.json"];
  if (!appsOnly) describeDownload(item, bundle);
  await writeFile(join(output, item.package), raw);
  if (!appsOnly && bundle.permissions.includes("oneforallvideo-local")) {
    await stageOneForAllVideoFiles(bundle, output, (name, file) => join(inherit, oneForAllVideoAssetPath(bundle, name, file)));
  }
  if (!appsOnly && bundle.permissions.includes("vibecodingstudio-local")) {
    await stageVibeCodingStudioFiles(bundle, output, (name, file) => join(inherit, vibeCodingStudioAssetPath(bundle, name, file)));
  }
  if (!appsOnly && bundle.permissions.includes("vibepdf-local")) {
    await stageFileModules(bundle, output, (name, file) => join(inherit, fileModulePath(name, file)));
  }
  if (!appsOnly && bundle.permissions.includes("voiceme-local")) {
    const models = readModelCatalog(Buffer.from(bundle.files["models.json"], "base64").toString("utf8"));
    await stageModelAssets(models, (_language, name, descriptor) => join(inherit, modelAssetPath(name, descriptor)), output);
    await stageRuntimeAsset(join(inherit, modelAssetPath(runtimeArchive.name, runtimeArchive)), output);
  }
}
for (const source of sources) {
  const { id, version, entry, permissions, network, minEngineVersion, kind, name, description, category, releaseNotes } = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
  if (!idPattern.test(id) || !versionPattern.test(version) || packaged.has(id)) throw new Error(`Invalid or duplicate application ${id}`);
  packaged.add(id);
  const raw = Buffer.from(JSON.stringify({ format, id, version, entry, permissions, network, files: await collect(source) }));
  const item = {
    id, version, minEngineVersion, kind, name, description, category, package: `packages/${id}-${version}.kaya`,
    bytes: raw.length, sha256: createHash("sha256").update(raw).digest("hex"), ...(releaseNotes ? { releaseNotes } : {}),
  };
  const bundle = readBundle(raw, item);
  describeDownload(item, bundle);
  const prior = apps.findIndex((candidate) => candidate.id === id);
  if (prior >= 0) {
    const existing = apps[prior];
    const order = compareVersion(version, existing.version);
    if (order === 0 && existing.sha256 === item.sha256) continue;
    if (order <= 0) throw new Error(`Increment the published version before replacing ${id} ${existing.version}.`);
  }
  if (appsOnly && (bundle.permissions.includes("oneforallvideo-local") || bundle.permissions.includes("vibecodingstudio-local") ||
      (bundle.permissions.includes("voiceme-local") && bundle.files["models.json"] !== inheritedVoiceModels))) {
    throw new Error(`Use full staging when updating external runtime assets for ${id}.`);
  }
  if (bundle.permissions.includes("oneforallvideo-local")) {
    if (!videoRuntime) throw new Error("Provide --oneforallvideo-runtime=PORTABLE_WINDOWS_DIRECTORY.");
    await stageOneForAllVideoFiles(bundle, output, (name) => join(videoRuntime, name));
  }
  if (bundle.permissions.includes("vibecodingstudio-local")) {
    if (!studioRuntime) throw new Error("Provide --vibecodingstudio-runtime=PORTABLE_WINDOWS_DIRECTORY.");
    await stageVibeCodingStudioFiles(bundle, output, (name) => join(studioRuntime, name));
  }
  if (bundle.permissions.includes("vibepdf-local") && compareVersion(bundle.version, "1.1.0") >= 0) {
    if (appsOnly || !pdfRuntime || !bundle.files["runtimes.json"]) throw new Error("Provide the complete AnythingPDF runtime archives for the release.");
    await stageFileModules(bundle, output, (name) => join(pdfRuntime, name + ".zip"));
  }
  await writeFile(join(output, item.package), raw);
  if (prior >= 0) apps[prior] = item;
  else apps.push(item);
}
for (const [id, minVersion] of minVersions) {
  const item = apps.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`--min-version names ${id}, which is not in this release.`);
  if (compareVersion(minVersion, item.version) > 0) throw new Error(`--min-version for ${id} is above its published version ${item.version}.`);
  item.minVersion = minVersion;
}
const payload = Buffer.from(JSON.stringify({ format, apps }));
const signed = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
readSignedCatalog(signed, publicKey);
await writeFile(join(output, "catalog.json"), signed);
console.log(`${apps.length} application(s) signed in ${output}`);

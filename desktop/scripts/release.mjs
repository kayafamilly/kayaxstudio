import { createHash, createPublicKey, sign } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { compareVersion, format, idPattern, readBundle, readSignedCatalog, versionPattern } from "../engine/packages.mjs";
import { modelAssetPath, readModelCatalog, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { prepareModelAssets, stageModelAssets, stageRuntimeAsset } from "./voiceme-models.mjs";
import { oneForAllVideoAssetPath } from "../engine/oneforallvideo.mjs";
import { stageOneForAllVideoFiles } from "./oneforallvideo.mjs";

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
const videoRuntimeArg = args.find((arg) => arg.startsWith("--oneforallvideo-runtime="));
const videoRuntime = videoRuntimeArg && resolve(videoRuntimeArg.slice("--oneforallvideo-runtime=".length));
if (inherit === output) throw new Error("Use a separate output directory for an inherited release.");
const previous = inherit ? readSignedCatalog(await readFile(join(inherit, "catalog.json")), publicKey) : [];
const buildTestMe = !args.includes("--no-default") && !previous.some((item) => item.id === "vibetest");
if (buildTestMe) {
  const vibetest = join(desktop, "agents", "vibetest");
  const manifest = JSON.parse(await readFile(join(vibetest, "manifest.json"), "utf8"));
  const stage = join(desktop, ".local", `vibetest-${manifest.version}`);
  await mkdir(stage, { recursive: true });
  const assets = [
    [join(vibetest, "index.html"), "index.html"], [join(vibetest, "agent.css"), "agent.css"],
    [join(desktop, "ui", "theme.css"), "theme.css"],
    [join(vibetest, "manifest.json"), "manifest.json"], [join(desktop, "ui", "assets", "geist.woff2"), "geist.woff2"],
    [join(desktop, "..", "public", "vibetest-mic-worklet.js"), "vibetest-mic-worklet.js"],
    [join(desktop, "..", "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"), "pdf.worker.js"],
  ];
  await Promise.all(assets.map(([from, to]) => copyFile(from, join(stage, to))));
  const cvLicenses = Object.fromEntries(await Promise.all(["pdfjs-dist", "mammoth"].map(async (name) => [
    name, await readFile(join(desktop, "..", "node_modules", name, "LICENSE"), "utf8"),
  ])));
  await writeFile(join(stage, "cv-licenses.json"), JSON.stringify(cvLicenses));
  await build({
    entryPoints: [join(vibetest, "agent.js"), join(vibetest, "cv.js")], outdir: stage,
    bundle: true, minify: true, format: "esm", platform: "browser", external: ["/cv.js"],
  });
  sources.unshift(stage);
}

if (!args.includes("--no-default")) {
  const voiceme = join(desktop, "agents", "voiceme");
  const voiceManifest = JSON.parse(await readFile(join(voiceme, "manifest.json"), "utf8"));
  const voiceStage = join(desktop, ".local", `voiceme-${voiceManifest.version}`);
  await mkdir(voiceStage, { recursive: true });
  await Promise.all([
    ...["index.html", "agent.css", "agent.js", "manifest.json"].map((file) => copyFile(join(voiceme, file), join(voiceStage, file))),
    copyFile(join(desktop, "ui", "assets", "geist.woff2"), join(voiceStage, "geist.woff2")),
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
for (const item of previous) {
  const raw = await readFile(join(inherit, item.package));
  const bundle = readBundle(raw, item);
  await writeFile(join(output, item.package), raw);
  if (bundle.permissions.includes("oneforallvideo-local")) {
    await stageOneForAllVideoFiles(bundle, output, (name, file) => join(inherit, oneForAllVideoAssetPath(bundle, name, file)));
  }
  if (bundle.permissions.includes("voiceme-local")) {
    const models = readModelCatalog(Buffer.from(bundle.files["models.json"], "base64").toString("utf8"));
    await stageModelAssets(models, (_language, name, descriptor) => join(inherit, modelAssetPath(name, descriptor)), output);
    await stageRuntimeAsset(join(inherit, modelAssetPath(runtimeArchive.name, runtimeArchive)), output);
  }
}
for (const source of sources) {
  const { id, version, entry, permissions, network, minEngineVersion, kind, name, description, category } = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
  if (!idPattern.test(id) || !versionPattern.test(version) || packaged.has(id)) throw new Error(`Invalid or duplicate application ${id}`);
  packaged.add(id);
  const raw = Buffer.from(JSON.stringify({ format, id, version, entry, permissions, network, files: await collect(source) }));
  const item = {
    id, version, minEngineVersion, kind, name, description, category, package: `packages/${id}-${version}.kaya`,
    bytes: raw.length, sha256: createHash("sha256").update(raw).digest("hex"),
  };
  const bundle = readBundle(raw, item);
  const prior = apps.findIndex((candidate) => candidate.id === id);
  if (prior >= 0) {
    const existing = apps[prior];
    const order = compareVersion(version, existing.version);
    if (order === 0 && existing.sha256 === item.sha256) continue;
    if (order <= 0) throw new Error(`Increment the published version before replacing ${id} ${existing.version}.`);
  }
  if (bundle.permissions.includes("oneforallvideo-local")) {
    if (!videoRuntime) throw new Error("Provide --oneforallvideo-runtime=PORTABLE_WINDOWS_DIRECTORY.");
    await stageOneForAllVideoFiles(bundle, output, (name) => join(videoRuntime, name));
  }
  await writeFile(join(output, item.package), raw);
  if (prior >= 0) apps[prior] = item;
  else apps.push(item);
}
const payload = Buffer.from(JSON.stringify({ format, apps }));
const signed = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
readSignedCatalog(signed, publicKey);
await writeFile(join(output, "catalog.json"), signed);
console.log(`${apps.length} application(s) signed in ${output}`);

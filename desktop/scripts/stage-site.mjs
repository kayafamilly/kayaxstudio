import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rename, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readBundle, readSignedCatalog } from "../engine/packages.mjs";
import { readDesktopUpdate, updateManifest } from "../engine/desktop-update.mjs";
import { fileDigest, modelAssetPath, readModelCatalog, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { stageModelAssets, stageRuntimeAsset } from "./voiceme-models.mjs";
import { oneForAllVideoAssetPath } from "../engine/oneforallvideo.mjs";
import { stageOneForAllVideoFiles } from "./oneforallvideo.mjs";
import { vibeCodingStudioAssetPath } from "../engine/vibecodingstudio.mjs";
import { stageVibeCodingStudioFiles } from "./vibecodingstudio.mjs";
import { fileModulePath } from "../engine/anythingpdf/modules.mjs";
import { stageFileModules } from "./anythingpdf-assets.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(await readFile(join(desktop, "package.json"), "utf8"));
const setup = `kayaXstudio-Desktop-${manifest.version}-Windows-x64.exe`;
const release = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(desktop, "release"));
const dist = resolve(process.env.KAYAX_DESKTOP_DIST || join(desktop, "dist"));
const destination = resolve(process.env.KAYAX_DESKTOP_STAGE_DIR || join(desktop, "..", "public", "downloads", "desktop"));
const publicKey = await readFile(join(desktop, "trust", "public.pem"));
const installer = join(dist, setup);
const publisher = process.env.KAYAX_DESKTOP_WINDOWS_SIGNER_THUMBPRINT?.replace(/\s/g, "").toUpperCase();
const profileEku = process.env.KAYAX_DESKTOP_WINDOWS_ARTIFACT_SIGNING_EKU?.trim();
const subject = process.env.KAYAX_DESKTOP_WINDOWS_SIGNER_SUBJECT?.trim();
const certificatePin = /^[0-9A-F]{40}$/.test(publisher || "") && !profileEku && !subject;
const azurePin = !publisher && Boolean(subject) && /^1\.3\.6\.1\.4\.1\.311\.97(?:\.\d+){4,}$/.test(profileEku || "");
if (process.platform !== "win32" || !(certificatePin || azurePin)) {
  throw new Error("Stage on Windows with either the approved certificate thumbprint or the approved Azure Public Trust profile EKU and signer subject.");
}
const windowsPowerShell = join(process.env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const powerShellEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "psmodulepath"));
execFileSync(windowsPowerShell, ["-NoProfile", "-NonInteractive", "-Command", [
  "$ErrorActionPreference = 'Stop'",
  "$signature = Get-AuthenticodeSignature -LiteralPath $env:KAYAX_DESKTOP_STAGE_INSTALLER",
  "if ($signature.Status -ne 'Valid' -or $signature.SignatureType -ne 'Authenticode' -or !$signature.TimeStamperCertificate) { throw ('Expected a trusted, timestamped Authenticode signature. Windows status: ' + $signature.Status) }",
  "$signer = $signature.SignerCertificate",
  "if ($env:KAYAX_DESKTOP_STAGE_PUBLISHER) { if ($signer.Thumbprint -ne $env:KAYAX_DESKTOP_STAGE_PUBLISHER) { throw 'Unexpected signing certificate.' } } else {",
  "  $ekus = $signer.Extensions['2.5.29.37'].EnhancedKeyUsages | ForEach-Object { $_.Value }",
  "  if ($signer.Subject -cne $env:KAYAX_DESKTOP_STAGE_SUBJECT -or $ekus -notcontains '1.3.6.1.4.1.311.97.1.0' -or $ekus -notcontains $env:KAYAX_DESKTOP_STAGE_PROFILE_EKU) { throw 'Unexpected signer or Azure Public Trust certificate profile.' }",
  "}",
].join("\n")], {
  env: {
    ...powerShellEnv, KAYAX_DESKTOP_STAGE_INSTALLER: installer, KAYAX_DESKTOP_STAGE_PUBLISHER: publisher || "",
    KAYAX_DESKTOP_STAGE_PROFILE_EKU: profileEku || "", KAYAX_DESKTOP_STAGE_SUBJECT: subject || "",
  },
  stdio: "inherit", windowsHide: true,
});
const catalog = await readFile(join(release, "catalog.json"));
const apps = readSignedCatalog(catalog, publicKey);
const updateBytes = await readFile(join(dist, updateManifest));
const update = readDesktopUpdate(updateBytes, publicKey);
if (update.version !== manifest.version || update.bytes !== (await stat(installer)).size ||
    update.sha256 !== await fileDigest(installer)) throw new Error("The signed Desktop update does not match the installer.");
async function copyImmutable(source, target) {
  if (await stat(target).then(() => true, (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  })) {
    const [oldHash, newHash] = await Promise.all([fileDigest(target), fileDigest(source)]);
    if (oldHash !== newHash) throw new Error("Refusing to overwrite a published desktop version: " + target);
  } else {
    await copyFile(source, target);
  }
}

for (const item of apps) {
  const bundle = readBundle(await readFile(join(release, item.package)), item);
  if (bundle.permissions.includes("oneforallvideo-local")) {
    await stageOneForAllVideoFiles(bundle, destination, (name, file) => join(release, oneForAllVideoAssetPath(bundle, name, file)));
  }
  if (bundle.permissions.includes("vibecodingstudio-local")) {
    await stageVibeCodingStudioFiles(bundle, destination, (name, file) => join(release, vibeCodingStudioAssetPath(bundle, name, file)));
  }
  if (bundle.permissions.includes("vibepdf-local")) {
    await stageFileModules(bundle, destination, (name, file) => join(release, fileModulePath(name, file)));
  }
  if (bundle.permissions.includes("voiceme-local")) {
    const models = readModelCatalog(Buffer.from(bundle.files["models.json"] || "", "base64").toString("utf8"));
    await stageModelAssets(models, (_language, name, descriptor) => join(release, modelAssetPath(name, descriptor)), destination);
    await stageRuntimeAsset(join(release, modelAssetPath(runtimeArchive.name, runtimeArchive)), destination);
  }
}
await mkdir(join(destination, "packages"), { recursive: true });
await copyImmutable(installer, join(destination, setup));
await copyFile(join(desktop, "node_modules", "@fontsource-variable", "geist", "LICENSE"), join(destination, "geist-license.txt"));
for (const item of apps) await copyImmutable(join(release, item.package), join(destination, item.package));
await copyFile(join(release, "catalog.json"), join(destination, "catalog.next"));
await rename(join(destination, "catalog.next"), join(destination, "catalog.json"));
await copyFile(join(dist, updateManifest), join(destination, "desktop-update.next"));
await rename(join(destination, "desktop-update.next"), join(destination, updateManifest));
console.log(`Staged the installer and ${apps.length} package(s) in ${destination}`);

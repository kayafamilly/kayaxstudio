import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rename, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readBundle, readSignedCatalog } from "../engine/packages.mjs";
import { fileDigest, modelAssetPath, readModelCatalog, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { stageModelAssets, stageRuntimeAsset } from "./voiceme-models.mjs";
import { oneForAllVideoAssetPath } from "../engine/oneforallvideo.mjs";
import { stageOneForAllVideoFiles } from "./oneforallvideo.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(await readFile(join(desktop, "package.json"), "utf8"));
const setup = `kayaXstudio-Desktop-${manifest.version}-Windows-x64.exe`;
const release = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(desktop, "release"));
const dist = resolve(process.env.KAYAX_DESKTOP_DIST || join(desktop, "dist"));
const destination = resolve(process.env.KAYAX_DESKTOP_STAGE_DIR || join(desktop, "..", "public", "downloads", "desktop"));
const publicKey = await readFile(join(desktop, "trust", "public.pem"));
const installer = join(dist, setup);
const publisher = process.env.KAYAX_DESKTOP_WINDOWS_SIGNER_THUMBPRINT?.replace(/\s/g, "").toUpperCase();
if (process.platform !== "win32" || !/^[0-9A-F]{40}$/.test(publisher || "")) {
  throw new Error("Stage on Windows with KAYAX_DESKTOP_WINDOWS_SIGNER_THUMBPRINT set to the publisher certificate.");
}
const windowsPowerShell = join(process.env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const powerShellEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "psmodulepath"));
execFileSync(windowsPowerShell, ["-NoProfile", "-NonInteractive", "-Command", [
  "$ErrorActionPreference = 'Stop'",
  "$signature = Get-AuthenticodeSignature -LiteralPath $env:KAYAX_DESKTOP_STAGE_INSTALLER",
  "if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $env:KAYAX_DESKTOP_STAGE_PUBLISHER -or !$signature.TimeStamperCertificate) { throw ('Expected a trusted, timestamped kayaXstudio Authenticode signature. Windows status: ' + $signature.Status) }",
].join("\n")], {
  env: { ...powerShellEnv, KAYAX_DESKTOP_STAGE_INSTALLER: installer, KAYAX_DESKTOP_STAGE_PUBLISHER: publisher },
  stdio: "inherit", windowsHide: true,
});
const catalog = await readFile(join(release, "catalog.json"));
const apps = readSignedCatalog(catalog, publicKey);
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
console.log(`Staged the installer and ${apps.length} package(s) in ${destination}`);

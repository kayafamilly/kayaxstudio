import { createPublicKey, sign } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite, versionPattern } from "../engine/packages.mjs";
import { installerDigest, installerName, maxInstallerBytes, readDesktopUpdate, updateFormat, updateManifest } from "../engine/desktop-update.mjs";

const desktop = fileURLToPath(new URL("../", import.meta.url));
const dist = resolve(process.argv[2] || join(desktop, "dist"));
const { version } = JSON.parse(await readFile(join(desktop, "package.json"), "utf8"));
const privateKeyPath = process.env.KAYAX_DESKTOP_SIGNING_KEY;
if (!privateKeyPath) throw new Error("Set KAYAX_DESKTOP_SIGNING_KEY to the release signing key file.");
if (!versionPattern.test(version)) throw new Error("Invalid Desktop version.");

const privateKey = await readFile(privateKeyPath);
const publicKey = await readFile(join(desktop, "trust", "public.pem"));
if (!createPublicKey(privateKey).equals(createPublicKey(publicKey))) throw new Error("The private key does not match the engine's public key.");
const file = join(dist, installerName(version));
const { size } = await stat(file);
if (!size || size > maxInstallerBytes) throw new Error("Invalid installer size.");
const payload = Buffer.from(JSON.stringify({
  format: updateFormat, version, bytes: size, sha256: await installerDigest(file),
}));
const manifest = JSON.stringify({
  payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64"),
});
readDesktopUpdate(manifest, publicKey);
await atomicWrite(join(dist, updateManifest), manifest);
console.log(`Desktop update manifest for ${version} written to ${dist}`);

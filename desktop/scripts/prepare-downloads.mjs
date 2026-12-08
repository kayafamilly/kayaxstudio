import { createHash, createPublicKey, sign } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite } from "../engine/packages.mjs";
import { downloadsFormat, downloadsManifest, parseDownloadName, readDownloadsManifest } from "../download-manifest.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const directory = resolve(process.argv[2] || join(desktop, "dist"));
const keyPath = process.env.KAYAX_DESKTOP_SIGNING_KEY;
if (!keyPath) throw new Error("Set KAYAX_DESKTOP_SIGNING_KEY to the release signing key file.");
const [privateKey, publicKey] = await Promise.all([readFile(keyPath), readFile(join(desktop, "trust", "public.pem"))]);
if (!createPublicKey(privateKey).equals(createPublicKey(publicKey))) throw new Error("Release signing key does not match trust/public.pem.");

const artifacts = [];
for (const file of await readdir(directory, { withFileTypes: true })) {
  const target = parseDownloadName(file.name);
  if (!target || !file.isFile()) continue;
  const source = join(directory, file.name);
  const { size } = await stat(source);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(source)) hash.update(chunk);
  artifacts.push({ ...target, bytes: size, sha256: hash.digest("hex") });
}
const payload = Buffer.from(JSON.stringify({ format: downloadsFormat, artifacts }));
const envelope = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
readDownloadsManifest(envelope, publicKey);
await atomicWrite(join(directory, downloadsManifest), envelope);
console.log(`Signed ${artifacts.length} Desktop download(s) in ${directory}`);

import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { downloadsFormat, readDownloadsManifest } from "../download-manifest.mjs";

test("accepts only signed, unique download targets and derives their filenames", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const deb = { platform: "Linux", arch: "x64", format: "deb", version: "1.8.0", bytes: 10, sha256: "a".repeat(64) };
  const encode = (artifacts) => {
    const payload = Buffer.from(JSON.stringify({ format: downloadsFormat, artifacts }));
    return JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
  };
  const encoded = encode([deb]);
  assert.equal(readDownloadsManifest(encoded, publicKey)[0].name, "kayaXstudio-Desktop-1.8.0-Linux-amd64.deb");
  assert.throws(() => readDownloadsManifest(encode([deb, deb]), publicKey), /INVALID_DOWNLOAD_ARTIFACT/);
  assert.throws(() => readDownloadsManifest(encode([{ ...deb, format: "dmg" }]), publicKey), /INVALID_DOWNLOAD_ARTIFACT/);
  assert.throws(() => readDownloadsManifest(encode([{ ...deb, version: "../1.8.0" }]), publicKey), /INVALID_DOWNLOAD_ARTIFACT/);
  const { signature } = JSON.parse(encoded);
  const tampered = JSON.stringify({ ...JSON.parse(encode([{ ...deb, bytes: 11 }])), signature });
  assert.throws(() => readDownloadsManifest(tampered, publicKey), /INVALID_DOWNLOAD_SIGNATURE/);
});

import { verify } from "node:crypto";

export const downloadsFormat = "kayaxstudio-desktop-downloads-v1";
export const downloadsManifest = "downloads.json";
const versionPattern = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const packageName = /^kayaXstudio-Desktop-(\d{1,5}\.\d{1,5}\.\d{1,5})-(macOS|Linux)-([a-z0-9_]+)\.(dmg|deb|rpm)$/;
const formats = {
  dmg: { platform: "macOS", x64: "x64", arm64: "arm64" },
  deb: { platform: "Linux", x64: "amd64", arm64: "arm64" },
  rpm: { platform: "Linux", x64: "x86_64", arm64: "aarch64" },
};

export function parseDownloadName(name) {
  const match = packageName.exec(name);
  if (!match) return null;
  const [, version, platform, suffix, format] = match;
  if (platform !== formats[format].platform) return null;
  const arch = ["x64", "arm64"].find((value) => formats[format][value] === suffix);
  return arch ? { version, platform, arch, format } : null;
}

export function readDownloadsManifest(raw, publicKey) {
  const { payload, signature } = JSON.parse(raw);
  const bytes = Buffer.from(payload, "base64");
  if (!verify(null, bytes, publicKey, Buffer.from(signature, "base64"))) throw new Error("INVALID_DOWNLOAD_SIGNATURE");
  const manifest = JSON.parse(bytes);
  if (manifest.format !== downloadsFormat || !Array.isArray(manifest.artifacts) ||
      manifest.artifacts.length < 1 || manifest.artifacts.length > 6) throw new Error("INVALID_DOWNLOAD_MANIFEST");

  const targets = new Set();
  return manifest.artifacts.map((artifact) => {
    const { platform, arch, format, version, bytes, sha256 } = artifact;
    const target = `${platform}-${arch}-${format}`;
    if (typeof format !== "string" || !Object.hasOwn(formats, format) || platform !== formats[format].platform ||
        (arch !== "x64" && arch !== "arm64") || typeof version !== "string" || !versionPattern.test(version) ||
        targets.has(target) || !Number.isSafeInteger(bytes) || bytes <= 0 ||
        typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error("INVALID_DOWNLOAD_ARTIFACT");
    targets.add(target);
    const name = `kayaXstudio-Desktop-${version}-${platform}-${formats[format][arch]}.${format}`;
    return { platform, arch, format, version, bytes, sha256, name };
  });
}

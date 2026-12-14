import { verify } from "node:crypto";

export const format = 1;
export const maxPackageBytes = 32 * 1024 * 1024;
export const versionPattern = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
export const idPattern = /^[a-z][a-z0-9-]{1,39}$/;

const need = (condition) => { if (!condition) throw new Error("INVALID_PACKAGE"); };
const localized = (value, max) => ["fr", "en"].every((language) =>
  typeof value?.[language] === "string" && value[language].trim().length && value[language].length <= max);

export function compareVersion(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

export function supportsDesktopApp(platform, id) {
  return platform === "win32" || id === "vibetest";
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
    // Desktop 1.10.0: optional update policy. Older engines ignore these fields.
    if (item.minVersion !== undefined) need(typeof item.minVersion === "string" && versionPattern.test(item.minVersion) && compareVersion(item.minVersion, item.version) <= 0);
    if (item.releaseNotes !== undefined) need(localized(item.releaseNotes, 300));
  }
  return catalog.apps;
}

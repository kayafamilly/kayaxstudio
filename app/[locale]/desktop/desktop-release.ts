import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { downloadsManifest, readDownloadsManifest } from "@/desktop/download-manifest.mjs";
import { readSignedCatalog } from "@/desktop/engine/catalog.mjs";

export const downloads = "/downloads/desktop";
const windowsVersions = ["1.11.0", "1.10.0", "1.9.0", "1.8.0", "1.7.9", "1.7.8", "1.7.7", "1.7.6", "1.7.5", "1.7.4", "1.7.3", "1.7.2", "1.7.1", "1.7.0", "1.6.1", "1.5.0", "1.4.2"];
const installerName = (version: string) => `kayaXstudio-Desktop-${version}-Windows-x64.exe`;
const keyPath = path.join(process.cwd(), "desktop/trust/public.pem");

export async function readDesktopRelease(directory: string) {
  const at = (name: string) => path.join(/* turbopackIgnore: true */ directory, name);
  const inspect = (name: string) => stat(at(name)).catch(() => null);
  const [key, published, installers] = await Promise.all([
    readFile(keyPath).catch(() => null),
    access(at("catalog.json")).then(() => true, () => false),
    Promise.all(windowsVersions.map(version => inspect(installerName(version)))),
  ]);
  const windowsVersion = windowsVersions.find((_, index) => installers[index]?.isFile());
  const windows = published && windowsVersion ? { version: windowsVersion, name: installerName(windowsVersion) } : null;

  const catalog = async () => {
    if (!published || !key) return null;
    try {
      const file = await inspect("catalog.json");
      if (!file?.isFile() || file.size > 512 * 1024) return null;
      return readSignedCatalog(await readFile(at("catalog.json")), key);
    } catch {
      return null;
    }
  };
  const native = async () => {
    if (!published || !key) return [];
    try {
      const manifest = readDownloadsManifest(await readFile(at(downloadsManifest), "utf8"), key);
      const available = await Promise.all(manifest.map(async artifact => {
        const file = await inspect(artifact.name);
        return file?.isFile() && file.size === artifact.bytes ? artifact : null;
      }));
      return available.filter(artifact => artifact !== null);
    } catch {
      return [];
    }
  };
  const [catalogApps, nativeFiles] = await Promise.all([catalog(), native()]);
  return { windows, nativeFiles, apps: catalogApps };
}

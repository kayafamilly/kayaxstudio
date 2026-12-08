import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileModulePath, moduleNames, readFileModules } from "../engine/anythingpdf/modules.mjs";
import { fileDigest, matchesAsset } from "../engine/voiceme-assets.mjs";

export async function prepareFileModules(directory) {
  const versions = JSON.parse(await readFile(join(directory, "versions.json"), "utf8"));
  const entries = Object.fromEntries(await Promise.all(moduleNames.map(async name => {
    const archive = join(directory, name + ".zip");
    return [name, { version: versions[name], size: (await stat(archive)).size, sha256: await fileDigest(archive) }];
  })));
  const raw = JSON.stringify({ format: 1, platform: "win32-x64", entries });
  readFileModules({ files: { "runtimes.json": Buffer.from(raw).toString("base64") } });
  return raw;
}

export async function stageFileModules(bundle, destination, sourceFor) {
  const entries = readFileModules(bundle);
  if (!entries) return;
  for (const [name, file] of Object.entries(entries)) {
    const source = sourceFor(name, file);
    if (!await matchesAsset(source, file)) throw new Error(`Mismatched AnythingPDF runtime: ${name}`);
    const path = join(destination, fileModulePath(name, file));
    await mkdir(dirname(path), { recursive: true });
    if (await matchesAsset(path, file)) continue;
    const temporary = path + "." + randomUUID() + ".part";
    try {
      await copyFile(source, temporary);
      if (!await matchesAsset(temporary, file)) throw new Error(`Incomplete AnythingPDF runtime: ${name}`);
      await rename(temporary, path);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

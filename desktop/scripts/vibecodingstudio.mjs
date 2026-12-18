import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fileDigest, matchesAsset } from "../engine/voiceme-assets.mjs";
import { vibeCodingStudioAssetPath, vibeCodingStudioFiles } from "../engine/vibecodingstudio.mjs";

export async function stageVibeCodingStudioFiles(bundle, output, sourceFor) {
  const files = vibeCodingStudioFiles(bundle);
  for (const [name, file] of Object.entries(files)) {
    const destination = join(output, vibeCodingStudioAssetPath(bundle, name, file));
    const source = sourceFor(name, file);
    if (await matchesAsset(destination, file)) continue;
    if (await stat(destination).catch(() => null)) throw new Error("Existing runtime asset does not match its signed digest.");
    if (!await matchesAsset(source, file)) throw new Error(`Runtime asset does not match the manifest: ${name}`);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const portable = process.argv[2] && resolve(process.argv[2]);
  if (!portable) throw new Error("Pass the path to the complete VibeCodingStudio Windows x64 portable directory.");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const source = join(root, "agents", "vibecodingstudio");
  const stage = join(root, ".local", `vibecodingstudio-${JSON.parse(await readFile(join(root, "agents", "vibecodingstudio", "manifest.json"), "utf8")).version}`);
  const files = Object.create(null);
  async function collect(relative = "") {
    for (const entry of await readdir(join(portable, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await collect(name);
      else if (entry.isFile()) {
        const file = join(portable, name);
        files[name] = { size: (await stat(file)).size, sha256: await fileDigest(file) };
      } else throw new Error(`Unsupported runtime asset: ${name}`);
    }
  }
  await collect();
  const manifest = JSON.stringify(files);
  vibeCodingStudioFiles({ files: { "runtime.json": Buffer.from(manifest).toString("base64") } });
  await mkdir(stage, { recursive: true });
  await Promise.all(["manifest.json", "index.html"].map(name => copyFile(join(source, name), join(stage, name))));
  await writeFile(join(stage, "runtime.json"), manifest);
  console.log(stage);
}

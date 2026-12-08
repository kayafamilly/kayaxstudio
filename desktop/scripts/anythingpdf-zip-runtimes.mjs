import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { moduleNames, validFileModuleFolder } from "../engine/anythingpdf/modules.mjs";
import { prepareFileModules } from "./anythingpdf-assets.mjs";

const [input, output, ...selected] = process.argv.slice(2);
if (!input || !output || selected.some(name => !moduleNames.includes(name))) {
  throw new Error("Usage: node scripts/anythingpdf-zip-runtimes.mjs SOURCE OUTPUT [MODULE...]");
}
const source = resolve(input);
const destination = resolve(output);
const versions = JSON.parse(await readFile(join(source, "versions.json"), "utf8"));
const names = selected.length ? [...new Set(selected)] : moduleNames;
const tar = join(process.env.SystemRoot || "C:/Windows", "System32", "tar.exe");
const run = promisify(execFile);
for (const name of names) {
  if (typeof versions[name] !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(versions[name]) ||
      !await validFileModuleFolder(join(source, name), name)) {
    throw new Error(`Invalid runtime folder or version: ${name}`);
  }
}
await mkdir(destination, { recursive: true });
for (const name of names) {
  const temporary = join(destination, `${name}-${randomUUID()}.zip`);
  try {
    await run(tar, ["-a", "-cf", temporary, "--exclude=__pycache__", "-C", join(source, name), "."], { windowsHide: true });
    await rename(temporary, join(destination, `${name}.zip`));
    console.log(`Archived ${name} ${versions[name]}`);
  } finally {
    await rm(temporary, { force: true });
  }
}
if (source !== destination) await copyFile(join(source, "versions.json"), join(destination, "versions.json"));
if (names.length === moduleNames.length) await prepareFileModules(destination);

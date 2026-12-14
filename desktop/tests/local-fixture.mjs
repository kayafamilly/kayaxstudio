// Builds a disposable Desktop shell and signed release from the current sources.
// It uses a throwaway Ed25519 key that exists only in a temporary folder, so the
// Electron smoke tests can run on unreleased code without the release signing key.
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageTestMe } from "../scripts/testme.mjs";

const desktop = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function collect(folder, relative = "") {
  const files = {};
  for (const entry of await readdir(join(folder, relative), { withFileTypes: true })) {
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    if (name === "manifest.json") continue;
    if (entry.isDirectory()) Object.assign(files, await collect(folder, name));
    else files[name] = (await readFile(join(folder, name))).toString("base64");
  }
  return files;
}

export async function packageFolder(folder, overrides = {}) {
  const manifest = { ...JSON.parse(await readFile(join(folder, "manifest.json"), "utf8")), ...overrides };
  const { id, version, entry, permissions, network, minEngineVersion, kind, name, description, category } = manifest;
  const raw = Buffer.from(JSON.stringify({ format: 1, id, version, entry, permissions, network, files: await collect(folder) }));
  const item = {
    id, version, minEngineVersion, kind, name, description, category, package: `packages/${id}-${version}.kaya`,
    bytes: raw.length, sha256: createHash("sha256").update(raw).digest("hex"),
  };
  return { item, raw };
}

export async function sampleApp(version = "1.0.0") {
  const bundle = { format: 1, id: "sample-app", version, entry: "index.html", permissions: [],
    files: { "index.html": Buffer.from("<title>Studio tiers</title><h1>Studio tiers</h1>").toString("base64") } };
  const raw = Buffer.from(JSON.stringify(bundle));
  return { raw, item: {
    id: bundle.id, version, minEngineVersion: "1.0.0", kind: "app",
    name: { fr: "Studio tiers", en: "Independent studio" },
    description: { fr: "Application indépendante de vérification.", en: "Independent fixture application." },
    category: { fr: "Utilitaire", en: "Utility" }, package: `packages/sample-app-${version}.kaya`,
    bytes: raw.length, sha256: createHash("sha256").update(raw).digest("hex"),
  } };
}

/** Creates a temporary shell whose trust key signs the fixture catalogs. */
export async function createFixture() {
  const root = await mkdtemp(join(tmpdir(), "kayax-fixture-"));
  const shell = join(root, "desktop");
  await mkdir(join(shell, "trust"), { recursive: true });
  for (const name of ["engine", "ui", "package.json"]) await cp(join(desktop, name), join(shell, name), { recursive: true });
  await symlink(join(desktop, "node_modules"), join(shell, "node_modules"), "junction");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  await writeFile(join(shell, "trust", "public.pem"), publicKey.export({ type: "spki", format: "pem" }));
  const testme = await stageTestMe(join(root, "testme-stage"));
  async function release(name, entries) {
    const folder = join(root, name);
    await mkdir(join(folder, "packages"), { recursive: true });
    const apps = [];
    for (const { item, raw, extra } of entries) {
      await writeFile(join(folder, item.package), raw);
      apps.push({ ...item, ...extra });
    }
    const payload = Buffer.from(JSON.stringify({ format: 1, apps }));
    await writeFile(join(folder, "catalog.json"), JSON.stringify({
      payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64"),
    }));
    return folder;
  }
  return {
    root, shell, testme, release,
    testmePackage: (overrides) => packageFolder(testme, overrides),
    cleanup: () => rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 }),
  };
}

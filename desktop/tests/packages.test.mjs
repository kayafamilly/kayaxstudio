import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { PackageStore, readBundle, readSignedCatalog } from "../engine/packages.mjs";
import { installOneForAllVideo, oneForAllVideoAssetPath, removeOneForAllVideoRuntime } from "../engine/oneforallvideo.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const bundle = {
  format: 1, id: "sample-agent", version: "1.0.0", entry: "index.html", permissions: [],
  files: { "index.html": Buffer.from("<h1>Agent autonome</h1>").toString("base64") },
};
const digest = (data) => createHash("sha256").update(data).digest("hex");
const raw = Buffer.from(JSON.stringify(bundle));
const item = {
  id: bundle.id, version: bundle.version, minEngineVersion: "1.0.0", kind: "agent",
  name: { fr: "Exemple", en: "Example" }, category: { fr: "Bureautique", en: "Productivity" },
  description: { fr: "Paquet autonome", en: "Independent package" }, bytes: raw.length, sha256: digest(raw),
  package: "packages/sample-agent-1.0.0.kaya",
};
const signed = (entry = item) => {
  const payload = Buffer.from(JSON.stringify({ format: 1, apps: [entry] }));
  return JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
};

test("OneForAllVideo requires a signed portable editor manifest and safe runtime paths", () => {
  const file = { size: 10, sha256: "a".repeat(64) };
  const runtime = { "OneForAllVideo.exe": file, "resources/app.asar": file };
  const parse = (id, files) => {
    const data = Buffer.from(JSON.stringify({
      ...bundle, id, permissions: ["oneforallvideo-local"], files: {
        ...bundle.files, "runtime.json": Buffer.from(JSON.stringify(files)).toString("base64"),
      },
    }));
    return readBundle(data, { ...item, id, bytes: data.length, sha256: digest(data) });
  };
  assert.equal(parse("oneforallvideo", runtime).id, "oneforallvideo");
  assert.throws(() => parse("sample-agent", runtime), /INVALID_PACKAGE/);
  assert.throws(() => parse("oneforallvideo", { ...runtime, "../outside.exe": file }), /INVALID_PACKAGE/);
  assert.throws(() => parse("oneforallvideo", { ...runtime, "resources/APP.ASAR": file }), /INVALID_PACKAGE/);
  assert.throws(() => parse("oneforallvideo", { "OneForAllVideo.exe": file }), /INVALID_PACKAGE/);
});

test("a failed OneForAllVideo transfer preserves the installed runtime", { skip: process.platform !== "win32" }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-video-"));
  const contents = new Map();
  const requests = new Map();
  let failingAsset;
  const server = createServer((request, response) => {
    const count = (requests.get(request.url) ?? 0) + 1;
    requests.set(request.url, count);
    if (request.url === failingAsset || count === 1) return response.writeHead(503).end();
    response.end(contents.get(request.url));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const feed = `http://127.0.0.1:${server.address().port}/`;
  function item(version) {
    const files = {};
    for (const name of ["OneForAllVideo.exe", "resources/app.asar"]) {
      const value = Buffer.from(version + name);
      files[name] = { size: value.length, sha256: digest(value) };
      contents.set("/" + oneForAllVideoAssetPath({ version }, name, files[name]), value);
    }
    return { version, files: { "runtime.json": Buffer.from(JSON.stringify(files)).toString("base64") } };
  }
  await installOneForAllVideo(directory, item("1.0.0"), feed, () => {});
  assert.deepEqual([...requests.values()], [2, 2]);
  const original = await readdir(directory);
  assert.equal(original.length, 1);
  const update = item("1.0.1");
  const files = JSON.parse(Buffer.from(update.files["runtime.json"], "base64"));
  failingAsset = "/" + oneForAllVideoAssetPath(update, "resources/app.asar", files["resources/app.asar"]);
  const completed = "/" + oneForAllVideoAssetPath(update, "OneForAllVideo.exe", files["OneForAllVideo.exe"]);
  await assert.rejects(installOneForAllVideo(directory, update, feed, () => {}), /VIDEO_DOWNLOAD_FAILED/);
  assert.deepEqual((await readdir(directory)).filter(name => !name.endsWith(".partial")), original);
  const priorRequests = requests.get(completed);
  assert.equal(priorRequests, 2);
  failingAsset = undefined;
  await installOneForAllVideo(directory, update, feed, () => {});
  assert.equal(requests.get(completed), priorRequests, "Resume should reuse the verified executable");
  assert.equal((await readdir(directory)).length, 2);
});

test("removing OneForAllVideo frees its runtime and keeps local projects", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-video-uninstall-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtimes = join(directory, "runtimes");
  const profile = join(directory, "agent-profiles", "oneforallvideo");
  await mkdir(join(runtimes, "oneforallvideo", "version"), { recursive: true });
  await mkdir(join(runtimes, "other-agent"));
  await mkdir(profile, { recursive: true });
  const project = join(profile, "project.json");
  await writeFile(project, "{}");

  await removeOneForAllVideoRuntime(directory);
  await removeOneForAllVideoRuntime(directory);

  assert.deepEqual(await readdir(runtimes), ["other-agent"]);
  assert.equal(await readFile(project, "utf8"), "{}");
});

test("rejects altered catalogs, assets outside the package and undeclared privileges", () => {
  assert.deepEqual(readSignedCatalog(signed(), publicKey), [item]);
  const changed = JSON.parse(signed());
  changed.payload = Buffer.from("changed").toString("base64");
  assert.throws(() => readSignedCatalog(JSON.stringify(changed), publicKey), /INVALID_PACKAGE/);
  for (const override of [{ files: { ...bundle.files, "../outside.js": "YQ==" } }, { permissions: ["vibetest-api"] }, { network: ["http://localhost:3000"] }]) {
    const data = Buffer.from(JSON.stringify({ ...bundle, ...override }));
    assert.throws(() => readBundle(data, { ...item, bytes: data.length, sha256: digest(data) }), /INVALID_PACKAGE/);
  }
});

test("limits PDF resources and permissions to VibePDF", () => {
  const files = { ...bundle.files, "vendor/noto.ttf": "YQ==", "vendor/fra.traineddata": "Yg==" };
  function parse(value) {
    const contents = Buffer.from(JSON.stringify(value));
    return readBundle(contents, { ...item, id: value.id, bytes: contents.length, sha256: digest(contents) });
  }
  const pdf = { ...bundle, id: "vibepdf", permissions: ["vibepdf-local"], files };
  assert.deepEqual(parse(pdf).files, files);
  assert.throws(() => parse({ ...pdf, id: "sample-agent" }), /INVALID_PACKAGE/);
  assert.throws(() => parse({ ...pdf, permissions: [] }), /INVALID_PACKAGE/);
  assert.throws(() => parse({ ...pdf, files: { ...files, "vendor/../outside.ttf": "YQ==" } }), /INVALID_PACKAGE/);
});

test("installs an independently produced agent, preserves it on failure, and removes it", async (t) => {
  let servedBundle = raw;
  let servedCatalog = signed();
  const server = createServer((request, response) => {
    response.end(request.url === "/catalog.json" ? servedCatalog : servedBundle);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const directory = await mkdtemp(join(tmpdir(), "kayax-packages-"));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true });
  });
  const feed = `http://127.0.0.1:${server.address().port}/`;
  const store = new PackageStore(directory, feed, publicKey, "1.0.0");
  assert.deepEqual(await store.installed(), []);
  assert.deepEqual(await store.cachedCatalog(), []);
  assert.deepEqual(await store.catalog(), { apps: [item], offline: false });
  assert.deepEqual(await store.cachedCatalog(), [item]);
  await store.install(item.id, () => {});
  assert.deepEqual((await store.load(item.id)).bundle, bundle);
  servedBundle = Buffer.alloc(item.bytes, 1);
  await assert.rejects(store.install(item.id, () => {}), /INVALID_PACKAGE/);
  assert.deepEqual(await store.installed(), [item]);
  servedCatalog = "{}";
  assert.deepEqual(await store.catalog(), { apps: [item], offline: true });
  servedCatalog = signed({ ...item, minEngineVersion: "1.1.0" });
  await store.catalog();
  await assert.rejects(store.install(item.id, () => {}), /ENGINE_UPDATE_REQUIRED/);
  const updated = { ...bundle, version: "1.0.1" };
  servedBundle = Buffer.from(JSON.stringify(updated));
  const renamed = {
    ...item, version: updated.version, name: { fr: "Nouveau nom", en: "New name" },
    package: "packages/sample-agent-1.0.1.kaya", bytes: servedBundle.length, sha256: digest(servedBundle),
  };
  servedCatalog = signed(renamed);
  await store.catalog();
  await store.install(item.id, () => {});
  assert.deepEqual(await store.installed(), [renamed]);
  assert.deepEqual((await store.load(item.id)).bundle, updated);
  await store.remove(item.id);
  assert.deepEqual(await store.installed(), []);
  await writeFile(join(directory, "catalog.json"), "{}");
  assert.deepEqual(await store.cachedCatalog(), []);
});

test("atomic writes retry a rename the system holds for a moment, and only that", async () => {
  const { renameWithRetry } = await import("../engine/packages.mjs");
  const busy = (code) => Object.assign(new Error(code), { code });
  let calls = 0;
  await renameWithRetry("a", "b", 8, async () => { if (++calls < 3) throw busy("EPERM"); });
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(renameWithRetry("a", "b", 8, async () => { calls++; throw busy("ENOENT"); }), /ENOENT/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(renameWithRetry("a", "b", 3, async () => { calls++; throw busy("EBUSY"); }), /EBUSY/);
  assert.equal(calls, 3);
});

import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { PackageStore, readBundle } from "../engine/packages.mjs";
import { installVibeCodingStudio, removeVibeCodingStudioRuntime, vibeCodingStudioAssetPath } from "../engine/vibecodingstudio.mjs";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const file = { size: 10, sha256: "a".repeat(64) };
const runtime = { "VibeCodingStudio.exe": file, "resources/app.asar": file };

function studioBundle(id, files, permissions = ["vibecodingstudio-local"]) {
  return {
    format: 1, id, version: "1.0.0", entry: "index.html", permissions,
    files: {
      "index.html": Buffer.from("<title>VibeCodingStudio</title>").toString("base64"),
      "runtime.json": Buffer.from(JSON.stringify(files)).toString("base64"),
    },
  };
}
function itemFor(raw, id, minEngineVersion = "1.11.0") {
  return {
    id, version: "1.0.0", minEngineVersion, kind: "agent",
    name: { fr: "VibeCodingStudio", en: "VibeCodingStudio" }, category: { fr: "Création de sites", en: "Website builder" },
    description: { fr: "Sites", en: "Websites" }, package: `packages/${id}-1.0.0.kaya`, bytes: raw.length, sha256: digest(raw),
  };
}
const parse = (id, files, permissions) => {
  const raw = Buffer.from(JSON.stringify(studioBundle(id, files, permissions)));
  return readBundle(raw, itemFor(raw, id));
};

test("VibeCodingStudio requires its own permission and a safe portable runtime manifest", () => {
  assert.equal(parse("vibecodingstudio", runtime).id, "vibecodingstudio");
  // The permission belongs to VibeCodingStudio alone, and the OneForAllVideo one is not accepted for it.
  assert.throws(() => parse("oneforallvideo", runtime), /INVALID_PACKAGE/);
  assert.throws(() => parse("sample-agent", runtime), /INVALID_PACKAGE/);
  assert.throws(() => parse("vibecodingstudio", { "OneForAllVideo.exe": file, "resources/app.asar": file }, ["oneforallvideo-local"]), /INVALID_PACKAGE/);
  assert.throws(() => parse("vibecodingstudio", { ...runtime, "../outside.exe": file }), /INVALID_PACKAGE/);
  assert.throws(() => parse("vibecodingstudio", { ...runtime, "resources/APP.ASAR": file }), /INVALID_PACKAGE/);
  assert.throws(() => parse("vibecodingstudio", { "VibeCodingStudio.exe": file }), /INVALID_PACKAGE/);
});

test("a Store older than 1.11.0 lists VibeCodingStudio but refuses to install it", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(JSON.stringify(studioBundle("vibecodingstudio", runtime)));
  const item = itemFor(raw, "vibecodingstudio");
  const payload = Buffer.from(JSON.stringify({ format: 1, apps: [item] }));
  const catalog = JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") });
  let packageRequests = 0;
  const server = createServer((request, response) => {
    if (request.url === "/catalog.json") return response.end(catalog);
    packageRequests++;
    response.end(raw);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const directory = await mkdtemp(join(tmpdir(), "kayax-studio-engine-"));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const store = new PackageStore(directory, `http://127.0.0.1:${server.address().port}/`, publicKey, "1.10.0");
  assert.deepEqual((await store.catalog()).apps.map(({ id }) => id), ["vibecodingstudio"]);
  await assert.rejects(store.install("vibecodingstudio", () => {}), /ENGINE_UPDATE_REQUIRED/);
  assert.equal(packageRequests, 0);
  assert.deepEqual(await store.installed(), []);
});

test("a failed VibeCodingStudio transfer preserves the installed runtime and resumes", { skip: process.platform !== "win32" }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-studio-"));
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
    for (const name of ["VibeCodingStudio.exe", "resources/app.asar"]) {
      const value = Buffer.from(version + name);
      files[name] = { size: value.length, sha256: digest(value) };
      const path = "/" + vibeCodingStudioAssetPath({ version }, name, files[name]);
      assert(path.startsWith("/runtime/vibecodingstudio/"));
      contents.set(path, value);
    }
    return { version, files: { "runtime.json": Buffer.from(JSON.stringify(files)).toString("base64") } };
  }
  await installVibeCodingStudio(directory, item("1.0.0"), feed, () => {});
  assert.deepEqual([...requests.values()], [2, 2]);
  const original = await readdir(directory);
  assert.equal(original.length, 1);
  const update = item("1.0.1");
  const files = JSON.parse(Buffer.from(update.files["runtime.json"], "base64"));
  failingAsset = "/" + vibeCodingStudioAssetPath(update, "resources/app.asar", files["resources/app.asar"]);
  const completed = "/" + vibeCodingStudioAssetPath(update, "VibeCodingStudio.exe", files["VibeCodingStudio.exe"]);
  await assert.rejects(installVibeCodingStudio(directory, update, feed, () => {}), /VIBECODING_DOWNLOAD_FAILED/);
  assert.deepEqual((await readdir(directory)).filter(name => !name.endsWith(".partial")), original);
  const priorRequests = requests.get(completed);
  failingAsset = undefined;
  await installVibeCodingStudio(directory, update, feed, () => {});
  assert.equal(requests.get(completed), priorRequests, "Resume should reuse the verified executable");
  assert.equal((await readdir(directory)).length, 2);
});

test("removing VibeCodingStudio frees only its own runtime", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-studio-uninstall-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtimes = join(directory, "runtimes");
  await mkdir(join(runtimes, "vibecodingstudio", "version"), { recursive: true });
  await mkdir(join(runtimes, "oneforallvideo", "version"), { recursive: true });
  const profile = join(directory, "agent-profiles", "vibecodingstudio");
  await mkdir(profile, { recursive: true });
  await writeFile(join(profile, "settings.json"), "{}");

  await removeVibeCodingStudioRuntime(directory);
  await removeVibeCodingStudioRuntime(directory);

  assert.deepEqual(await readdir(runtimes), ["oneforallvideo"]);
  assert.equal(await readFile(join(profile, "settings.json"), "utf8"), "{}");
});

test("the account site can send the user back to VibeCodingStudio after verification", async () => {
  const { parseAccountReturn } = await import("../engine/account-flow.mjs");
  assert.deepEqual(parseAccountReturn(["kayaxstudio://account/verified?locale=fr&app=vibecodingstudio"]), { locale: "fr", id: "vibecodingstudio" });
  assert.equal(parseAccountReturn(["kayaxstudio://account/verified?locale=fr&app=unknown-app"]), null);
});

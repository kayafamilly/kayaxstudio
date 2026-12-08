import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDesktopUpdater, installerName, readDesktopUpdate, updateFormat } from "../engine/desktop-update.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const original = Buffer.from("Test installer bytes");
const digest = (data) => createHash("sha256").update(data).digest("hex");
const signed = (version, overrides) => {
  const payload = Buffer.from(JSON.stringify({
    format: updateFormat, version, bytes: original.length, sha256: digest(original), ...overrides,
  }));
  return Buffer.from(JSON.stringify({
    payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64"),
  }));
};

test("the manifest authenticates the release and cannot select a path or reuse another signed format", () => {
  const update = readDesktopUpdate(signed("1.7.7", { name: "foreign.exe" }), publicKey);
  assert.equal(update.name, installerName("1.7.7"));
  assert.throws(() => readDesktopUpdate(signed("../evil"), publicKey), /INVALID_UPDATE/);
  assert.throws(() => readDesktopUpdate(signed("1.7.7", { format: 1 }), publicKey), /INVALID_UPDATE/);
  const altered = JSON.parse(signed("1.7.7"));
  altered.payload = JSON.parse(signed("1.7.8")).payload;
  assert.throws(() => readDesktopUpdate(JSON.stringify(altered), publicKey), /INVALID_UPDATE_SIGNATURE/);
});

test("only an intact newer installer can launch, with app windows closed and explicit consent", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kayax-update-"));
  let manifest = signed("1.7.5");
  let body = original;
  let downloads = 0;
  const server = createServer((request, response) => {
    if (request.url === "/desktop-update.json") { response.end(manifest); return; }
    assert.equal(request.url, "/" + installerName("1.7.7"));
    downloads += 1;
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const feed = `http://127.0.0.1:${server.address().port}/`;
  const states = [];
  const started = [];
  let safe = false;
  let quit = false;
  const updater = createDesktopUpdater({
    directory, feed, publicKey, currentVersion: "1.7.6",
    onStatus: (status) => states.push(status.status),
    canRestart: () => safe,
    launch: async (path) => { started.push(path); },
    quit: () => { quit = true; },
  });
  await updater.check();
  assert.equal(downloads, 0);
  manifest = signed("1.7.7");
  body = Buffer.concat([original, Buffer.from("extra")]);
  await updater.check();
  assert.equal(updater.status().status, "idle");
  assert.deepEqual(await readdir(directory), []);
  body = original;
  await Promise.all([updater.check(), updater.check()]);
  assert.equal(downloads, 2);
  assert.deepEqual(updater.status(), { status: "ready", version: "1.7.7" });
  assert.deepEqual(started, []);
  assert.equal(await updater.install(), "busy");

  safe = true;
  const installer = join(directory, installerName("1.7.7"));
  await updater.check();
  assert.equal(downloads, 2);
  await writeFile(installer, Buffer.alloc(original.length));
  assert.equal(await updater.install(), "invalid");
  assert.deepEqual(started, []);
  await updater.check();
  assert.equal(await updater.install(), "started");
  assert.deepEqual(started, [installer]);
  assert.deepEqual(await readFile(installer), original);
  assert.ok(states.includes("downloading"));
  assert.ok(quit);
});

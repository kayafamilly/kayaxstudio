import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";

const project = resolve(fileURLToPath(new URL("../", import.meta.url)));
const temp = await mkdtemp(join(tmpdir(), "kayax-gemini-guide-"));
const shell = join(temp, "shell");
const profile = join(temp, "profile");
const executablePath = process.env.KAYAX_TEST_ELECTRON || join(project, "node_modules", "electron", "dist", "electron.exe");
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const names = { vibetest: "TestMe", vibepdf: "AnythingFile", oneforallvideo: "OneForAllVideo", voiceme: "VoiceMe" };
const bundles = Object.entries(names).map(([id, name]) => {
  const html = Buffer.from(`<h1>${name}</h1>`).toString("base64");
  const bundle = Buffer.from(JSON.stringify({ format: 1, id, version: "1.0.0", entry: "index.html", permissions: [], files: { "index.html": html } }));
  return {
    bundle, item: {
      id, name: { fr: name, en: name }, description: { fr: name, en: name }, category: { fr: "Test", en: "Test" },
      version: "1.0.0", minEngineVersion: "1.7.7", kind: "app", bytes: bundle.length, package: `packages/${id}-1.0.0.kaya`,
      sha256: createHash("sha256").update(bundle).digest("hex"),
    },
  };
});
const payload = Buffer.from(JSON.stringify({ format: 1, apps: bundles.map(({ item }) => item) }));
const catalog = Buffer.from(JSON.stringify({ payload: payload.toString("base64"), signature: sign(null, payload, privateKey).toString("base64") }));
await mkdir(join(shell, "trust"), { recursive: true });
await mkdir(join(profile, "packages"), { recursive: true });
await Promise.all([
  ...["engine", "ui", "package.json"].map(name => cp(join(project, name), join(shell, name), { recursive: true })),
  writeFile(join(shell, "trust", "public.pem"), publicKey.export({ type: "spki", format: "pem" })),
  ...bundles.map(({ item, bundle }) => writeFile(join(profile, "packages", `${item.id}.installed`),
    JSON.stringify({ catalog: catalog.toString("base64"), bundle: bundle.toString("base64") }))),
]);
let keyConnected = false;
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname === "/catalog.json") return response.end(catalog);
  if (url.pathname === "/api/desktop/access") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { appId } = JSON.parse(Buffer.concat(chunks).toString());
    const hint = !keyConnected && appId !== "voiceme" ? { keySetupRequired: true } : {};
    return response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ allowed: true, policy: 2, ...hint }));
  }
  if (url.pathname === "/fr/account/onboarding") {
    assert.equal(url.searchParams.get("intent"), "key");
    return response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end('<h1>Configurer votre clé Google AI Studio</h1><a href="/fr/account?desktop=return">Plus tard</a>');
  }
  response.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let desktop;
try {
  desktop = await electron.launch({ executablePath, args: [shell, "--disable-gpu"], timeout: 70_000,
    env: { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: origin, KAYAX_DESKTOP_FEED: origin + "/" } });
  const store = await desktop.firstWindow();
  await store.waitForURL("kayax://store/");
  await desktop.evaluate(({ dialog }) => {
    globalThis.qaPrompts = [];
    globalThis.qaChoice = 1;
    dialog.showMessageBox = async (_parent, options) => {
      globalThis.qaPrompts.push(options);
      return { response: globalThis.qaChoice };
    };
  });
  const open = id => store.evaluate(app => window.kaya.action("open", app, "fr"), id);
  for (const id of ["vibetest", "vibepdf", "oneforallvideo"]) {
    await open(id);
    await open(id);
  }
  await open("voiceme");
  const prompts = await desktop.evaluate(() => globalThis.qaPrompts);
  assert.deepEqual(prompts.map(prompt => prompt.title), ["TestMe", "TestMe", "AnythingFile", "AnythingFile", "OneForAllVideo", "OneForAllVideo"]);
  for (const prompt of prompts) assert.deepEqual(prompt.buttons, ["Configurer ma clé Google AI Studio", "Continuer sans Gemini", "Annuler"]);
  await desktop.evaluate(() => { globalThis.qaChoice = 0; });
  const next = desktop.waitForEvent("window", { timeout: 15000 });
  await open("vibepdf");
  const guide = await next;
  await guide.getByRole("heading", { name: "Configurer votre clé Google AI Studio" }).waitFor();
  const closed = guide.waitForEvent("close");
  await guide.getByRole("link", { name: "Plus tard" }).click();
  await closed;
  const resumed = desktop.windows().find(page => page.url().startsWith("kayax://vibepdf/"));
  assert(resumed);
  await resumed.getByRole("heading", { name: "AnythingFile" }).waitFor();
  keyConnected = true;
  await open("vibepdf");
  assert.equal(await desktop.evaluate(() => globalThis.qaPrompts.length), 7);
  console.log("PASS Windows key dialog on first open and refocus of all Gemini apps, guide entry, one-time continue, ready key and local VoiceMe.");
} finally {
  await desktop?.close();
  server.close();
}

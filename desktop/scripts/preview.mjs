import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { modelFiles, qualityFiles, runtimeArchive } from "../engine/voiceme-assets.mjs";
import { moduleNames } from "../engine/anythingpdf/modules.mjs";

const directory = resolve(fileURLToPath(new URL("../", import.meta.url)));
const release = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(directory, ".local", "design-release"));
const profile = resolve(process.env.KAYAX_PREVIEW_PROFILE || join(directory, ".local", "store-react-preview-profile"));
const electron = process.env.KAYAX_PREVIEW_ELECTRON || (await import("electron")).default;
const publicCatalog = process.argv.includes("--public");
const voiceAssets = new Set([...Object.keys(modelFiles), ...Object.keys(qualityFiles), runtimeArchive.name]);
if (!publicCatalog) await access(join(release, "catalog.json"));
await mkdir(profile, { recursive: true });

const server = createServer((request, response) => {
  const path = request.url || "";
  const voiceAsset = /^\/models\/voiceme\/[0-9a-f]{64}\/([a-z0-9._-]+)$/.exec(path)?.[1];
  const pdfModule = /^\/runtimes\/anythingpdf\/([a-z]+)\/\d{1,5}\.\d{1,5}\.\d{1,5}\/[a-f0-9]{64}\.zip$/.exec(path)?.[1];
  const packageAsset = /^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya)$/.test(path);
  if (request.method !== "GET" || !(packageAsset || voiceAssets.has(voiceAsset) || moduleNames.includes(pdfModule))) {
    response.writeHead(404).end();
    return;
  }
  const stream = createReadStream(join(release, path.slice(1)));
  stream.once("error", () => {
    if (response.headersSent) response.destroy();
    else response.writeHead(404).end();
  });
  stream.once("open", () => {
    response.setHeader("Content-Type", path.endsWith(".json") ? "application/json" : "application/octet-stream");
    stream.pipe(response);
  });
  response.on("close", () => stream.destroy());
});

if (!publicCatalog) await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
try {
  const child = spawn(electron, [directory], {
    cwd: directory,
    env: {
      ...process.env,
      KAYAX_DESKTOP_PREVIEW: "true",
      KAYAX_DESKTOP_PROFILE: profile,
      KAYAX_DESKTOP_FEED: publicCatalog ? "https://kayaxstudio.com/downloads/desktop/" : `http://127.0.0.1:${server.address().port}/`,
    },
    stdio: "inherit",
  });
  process.exitCode = await new Promise((done, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => done(code || 0));
  });
} finally {
  if (server.listening) server.close();
}

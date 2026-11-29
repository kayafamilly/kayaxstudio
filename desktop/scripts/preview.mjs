import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = resolve(fileURLToPath(new URL("../", import.meta.url)));
const release = resolve(process.env.KAYAX_DESKTOP_RELEASE || join(directory, ".local", "design-release"));
const profile = resolve(process.env.KAYAX_PREVIEW_PROFILE || join(directory, ".local", "store-react-preview-profile"));
const electron = process.env.KAYAX_PREVIEW_ELECTRON || (await import("electron")).default;
const publicCatalog = process.argv.includes("--public");
if (!publicCatalog) await access(join(release, "catalog.json"));
await mkdir(profile, { recursive: true });

const server = createServer((request, response) => {
  const path = request.url || "";
  if (request.method !== "GET" || !/^\/(?:catalog\.json|packages\/[a-z0-9.-]+\.kaya|models\/voiceme\/[0-9a-f]{64}\/(?:model\.safetensors|tokenizer\.json|local\.yaml|pocket-tts\.zip))$/.test(path)) {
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

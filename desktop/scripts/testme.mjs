import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const desktop = fileURLToPath(new URL("..", import.meta.url));

export async function stageTestMe(stage) {
  const vibetest = join(desktop, "agents", "vibetest");
  const manifest = JSON.parse(await readFile(join(vibetest, "manifest.json"), "utf8"));
  stage ||= join(desktop, ".local", `vibetest-${manifest.version}`);
  await mkdir(stage, { recursive: true });
  const assets = [
    [join(vibetest, "index.html"), "index.html"], [join(vibetest, "agent.css"), "agent.css"],
    [join(desktop, "ui", "theme.css"), "theme.css"], [join(desktop, "ui", "kaya-tokens.css"), "kaya-tokens.css"],
    [join(vibetest, "manifest.json"), "manifest.json"], [join(desktop, "ui", "assets", "geist.woff2"), "geist.woff2"],
    [join(desktop, "..", "public", "vibetest-mic-worklet.js"), "vibetest-mic-worklet.js"],
    [join(desktop, "..", "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"), "pdf.worker.js"],
  ];
  await Promise.all(assets.map(([from, to]) => copyFile(from, join(stage, to))));
  const cvLicenses = Object.fromEntries(await Promise.all(["pdfjs-dist", "mammoth", "jszip"].map(async (name) => [
    name, await readFile(join(desktop, "..", "node_modules", name, name === "jszip" ? "LICENSE.markdown" : "LICENSE"), "utf8"),
  ])));
  await writeFile(join(stage, "cv-licenses.json"), JSON.stringify(cvLicenses));
  await build({
    entryPoints: [join(vibetest, "agent.js"), join(vibetest, "cv.js"), join(vibetest, "documents.js")], outdir: stage,
    bundle: true, minify: true, format: "esm", platform: "browser", external: ["/cv.js", "/documents.js"],
  });
  return stage;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(await stageTestMe(process.argv[2] && resolve(process.argv[2])));
}

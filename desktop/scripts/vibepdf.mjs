import { cp, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { prepareFileModules } from "./anythingpdf-assets.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(join(repo, "package.json"));
const source = join(repo, "app_store", "vibepdf");
const agent = join(repo, "desktop", "agents", "vibepdf");
const { id, version } = JSON.parse(await readFile(join(agent, "manifest.json"), "utf8"));
const output = resolve(process.argv[2] || join(repo, "desktop", ".local", `${id}-${version}`));
const generated = join(repo, "public", "vibepdf", "vendor");

await mkdir(output, { recursive: true });
await Promise.all(["index.html", "manifest.json"].map(name => cp(join(agent, name), join(output, name))));
if (process.env.ANYTHINGPDF_RUNTIME_ARCHIVES) {
  await writeFile(join(output, "runtimes.json"), await prepareFileModules(resolve(process.env.ANYTHINGPDF_RUNTIME_ARCHIVES)));
}
const resources = await readdir(join(generated, "resources"));
const assets = [
  "cmaps", "standard_fonts", "wasm", "pdf.worker.min.mjs", "pdfium.wasm", "ocr-worker.min.js",
  "ocr-core/tesseract-core-lstm.wasm.js",
  ...resources.filter(name => /\.(ttf|traineddata)$/.test(name)).map(name => "resources/" + name),
];
const vendor = join(output, "vibepdf", "vendor");
for (const name of assets) {
  const target = join(vendor, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(join(generated, name), target, { recursive: true });
}
const licenses = {};
for (const name of ["LICENSE", "PDFIUM-LICENSE", "PDFIUM-NOTICES", "TESSERACT-LICENSE", "ocr-core/LICENSE", "resources/OFL.txt", "resources/TESSDATA-LICENSE"]) {
  licenses[name] = await readFile(join(generated, name), "utf8");
}
await writeFile(join(output, "licenses.json"), JSON.stringify(licenses));

async function normalize(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await normalize(path);
    else if (entry.name !== entry.name.toLowerCase()) await rename(path, join(directory, entry.name.toLowerCase()));
  }
}
await normalize(vendor);

await build({
  entryPoints: {
    app: join(agent, "entry.tsx"),
    "engine-worker": join(source, "engine.worker.ts"),
    "ocr-worker": join(source, "ocr.worker.ts"),
  },
  outdir: output, bundle: true, minify: true, format: "esm", target: "es2022",
  jsx: "automatic",
  // The desktop shell and the web workspace install React independently.
  alias: {
    react: dirname(require.resolve("react/package.json")),
    "react-dom": dirname(require.resolve("react-dom/package.json")),
  },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "vibepdf-workers",
    setup(builder) {
      builder.onResolve({ filter: /^next\/link$/ }, () => ({ path: "next-link", namespace: "vibepdf-desktop" }));
      builder.onLoad({ filter: /.*/, namespace: "vibepdf-desktop" }, () => ({
        contents: 'export default function WebNavigation() { return null; }',
        loader: "js",
      }));
      builder.onLoad({ filter: /(?:worker-client|ocr-worker-client)\.ts$/ }, async ({ path }) => ({
        contents: (await readFile(path, "utf8"))
          .replace("./engine.worker.ts", "./engine-worker.js")
          .replace("./ocr.worker.ts", "./ocr-worker.js")
          .replace(/import\.meta\.url\)/g, 'import.meta.url), { type: "module" }'),
        loader: "ts",
      }));
    },
  }],
});
const postcss = require("postcss");
const tailwind = require("tailwindcss");
const css = await postcss([tailwind({
  content: [join(source, "**/*.{ts,tsx}")],
  theme: { extend: { fontFamily: { display: ["Segoe UI", "sans-serif"], sans: ["Segoe UI", "sans-serif"] } } },
})]).process("@tailwind base;\n@tailwind components;\n@tailwind utilities;", { from: undefined });
await writeFile(join(output, "app.css"), css.css + "\n" + await readFile(join(agent, "dark.css"), "utf8"));
console.log(`VibePDF staged at ${output}`);

import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { slideRulesCss } from "../node_modules/@astryxdesign/core/dist/Layer/layerSlideRules.js";

const desktop = fileURLToPath(new URL("../", import.meta.url));
await mkdir(new URL("../.local/renderer-theme/", import.meta.url), { recursive: true });
execFileSync(process.execPath, [
  "node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs", "theme", "build",
  "renderer/theme.ts", "--out", ".local/renderer-theme/kaya.css",
], { cwd: desktop, stdio: "inherit" });
// Astryx normally injects these static anchor-position rules on first use.
// Compile them with the shell CSS so the Electron protocol can retain style-src 'self'.
await writeFile(new URL("../.local/renderer-theme/layers.css", import.meta.url), slideRulesCss());
await copyFile(new URL("../node_modules/@fontsource/barlow-condensed/LICENSE", import.meta.url),
  new URL("../ui/assets/renderer-barlow-license.txt", import.meta.url));

await build({
  absWorkingDir: desktop,
  entryPoints: { renderer: "renderer/index.tsx" },
  outdir: "ui",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  loader: { ".woff2": "file" },
  assetNames: "assets/renderer-[name]",
  define: { "process.env.NODE_ENV": '"production"' },
});

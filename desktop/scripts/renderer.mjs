import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

// The Store renderer (React + kx-ui) is bundled by Vite into ui/renderer.js, ui/renderer.css
// and ui/assets/renderer-*. Heavy effects (Three.js, Paper Shaders) are split into lazy chunks.
await build({ configFile: fileURLToPath(new URL("../vite.config.mjs", import.meta.url)), logLevel: "warn" });

// The bundled variable fonts are under the SIL Open Font License, which travels with them.
for (const font of ["geist", "geist-mono", "bricolage-grotesque"]) {
  await copyFile(new URL(`../node_modules/@fontsource-variable/${font}/LICENSE`, import.meta.url),
    new URL(`../ui/assets/renderer-${font}-license.txt`, import.meta.url));
}

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The Electron protocol only serves lowercase flat names (`kayax://store/assets/name.ext`),
// so every emitted file gets a sanitised name and a hexadecimal hash.
const safe = (name = "asset") => name.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "") || "asset";
const extension = (name = "") => name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? "";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "/",
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: "ui",
    emptyOutDir: false,
    target: "es2022",
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      input: { renderer: "renderer/index.tsx" },
      output: {
        hashCharacters: "hex",
        entryFileNames: "renderer.js",
        chunkFileNames: (chunk) => `assets/renderer-${safe(chunk.name)}-[hash].js`,
        assetFileNames: (asset) => {
          const name = asset.names?.[0] ?? "asset";
          if (name.endsWith(".css")) return "renderer.css";
          return `assets/renderer-${safe(name)}-[hash]${extension(name)}`;
        },
      },
    },
  },
});

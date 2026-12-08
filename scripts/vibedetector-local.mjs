import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

if (Number(process.versions.node.split(".")[0]) < 24) {
  console.error("VibeDetector requires Node.js 24 (the installed SQLite runtime).");
  process.exit(1);
}
if (existsSync(".env.local")) loadEnvFile(".env.local");
const port = Number(process.env.VIBEDETECTOR_LOCAL_PORT || "3037");
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid VIBEDETECTOR_LOCAL_PORT");
const env = { ...process.env, NODE_ENV: "development", VIBEDETECTOR_ENABLED: "true",
  KAYAX_NEXT_DIST_DIR: ".next-vibedetector-local",
  VIBEDETECTOR_WORKER_TOKEN: randomBytes(32).toString("hex"),
  VIBEDETECTOR_WORKER_PORT: "3015", VIBEDETECTOR_WORKER_URL: "http://127.0.0.1:3015",
};
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (process.platform === "win32" && child.pid) spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else child.kill();
  }
}
for (const args of [["scripts/vibedetector-worker.mjs"], ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)]]) {
  const child = spawn(process.execPath, args, { env, stdio: "inherit", windowsHide: true, shell: false });
  children.push(child);
  child.on("error", () => { console.error("A local VibeDetector service could not start."); stop(1); });
  child.on("exit", code => stop(code ?? 1));
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
console.log(`Local VibeDetector: http://127.0.0.1:${port}/fr/labs/vibedetector (no account or daily quota).`);
if (!env.OPENROUTER_API_KEY) console.log("The shared OPENROUTER_API_KEY is missing; metadata inspection works, but visual fallback needs this key.");

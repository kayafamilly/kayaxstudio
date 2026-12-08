import { spawn } from "node:child_process";
import path from "node:path";

const python = process.env.VIBEDETECTOR_PYTHON || path.resolve(".data/vibedetector-venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const child = spawn(python, ["app_store/VibeDetector/worker/server.py"], { stdio: "inherit", windowsHide: true, shell: false });
child.on("error", () => { console.error("Python worker could not start. See app_store/VibeDetector/README.md."); process.exitCode = 1; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", code => { process.exitCode = code ?? 1; });

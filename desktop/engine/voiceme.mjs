import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./packages.mjs";
import { installModel, modelPaths, modelStatus, voiceQualityPaths } from "./voiceme-assets.mjs";
import { generateVerifiedVoice, voiceTones } from "./voiceme-quality.mjs";
import { wavDuration } from "./voiceme-wav.mjs";

export { wavDuration } from "./voiceme-wav.mjs";

const providers = {
  model: "https://huggingface.co/kyutai/pocket-tts",
  license: "https://creativecommons.org/licenses/by/4.0/",
};
const publicErrors = new Set([
  "BUSY", "CANCELLED", "DOWNLOAD_FAILED",
  "INVALID_AUDIO", "INVALID_INPUT", "MODEL_REQUIRED", "NO_VOICE", "NO_AUDIO",
  "RUNTIME_INVALID", "SYNTHESIS_FAILED", "UNSUPPORTED_PLATFORM", "DRAFT_UNAVAILABLE",
  "VERIFICATION_FAILED",
  "PROVIDER_QUOTA", "SOURCES_REQUIRED",
  "ACCOUNT_REQUIRED", "SIGN_IN_REQUIRED", "EMAIL_NOT_VERIFIED", "ACCESS_UNAVAILABLE",
]);

function run(executable, args, cwd, signal, input) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(executable, args, { cwd, signal, windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
    child.stdin.on("error", () => {});
    let spawnError;
    child.once("error", (error) => { spawnError = error; });
    child.once("close", (code) => {
      if (signal.aborted) reject(signal.reason);
      else if (spawnError || code !== 0) reject(new Error((code >>> 0) === 0xc000001d ? "UNSUPPORTED_PLATFORM" : "SYNTHESIS_FAILED"));
      else resolve();
    });
    child.stdin.end(input);
  });
}

export async function removeAbandonedVoiceMeJobs(root) {
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  await Promise.all(entries
    .filter((entry) => entry.isDirectory() && /^job-[a-zA-Z0-9]{6}$/.test(entry.name))
    .map((entry) => rm(join(root, entry.name), { recursive: true, force: true, maxRetries: 2 })));
}

export function createVoiceMe({ root, window, dialog, openExternal, draft, models, feed, authorizeGeneration }) {
  let active;
  let finalizing = false;
  let result;
  async function exclusive(operation, timeout, task) {
    if (active) throw new Error("BUSY");
    const controller = new AbortController();
    active = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)]);
    try {
      return await task(signal);
    } catch (error) {
      if (controller.signal.aborted) throw new Error("CANCELLED");
      if (signal.aborted) throw new Error(operation === "setup" ? "DOWNLOAD_FAILED" : "SYNTHESIS_FAILED");
      throw error;
    } finally {
      finalizing = false;
      active = undefined;
    }
  }
  async function localJob(language, signal, task) {
    const paths = modelPaths(root, language);
    if (!(await modelStatus(root, language, models)).ready) throw new Error("MODEL_REQUIRED");
    signal.throwIfAborted();
    const temporary = await mkdtemp(join(root, "job-"));
    try {
      return await task(paths, paths.executable, temporary, signal);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }
  function cancel() { if (!finalizing) active?.abort(); }
  return {
    cancel,
    async invoke(action, value = {}) {
      try {
        switch (action) {
          case "status":
            return { ...await modelStatus(root, value.language, models), drafting: Boolean(draft) };
          case "link":
            if (!Object.hasOwn(providers, value.destination)) throw new Error("INVALID_INPUT");
            await openExternal(providers[value.destination]);
            return {};
          case "cancel":
            cancel();
            return {};
          case "setup":
            return await exclusive(action, 900_000, async (signal) => {
              let previous = "";
              try {
                await installModel(root, value.language, models, feed, signal, (stage, progress) => {
                  const percent = Math.floor(progress * 100);
                  const step = stage + percent;
                  if (step === previous || window.isDestroyed()) return;
                  previous = step;
                  window.webContents.send("voiceme:progress", { stage, percent });
                });
              } catch (error) {
                if (publicErrors.has(error?.message)) throw error;
                throw new Error("DOWNLOAD_FAILED", { cause: error });
              }
              return await modelStatus(root, value.language, models);
            });
          case "enroll":
            return await exclusive(action, 180_000, (signal) => localJob(value.language, signal, async (paths, exe, temp) => {
              if (value.consent !== true || !ArrayBuffer.isView(value.wav) || value.wav.byteLength > 1_441_000) throw new Error("INVALID_AUDIO");
              const wav = Buffer.from(value.wav);
              const duration = wavDuration(wav);
              if (duration < 10 || duration > 30) throw new Error("INVALID_AUDIO");
              const input = join(temp, "reference.wav");
              const output = join(temp, "voice.safetensors");
              await writeFile(input, wav, { flag: "wx" });
              await run(exe, ["export-voice", input, output, "--config", paths.config, "--quiet"], paths.directory, signal);
              if (!(await stat(output)).size) throw new Error("SYNTHESIS_FAILED");
              signal.throwIfAborted();
              await rename(output, paths.profile);
              result = undefined;
              return { voice: true };
            }));
          case "generate":
            return await exclusive(action, 600_000, (signal) => localJob(value.language, signal, async (paths, exe, temp) => {
              if (typeof value.text !== "string" || !value.text.trim() || value.text.length > 8_000) throw new Error("INVALID_INPUT");
              if (!(await stat(paths.profile).catch(() => null))?.size) throw new Error("NO_VOICE");
              if (!Object.hasOwn(voiceTones, value.tone)) throw new Error("INVALID_INPUT");
              await authorizeGeneration("check", signal);
              signal.throwIfAborted();
              const quality = voiceQualityPaths(root, models);
              let wav;
              if (quality) {
                const verified = await generateVerifiedVoice({ ...value, paths, quality, temp, signal, run });
                if (verified.suspect) return { error: "SUSPECTED_OMISSION", passage: verified.suspect };
                wav = verified.wav;
              } else {
                const output = join(temp, "speech.wav");
                const temperatures = { neutral: "0.3", calm: "0.25", energetic: "0.45" };
                await run(exe, ["generate", "--text", "-", "--voice", paths.profile, "--output-path", output,
                  "--config", paths.config, "--temperature", temperatures[value.tone], "--quiet"], paths.directory, signal, value.text.trim());
                if ((await stat(output)).size > 32 * 1024 * 1024) throw new Error("SYNTHESIS_FAILED");
                wav = await readFile(output);
              }
              const duration = wavDuration(wav);
              signal.throwIfAborted();
              // Once the debit starts, keep a successful result even if a late cancel arrives.
              finalizing = true;
              if (window && !window.isDestroyed()) {
                window.webContents.send("voiceme:finalizing");
              }
              await authorizeGeneration("consume");
              result = { wav, duration };
              return { wav: new Uint8Array(result.wav), duration: result.duration };
            }));
          case "delete":
            return await exclusive(action, 10_000, async () => {
              await rm(modelPaths(root, value.language).profile, { force: true });
              result = undefined;
              return { voice: false };
            });
          case "save":
            return await exclusive(action, 600_000, async (signal) => {
              if (!result) throw new Error("NO_AUDIO");
              const choice = await dialog.showSaveDialog(window, {
                defaultPath: "VoiceMe.wav", filters: [{ name: "WAV", extensions: ["wav"] }],
              });
              if (choice.canceled || !choice.filePath) return { saved: false };
              await atomicWrite(choice.filePath, result.wav, signal);
              return { saved: true };
            });
          case "draft":
            if (!draft) throw new Error("DRAFT_UNAVAILABLE");
            return await exclusive(action, 52_000, (signal) => draft(value, signal));
          default:
            throw new Error("INVALID_INPUT");
        }
      } catch (error) {
        return { error: publicErrors.has(error?.message) ? error.message : "SYNTHESIS_FAILED" };
      }
    },
  };
}

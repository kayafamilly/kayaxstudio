import { spawn } from "node:child_process";
import { createHash, randomUUID, verify } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { compareVersion, limitedDownload, versionPattern } from "./packages.mjs";

export const updateFormat = "kayaxstudio-desktop-windows-x64-v1";
export const updateManifest = "desktop-update.json";
export const maxInstallerBytes = 256 * 1024 * 1024;
export const installerName = (version) => `kayaXstudio-Desktop-${version}-Windows-x64.exe`;
const installerPattern = /^kayaXstudio-Desktop-\d{1,5}\.\d{1,5}\.\d{1,5}-Windows-x64\.exe(?:\.[a-f0-9-]{36}\.part)?$/;
const empty = { status: "idle" };

export function readDesktopUpdate(raw, publicKey) {
  const envelope = JSON.parse(raw);
  const payload = Buffer.from(envelope.payload, "base64");
  if (!verify(null, payload, publicKey, Buffer.from(envelope.signature, "base64"))) throw new Error("INVALID_UPDATE_SIGNATURE");
  const update = JSON.parse(payload);
  if (update.format !== updateFormat || typeof update.version !== "string" || !versionPattern.test(update.version) ||
      !Number.isSafeInteger(update.bytes) || update.bytes <= 0 || update.bytes > maxInstallerBytes ||
      typeof update.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(update.sha256)) throw new Error("INVALID_UPDATE");
  return { ...update, name: installerName(update.version) };
}

export async function installerDigest(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function checkInstaller(file, update) {
  try {
    const info = await stat(file);
    return info.isFile() && info.size === update.bytes && await installerDigest(file) === update.sha256;
  } catch {
    return false;
  }
}

async function downloadInstaller(root, file, update) {
  const temporary = `${file}.${randomUUID()}.part`;
  const hash = createHash("sha256");
  let bytes = 0;
  const verifier = new Transform({
    transform(chunk, _encoding, done) {
      bytes += chunk.length;
      if (bytes > update.bytes) return done(new Error("INVALID_UPDATE_SIZE"));
      hash.update(chunk);
      done(null, chunk);
    },
  });
  const signal = AbortSignal.timeout(15 * 60_000);
  try {
    const response = await fetch(new URL(update.name, root), { redirect: "error", signal });
    if (!response.ok || !response.body) throw new Error("UPDATE_DOWNLOAD_FAILED");
    await pipeline(Readable.fromWeb(response.body), verifier, createWriteStream(temporary, { flags: "wx" }), { signal });
    if (bytes !== update.bytes || hash.digest("hex") !== update.sha256) throw new Error("INVALID_UPDATE_INSTALLER");
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function launchDesktopInstaller(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, ["/S", "--updated", "--force-run"], {
      cwd: dirname(file), detached: true, stdio: "ignore", windowsHide: true,
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export function createDesktopUpdater({ directory, feed, publicKey, currentVersion, onStatus, canRestart, quit, launch = launchDesktopInstaller }) {
  let pending;
  let checking;
  let state = empty;
  function publish(next) {
    state = next;
    onStatus(next);
  }

  async function checkOnce() {
    const bytes = await limitedDownload(new URL(updateManifest, feed), 4096, undefined, 10_000);
    const update = readDesktopUpdate(bytes, publicKey);
    await mkdir(directory, { recursive: true });
    const isNewer = compareVersion(update.version, currentVersion) > 0;
    for (const name of await readdir(directory)) {
      if (installerPattern.test(name) && (!isNewer || name !== update.name)) {
        await rm(join(directory, name), { force: true }).catch(() => {});
      }
    }
    if (!isNewer) {
      pending = undefined;
      publish(empty);
      return;
    }
    const file = join(directory, update.name);
    if (!await checkInstaller(file, update)) {
      pending = undefined;
      publish({ status: "downloading", version: update.version });
      await downloadInstaller(feed, file, update);
    }
    pending = { file, update };
    publish({ status: "ready", version: update.version });
  }

  return {
    status: () => state,
    check() {
      if (state.status === "installing") return;
      checking ??= checkOnce().catch(() => {
        if (!pending) publish(empty);
      }).finally(() => { checking = undefined; });
      return checking;
    },
    async install() {
      if (checking || !pending || state.status !== "ready") return "unavailable";
      if (!canRestart()) return "busy";
      const { file, update } = pending;
      publish({ status: "installing", version: update.version });
      if (!await checkInstaller(file, update)) {
        pending = undefined;
        publish(empty);
        return "invalid";
      }
      try {
        if (!canRestart()) {
          publish({ status: "ready", version: update.version });
          return "busy";
        }
        await launch(file);
      } catch {
        publish({ status: "ready", version: update.version });
        return "unavailable";
      }
      quit();
      return "started";
    },
  };
}

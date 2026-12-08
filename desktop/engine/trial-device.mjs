import { execFile } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const domain = "com.kayaxstudio.desktop/guest-trial/v1";
let pendingDeviceId;

async function windowsId() {
  const registry = join(process.env.SystemRoot || "C:/Windows", "System32", "reg.exe");
  const { stdout } = await exec(registry, [
    "query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64",
  ], { windowsHide: true, timeout: 5000, maxBuffer: 4096 });
  const guid = stdout.match(new RegExp(`^\\s*MachineGuid\\s+REG_SZ\\s+(${uuid})\\s*$`, "im"))?.[1];
  if (!guid) throw new Error("ACCESS_UNAVAILABLE");
  return createHash("sha256").update(domain + "\0").update(guid.toLowerCase()).digest("hex");
}

async function systemId() {
  if (process.platform === "win32") return windowsId();
  let id;
  if (process.platform === "darwin") {
    const { stdout } = await exec("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], {
      timeout: 5000, maxBuffer: 256 * 1024,
    });
    id = stdout.match(new RegExp(`"IOPlatformUUID"\\s*=\\s*"(${uuid})"`, "i"))?.[1];
  } else if (process.platform === "linux") {
    for (const path of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
      const value = (await readFile(path, "utf8").catch(() => "")).trim();
      if (/^[a-f0-9]{32}$/i.test(value) && !/^0+$/.test(value)) {
        id = value;
        break;
      }
    }
  }
  if (!id || /^0+$/.test(id.replaceAll("-", ""))) throw new Error("ACCESS_UNAVAILABLE");
  return createHmac("sha256", `${domain}/${process.platform}`).update(id.toLowerCase()).digest("hex");
}

export function trialDeviceId() {
  pendingDeviceId ??= systemId().catch(() => {
    pendingDeviceId = undefined;
    throw new Error("ACCESS_UNAVAILABLE");
  });
  return pendingDeviceId;
}

import { readFile } from "node:fs/promises";
import { atomicWrite } from "./packages.mjs";
import { compareVersion } from "./catalog.mjs";

/**
 * Compares an installed app with the signed catalog.
 * Returns null when it is up to date, otherwise what the update dialog needs.
 */
export function updateState(installed, published) {
  if (!installed || !published || installed.id !== published.id) return null;
  const required = typeof published.minVersion === "string" && compareVersion(installed.version, published.minVersion) < 0;
  if (!required && compareVersion(published.version, installed.version) <= 0) return null;
  return {
    id: installed.id,
    name: published.name,
    installed: installed.version,
    version: published.version,
    minVersion: published.minVersion ?? null,
    required,
    releaseNotes: published.releaseNotes ?? null,
  };
}

/** Remembers, in the Desktop profile, which optional versions were already offered. */
export function createUpdatePrompts(file) {
  let cache;
  async function read() {
    if (cache) return cache;
    const saved = JSON.parse(await readFile(file, "utf8").catch(() => "{}"));
    cache = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    return cache;
  }
  return {
    async offered(id, version) {
      return (await read())[id] === version;
    },
    async remember(id, version) {
      const values = await read();
      if (values[id] === version) return;
      values[id] = version;
      await atomicWrite(file, JSON.stringify(values));
    },
  };
}

/**
 * Decides whether an app may open.
 * - Under the catalog's minVersion: APP_UPDATE_REQUIRED, also offline when the cached catalog says so.
 * - A newer optional version not offered yet: APP_UPDATE_AVAILABLE (online only).
 */
export async function openDecision(state, { offline, prompts, skipOptional = false }) {
  if (!state) return null;
  if (state.required) return "APP_UPDATE_REQUIRED";
  if (offline || skipOptional || await prompts.offered(state.id, state.version)) return null;
  return "APP_UPDATE_AVAILABLE";
}

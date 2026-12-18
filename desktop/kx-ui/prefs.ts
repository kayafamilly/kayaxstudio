import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type MotionChoice = "system" | "reduced";
export type EffectsChoice = "auto" | "high" | "balanced" | "eco";
export type Prefs = { theme: ThemeChoice; motion: MotionChoice; effects: EffectsChoice };

const key = "kx-prefs-v1";
const defaults: Prefs = { theme: "system", motion: "system", effects: "auto" };
let prefs: Prefs = read();
const listeners = new Set<() => void>();
const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
const systemDark = matchMedia("(prefers-color-scheme: dark)");

function read(): Prefs {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) || "{}") }; } catch { return defaults; }
}

function apply() {
  const root = document.documentElement;
  if (prefs.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
  if (prefs.motion === "reduced") root.dataset.motion = "reduced";
  else delete root.dataset.motion;
  root.dataset.effects = effectsLevel();
}

export function setPrefs(next: Partial<Prefs>) {
  prefs = { ...prefs, ...next };
  localStorage.setItem(key, JSON.stringify(prefs));
  apply();
  for (const listener of listeners) listener();
}

export function getPrefs() { return prefs; }

export function usePrefs() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => prefs);
}

export const reducedMotion = () => prefs.motion === "reduced" || systemMotion.matches;
export const isDark = () => prefs.theme === "dark" || (prefs.theme === "system" && systemDark.matches);

let webgl2: boolean | undefined;
/** Paper Shaders and three.js need WebGL 2; some VMs, remote sessions and blocklisted GPUs do not have it. */
export function webgl2Available() {
  if (webgl2 === undefined) {
    try {
      const context = document.createElement("canvas").getContext("webgl2");
      webgl2 = Boolean(context);
      context?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}

/** The effective effects tier: 3D and live shaders only where the machine can afford them. */
export function effectsLevel(): Exclude<EffectsChoice, "auto"> {
  if (reducedMotion() || !webgl2Available()) return "eco";
  if (prefs.effects !== "auto") return prefs.effects;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores >= 8 && memory >= 8 ? "high" : cores >= 4 ? "balanced" : "eco";
}

export function useEffectsLevel() {
  usePrefs();
  useSyncExternalStore((listener) => {
    systemMotion.addEventListener("change", listener);
    return () => systemMotion.removeEventListener("change", listener);
  }, () => systemMotion.matches);
  return effectsLevel();
}

export function useReducedMotion() {
  usePrefs();
  return useSyncExternalStore((listener) => {
    systemMotion.addEventListener("change", listener);
    return () => systemMotion.removeEventListener("change", listener);
  }, () => reducedMotion());
}

for (const query of [systemMotion, systemDark]) query.addEventListener("change", () => {
  apply();
  for (const listener of listeners) listener();
});
apply();

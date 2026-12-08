import { safeStorage } from "electron";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./packages.mjs";

// Pay-as-you-go AI provider (OpenRouter). The key stays on this computer, encrypted by the system.
const keyPattern = /^sk-or-[A-Za-z0-9_-]{20,200}$/;
const money = (value) => typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : null;

async function keyInfo(key) {
  const response = await fetch("https://openrouter.ai/api/v1/key", {
    headers: { Authorization: `Bearer ${key}` }, redirect: "error", signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response) throw new Error("NETWORK_ERROR");
  if (response.status === 401 || response.status === 403) throw new Error("INVALID_KEY");
  if (!response.ok) throw new Error("PROVIDER_UNAVAILABLE");
  const data = (await response.json().catch(() => null))?.data;
  if (!data || typeof data !== "object") throw new Error("PROVIDER_UNAVAILABLE");
  return {
    usageDaily: money(data.usage_daily), usageMonthly: money(data.usage_monthly), usageTotal: money(data.usage),
    limit: money(data.limit), limitRemaining: money(data.limit_remaining),
  };
}

export function createProviders(folder) {
  const keyFile = join(folder, "openrouter.key");
  const budgetFile = join(folder, "budget.json");

  async function readKey() {
    const bytes = await readFile(keyFile).catch(() => null);
    if (!bytes || !safeStorage.isEncryptionAvailable()) return null;
    try { return safeStorage.decryptString(bytes); } catch { return null; }
  }

  async function budget() {
    const saved = JSON.parse(await readFile(budgetFile, "utf8").catch(() => "{}"));
    return typeof saved?.monthly === "number" && saved.monthly > 0 ? saved.monthly : null;
  }

  return {
    async status() {
      const key = await readKey();
      const monthlyBudget = await budget();
      if (!key) return { connected: false, monthlyBudget };
      try { return { connected: true, hint: key.slice(-4), monthlyBudget, ...await keyInfo(key) }; }
      catch (error) { return { connected: true, hint: key.slice(-4), monthlyBudget, error: error.message }; }
    },
    async save(key) {
      if (typeof key !== "string" || !keyPattern.test(key.trim())) throw new Error("INVALID_KEY");
      if (!safeStorage.isEncryptionAvailable()) throw new Error("ENCRYPTION_UNAVAILABLE");
      await keyInfo(key.trim());
      await mkdir(folder, { recursive: true });
      await rm(keyFile, { force: true });
      await atomicWrite(keyFile, safeStorage.encryptString(key.trim()));
      return this.status();
    },
    async remove() {
      await rm(keyFile, { force: true });
      return this.status();
    },
    async setBudget(value) {
      if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 10000)) throw new Error("INVALID_INPUT");
      await mkdir(folder, { recursive: true });
      await rm(budgetFile, { force: true });
      await atomicWrite(budgetFile, JSON.stringify({ monthly: value === null ? null : Math.round(value * 100) / 100 }));
      return this.status();
    },
  };
}

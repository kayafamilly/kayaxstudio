import { createHash } from "node:crypto";
import { ApiError } from "@google/genai";

const quotaState = globalThis as typeof globalThis & { __vibetestDailyLimits?: Map<string, number> };
const dailyLimits = quotaState.__vibetestDailyLimits ??= new Map<string, number>();
const maxTrackedLimits = 256;
export class KnownDailyGeminiQuota extends Error {}

export function isGeminiQuota(error: unknown): boolean {
  return error instanceof KnownDailyGeminiQuota || error instanceof ApiError && error.status === 429;
}

export async function tryGeminiKeys<T>(
  key: string, backupKey: string | undefined, request: (key: string, usingBackup: boolean) => Promise<T>,
): Promise<T> {
  try {
    return await request(key, false);
  } catch (error) {
    if (!backupKey || !isGeminiQuota(error)) throw error;
    return request(backupKey, true);
  }
}

function dailyRetryDelay(error: unknown) {
  if (!isGeminiQuota(error) || !(error instanceof Error)) return 0;
  try {
    const payload = JSON.parse(error.message.slice(error.message.indexOf("{")));
    const details = (payload?.error ?? payload)?.details;
    if (!Array.isArray(details) || !details.some(detail => Array.isArray(detail.violations) &&
      detail.violations.some((item: { quotaId?: string }) => /PerDay/i.test(item.quotaId || "")))) return 0;
    const seconds = Number(details.find(detail => typeof detail.retryDelay === "string")?.retryDelay.replace(/s$/, ""));
    return Number.isFinite(seconds) ? Math.min(seconds * 1_000, 86_400_000) : 0;
  } catch {
    return 0;
  }
}

export async function withGeminiQuota<T>(key: string, model: string, request: () => Promise<T>): Promise<T> {
  const effectiveModel = model === "gemini-3.7-flash" ? "gemini-3.8-flash" : model === "gemini-3.5-flash" ? "gemini-3.6-flash" : model;
  const scope = createHash("sha256").update(key).digest("hex") + ":" + effectiveModel;
  const blockedUntil = dailyLimits.get(scope);
  if (blockedUntil && blockedUntil > Date.now()) {
    throw new KnownDailyGeminiQuota("Gemini daily quota is exhausted");
  }
  dailyLimits.delete(scope);
  try {
    return await request();
  } catch (error) {
    const retryDelay = dailyRetryDelay(error);
    if (retryDelay > 0) {
      if (dailyLimits.size >= maxTrackedLimits) dailyLimits.delete(dailyLimits.keys().next().value!);
      dailyLimits.set(scope, Date.now() + retryDelay);
    }
    throw error;
  }
}

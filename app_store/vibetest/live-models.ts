/**
 * Gemini Live models used by TestMe, from first choice to last resort.
 * The client receives the lifecycle and the fallback chain from the server,
 * so no other file compares model names.
 */
export const GEMINI_4_LIVE = "gemini-4-live";
export const EXTENDED_LIVE_MODEL = "gemini-3.8-live-extended-thinking";
export const STANDARD_LIVE_MODEL = "gemini-3.8-live";
export const LIVE_MODELS = [GEMINI_4_LIVE, EXTENDED_LIVE_MODEL, STANDARD_LIVE_MODEL] as const;

export type LiveModel = typeof LIVE_MODELS[number];

/**
 * `async`: thinking mode, NON_BLOCKING tools and `interactionStatus` (Gemini 4 Live with a
 * thinking level, 3.8 Extended Thinking). `sync`: BLOCKING tools and `turnComplete` (3.8 Live).
 */
export type LiveLifecycle = "async" | "sync";

export function supportsThinking(model: LiveModel): boolean {
  return model !== STANDARD_LIVE_MODEL;
}

export function liveLifecycle(model: LiveModel, thinking = true): LiveLifecycle {
  return thinking && supportsThinking(model) ? "async" : "sync";
}

export function liveFallbacks(model: LiveModel): LiveModel[] {
  return LIVE_MODELS.slice(LIVE_MODELS.indexOf(model) + 1);
}

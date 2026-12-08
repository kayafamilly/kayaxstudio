export const EXTENDED_LIVE_MODEL = "gemini-3.8-live-extended-thinking";
export const STANDARD_LIVE_MODEL = "gemini-3.8-live";
export const FLASH_LIVE_MODEL = "gemini-3.1-flash-live-preview";
export const LIVE_MODELS = [EXTENDED_LIVE_MODEL, STANDARD_LIVE_MODEL, FLASH_LIVE_MODEL] as const;

export type LiveModel = typeof LIVE_MODELS[number];

export function liveFallbacks(model: LiveModel): LiveModel[] {
  return LIVE_MODELS.slice(LIVE_MODELS.indexOf(model) + 1);
}

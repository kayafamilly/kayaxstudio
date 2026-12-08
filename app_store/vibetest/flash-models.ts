export const FLASH_LITE_MODEL = "gemini-3.5-flash-lite";

export const FLASH_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  FLASH_LITE_MODEL,
] as const;

export function isRedirectedFlashModel(model: string) {
  return model === "gemini-3.7-flash" || model === "gemini-3.5-flash";
}

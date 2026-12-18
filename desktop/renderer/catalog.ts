export type Locale = "fr" | "en";
export type View = "store" | "library" | "settings" | "help";
export type Kind = "agent" | "app";
export type Filter = "all" | Kind;
export type Command = "install" | "open" | "remove";
export type ListingCopy = {
  id: string;
  kind: Kind;
  name: Record<Locale, string>;
  description: Record<Locale, string>;
  category: Record<Locale, string>;
};
export type CatalogItem = ListingCopy & {
  version: string; bytes: number; downloadBytes?: Record<Locale, number>; ai?: AiKind;
  minVersion?: string; releaseNotes?: Record<Locale, string>;
};
/** An installed app that the signed catalog asks to update (Desktop 1.10.0). */
export type AppUpdate = {
  id: string; name?: Record<Locale, string>; installed: string; version: string;
  minVersion: string | null; required: boolean; releaseNotes: Record<Locale, string> | null;
};
export type ProjectPreview = ListingCopy & { status: "development" };
export type StoreListing = CatalogItem | ProjectPreview;
export type StoreAccess =
  | { status: "subscribed"; plan: "monthly" | "yearly"; endsAt: number }
  | { status: "trial"; endsAt: number; daysLeft: number }
  | { status: "expired"; endsAt: number | null };
export type RatingSummary = { count: number; average: number | null; distribution: number[] };
export type Review = { id: string; stars: number; text: string | null; author: string; reply: string | null; updatedAt: number };
export type AppRatings = { summary: RatingSummary; reviews: Review[]; mine: { stars: number; text: string | null } | null };
export type OwnRating = { appId: string; stars: number; text: string | null; reply: string | null; updatedAt: number; status: string };
export type GoogleUsage = { signedIn: false } | {
  signedIn: true; google: { keyHint: string | null; today: number; month: number; byApp: Record<string, number> };
};
export type PaidProvider = {
  connected: boolean; monthlyBudget: number | null; hint?: string; error?: string;
  usageDaily?: number | null; usageMonthly?: number | null; usageTotal?: number | null; limit?: number | null; limitRemaining?: number | null;
};
export type AiKind = "free" | "usage" | "local" | "own";
/** How each app gets its AI: free Google key, a pay-as-you-go provider, or fully on this computer. */
export function aiKind(item: { id: string; ai?: AiKind }): AiKind | null {
  if (item.ai === "free" || item.ai === "usage" || item.ai === "local" || item.ai === "own") return item.ai;
  if (item.id === "voiceme") return "local";
  // VibeCodingStudio uses the AI the user already has on this PC: Antigravity or their own OpenRouter key.
  if (item.id === "vibecodingstudio") return "own";
  if (item.id === "vibetest" || item.id === "vibepdf" || item.id === "oneforallvideo") return "free";
  return null;
}
export type DesktopUpdate = { status: "idle" } | { status: "downloading" | "ready" | "installing"; version: string };

/** True when version `a` is strictly newer than `b` (both x.y.z). */
export function isNewer(a: string, b: string) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index++) if (left[index] !== right[index]) return left[index] > right[index];
  return false;
}

export function isDevelopment(item: StoreListing): item is ProjectPreview {
  return "status" in item && item.status === "development";
}

export function storeBranding(item: CatalogItem): CatalogItem {
  // Older signed catalogs and installed packages still use the original name and ID.
  if (item.id === "vibepdf") return { ...item, name: { fr: "AnythingFile", en: "AnythingFile" } };
  return item;
}

interface DesktopBridge {
  platform: string;
  action(action: "catalog"): Promise<{ apps: CatalogItem[]; offline: boolean }>;
  action(action: "cached-catalog"): Promise<CatalogItem[]>;
  action(action: "installed"): Promise<CatalogItem[]>;
  action(action: "install", id: string, locale: Locale): Promise<CatalogItem>;
  action(action: "open", id: string, locale: Locale, skipOptionalUpdate?: boolean): Promise<void>;
  action(action: "account" | "site" | "project" | "legal" | "key" | "provider-site", id: string, locale: Locale): Promise<void>;
  action(action: "app-updates"): Promise<AppUpdate[]>;
  action(action: "app-update", id: string): Promise<AppUpdate | null>;
  action(action: "app-update-seen", id: string, locale: Locale, version: string): Promise<void>;
  action(action: "access"): Promise<StoreAccess | null>;
  action(action: "usage"): Promise<GoogleUsage | null>;
  action(action: "ratings", kind: "summaries"): Promise<{ summaries: Record<string, RatingSummary> }>;
  action(action: "ratings", kind: "mine"): Promise<{ ratings: OwnRating[] }>;
  action(action: "ratings", kind: "app" | "delete", locale: Locale, value: { appId: string }): Promise<AppRatings>;
  action(action: "ratings", kind: "save", locale: Locale, value: { appId: string; stars: number; text: string }): Promise<AppRatings>;
  action(action: "ratings", kind: "report", locale: Locale, value: { id: string }): Promise<void>;
  action(action: "openrouter", id: "status" | "remove"): Promise<PaidProvider>;
  action(action: "openrouter", id: "save", locale: Locale, key: string): Promise<PaidProvider>;
  action(action: "openrouter", id: "budget", locale: Locale, monthly: number | null): Promise<PaidProvider>;
  action(action: "remove", id: string, locale: Locale, deleteVoice?: boolean): Promise<void>;
  action(action: "update-install"): Promise<"started" | "invalid" | "busy" | "unavailable">;
  updateStatus(listener: (status: DesktopUpdate) => void): () => void;
  videoLaunchError(listener: (code: "VIDEO_RUNTIME_INVALID" | "VIDEO_START_FAILED" | "VIBECODING_RUNTIME_INVALID" | "VIBECODING_START_FAILED") => void): () => void;
  progress(listener: (event: { id: string; value: number }) => void): () => void;
  appUpdate(listener: (event: { id: string; open: boolean; required: boolean }) => void): () => void;
  screen(listener: (screen: "subscription") => void): () => void;
}

declare global {
  interface Window { kaya: DesktopBridge }
}

export function catalogMatches(item: ListingCopy, locale: Locale, query: string, filter: Filter) {
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale);
  return (filter === "all" || item.kind === filter) && normalize(
    [item.name[locale], item.description[locale], item.category[locale], item.id].join(" "),
  ).includes(normalize(query.trim()));
}

export function downloadSize(item: CatalogItem, locale: Locale) {
  if (item.downloadBytes) return item.downloadBytes[locale];
  // The immutable public 1.0.0 packages predate download-size metadata.
  if (item.id === "voiceme" && item.version === "1.0.0") return 227_261_587;
  if (item.id === "oneforallvideo" && item.version === "1.0.0") return 1_787_303_687;
  return item.bytes;
}

export function artworkFor(id: string) {
  switch (id) {
    case "vibetest": return { color: "gold", file: "testme" };
    case "voiceme": return { color: "pink", file: "voiceme" };
    case "vibepdf": return { color: "mint", file: "vibepdf" };
    case "oneforallvideo": return { color: "blue", file: "oneforallvideo" };
    case "vibecodingstudio": return { color: "gold", file: "vibecodingstudio" };
    default: {
      const total = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
      return { color: ["blue", "gold", "pink", "mint"][total % 4] };
    }
  }
}

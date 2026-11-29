export type Locale = "fr" | "en";
export type View = "store" | "library";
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
export type CatalogItem = ListingCopy & { version: string; bytes: number };
export type ProjectPreview = ListingCopy & { status: "development" };
export type StoreListing = CatalogItem | ProjectPreview;

export function isDevelopment(item: StoreListing): item is ProjectPreview {
  return "status" in item && item.status === "development";
}

export function storeBranding(item: CatalogItem): CatalogItem {
  // Older signed catalogs and installed packages still use the original name and ID.
  if (item.id === "vibepdf") return { ...item, name: { fr: "AnythingPDF", en: "AnythingPDF" } };
  return item;
}

interface DesktopBridge {
  action(action: "catalog"): Promise<{ apps: CatalogItem[]; offline: boolean }>;
  action(action: "installed"): Promise<CatalogItem[]>;
  action(action: "install", id: string, locale: Locale): Promise<CatalogItem>;
  action(action: "open" | "remove" | "account" | "site", id: string, locale: Locale): Promise<void>;
  progress(listener: (event: { id: string; value: number }) => void): () => void;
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

export function artworkFor(id: string) {
  switch (id) {
    case "vibetest": return { color: "gold", file: "testme" };
    case "voiceme": return { color: "pink", file: "voiceme" };
    case "vibepdf": return { color: "mint", file: "vibepdf" };
    case "oneforallvideo": return { color: "blue", file: "oneforallvideo" };
    default: {
      const total = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
      return { color: ["blue", "gold", "pink", "mint"][total % 4] };
    }
  }
}

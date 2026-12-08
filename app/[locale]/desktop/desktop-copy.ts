import type { StaticImageData } from "next/image";
export type Scene = "vibetest" | "voiceme" | "vibepdf" | "oneforallvideo";
export type DemoApp = {
  id: string;
  name: string;
  kind: string;
  category: string;
  description: string;
  version: string;
  minDesktop: string;
  access?: string;
  scene?: Scene;
  steps?: readonly [string, string, string];
  cover?: StaticImageData;
  platforms: string[];
};

export const copy = {
  fr: {
    title: ["Vos agents IA.", "À portée de clic."],
    intro: "Choisissez vos outils dans le Store, installez-les et retrouvez-les dans Mes applications.",
    browse: "Explorer les applications",
    download: "Télécharger Desktop",
    windows: "Télécharger pour Windows",
    missing: "Le téléchargement est temporairement indisponible.",
    catalogMissing: "Le catalogue est momentanément indisponible.",
    empty: "Aucune application compatible n’est publiée pour cette version de Desktop.",
    catalogTitle: "Les applications du Store",
    catalogLabel: "Démonstrations des applications",
    previousApp: "Application précédente",
    nextApp: "Application suivante",
    publishedVersion: "Version publiée",
    minDesktop: "Desktop minimum",
    compatibility: "Compatibilité",
    examples: "Toutes les applications",
    tour: "Du Store à Mes applications en passant par la fiche et l’installation d’AnythingFile.",
    downloadTitle: "Installez kayaXstudio Desktop.",
    downloadSubtitle: "Choisissez votre système pour retrouver les applications compatibles.",
    mac: "macOS 13 ou ultérieur. Ouvrez le DMG et glissez Desktop dans Applications.",
    linux: "Ouvrez le paquet avec le gestionnaire de paquets de votre distribution.",
    native: "Cette édition inclut le Store et TestMe.",
  },
  en: {
    title: ["Your AI agents.", "A click away."],
    intro: "Find your tools in the Store, install them and open them from My apps.",
    browse: "Explore the apps",
    download: "Download Desktop",
    windows: "Download for Windows",
    missing: "The download is temporarily unavailable.",
    catalogMissing: "The catalog is temporarily unavailable.",
    empty: "No compatible apps have been published for this version of Desktop.",
    catalogTitle: "Apps in the Store",
    catalogLabel: "App demonstrations",
    previousApp: "Previous app",
    nextApp: "Next app",
    publishedVersion: "Published version",
    minDesktop: "Minimum Desktop version",
    compatibility: "Compatibility",
    examples: "All apps",
    tour: "From the Store to My apps, including the AnythingFile listing and installation.",
    downloadTitle: "Get kayaXstudio Desktop.",
    downloadSubtitle: "Choose your operating system to find compatible apps.",
    mac: "macOS 13 or later. Open the DMG and drag Desktop into Applications.",
    linux: "Open the package with your distribution’s package manager.",
    native: "This edition includes the Store and TestMe.",
  },
};

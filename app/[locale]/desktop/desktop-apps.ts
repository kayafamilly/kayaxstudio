import { compareVersion, supportsDesktopApp, type SignedDesktopApp } from "@/desktop/engine/catalog.mjs";
import type { Locale } from "@/lib/site";
import type { DemoApp, Scene } from "./desktop-copy";
import testme from "@/desktop/ui/assets/cover-testme.webp";
import voiceme from "@/desktop/ui/assets/cover-voiceme.webp";
import anythingfile from "@/desktop/ui/assets/cover-vibepdf.webp";
import video from "@/desktop/ui/assets/cover-oneforallvideo.webp";

type Bilingual = Record<Locale, string>;
type Editorial = { cover: typeof testme; summary: Bilingual; access: Bilingual; steps: Record<Locale, NonNullable<DemoApp["steps"]>> };

const editorial: Record<Scene, Editorial> = {
  vibetest: {
    cover: testme,
    summary: { fr: "Répétez un entretien, un pitch ou une conversation à voix haute. L’agent vous répond, puis vous aide à améliorer vos réponses.", en: "Rehearse an interview, a pitch or a conversation out loud. The agent responds, then helps you improve your answers." },
    access: { fr: "Essai invité partagé. Ensuite, compte vérifié et clé Google AI Studio.", en: "Shared guest trial. A verified account and Google AI Studio key are required afterwards." },
    steps: { fr: ["Choisir un entretien", "Échanger à voix haute", "Consulter le bilan"], en: ["Choose an interview", "Practise out loud", "Review the feedback"] },
  },
  voiceme: {
    cover: voiceme,
    summary: { fr: "Créez un profil de votre voix sur votre PC, faites-lui lire un script et exportez votre narration en WAV.", en: "Create a profile of your voice on your PC, have it read a script and export your narration as WAV." },
    access: { fr: "Essai invité partagé. Un compte vérifié est requis pour continuer.", en: "Shared guest trial. A verified account is required to continue." },
    steps: { fr: ["Rédiger un script avec un profil vocal prêt", "Générer la narration", "Exporter en WAV"], en: ["Write a script with a voice profile ready", "Generate narration", "Export as WAV"] },
  },
  vibepdf: {
    cover: anythingfile,
    summary: { fr: "Demandez une retouche sur un PDF, comparez l’aperçu et exportez le résultat. Traitez aussi vos images, documents Office et vidéos depuis le chat.", en: "Ask for a PDF edit, compare the preview and export the result. Process images, Office documents and video from the chat, too." },
    access: { fr: "Essai invité partagé. Ensuite, compte vérifié et clé Google AI Studio pour le chat.", en: "Shared guest trial. Afterwards, chat requires a verified account and Google AI Studio key." },
    steps: { fr: ["Ajouter un PDF", "Tourner une page dans les actions manuelles", "Exporter le PDF modifié"], en: ["Open a PDF", "Rotate a page using manual actions", "Export the edited PDF"] },
  },
  oneforallvideo: {
    cover: video,
    summary: { fr: "Transformez vos rushs en Reel, remplacez un plan sur la timeline et exportez votre montage en MP4 sur votre PC.", en: "Turn footage into a Reel, replace a shot on the timeline and export your edit as an MP4 on your PC." },
    access: { fr: "Compte vérifié dès l’ouverture. Clé Google AI Studio pour les fonctions Gemini.", en: "Verified account required to open. Google AI Studio key required for Gemini features." },
    steps: { fr: ["Ouvrir un projet de montage", "Remplacer un plan sur la timeline", "Choisir l’export MP4"], en: ["Open an editing project", "Replace a shot on the timeline", "Choose MP4 export"] },
  },
};

export type Edition = { platform: "Windows" | "macOS" | "Linux"; version: string };
const enginePlatforms = { Windows: "win32", macOS: "darwin", Linux: "linux" } as const;

export function presentApp(app: SignedDesktopApp, locale: Locale, editions: Edition[]): DemoApp {
  const scene = Object.hasOwn(editorial, app.id) ? app.id as Scene : undefined;
  const copy = scene ? editorial[scene] : undefined;
  const oldPdf = scene === "vibepdf" && compareVersion(app.version, "1.1.0") < 0;
  return {
    id: app.id,
    version: app.version,
    minDesktop: app.minEngineVersion,
    name: app.name[locale],
    description: (oldPdf ? undefined : copy?.summary[locale]) ?? app.description[locale],
    kind: app.kind === "agent" ? (locale === "fr" ? "Agent IA" : "AI agent") : "Application",
    category: app.category[locale],
    access: copy?.access[locale],
    steps: copy?.steps[locale],
    cover: copy?.cover,
    scene,
    platforms: editions.length ? [...new Set(editions.filter(edition =>
      supportsDesktopApp(enginePlatforms[edition.platform], app.id) && compareVersion(edition.version, app.minEngineVersion) >= 0,
    ).map(edition => edition.platform))] : ["Windows"],
  };
}


import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";

/**
 * Day-one content: the studio's real portfolio as read from its folders and
 * repositories on 14 December 2026. Nothing here is invented beyond the
 * starter tasks, which are the open steps named in the KayaFamily plan.
 */
export const SEED_PROJECTS = [
  {
    slug: "kayafamily",
    name: "KayaFamily",
    kind: "internal",
    gradient: "aurora",
    summary: "La plateforme centrale de kayaXstudio, pilotée par Shadow, l'agent IA cerveau du studio.",
    objective: "Gérer tout le studio depuis un seul cockpit, avec Shadow comme deuxième cerveau.",
    next_milestone: "Phase 1 : cœur de travail utilisé chaque jour",
    stack: "Next.js 16, SQLite, Claude et OpenAI, MCP",
    repo: "kayafamilly/kayaxstudio",
    folder: "kayafamily/",
    url: "https://kayafamily.kayaxstudio.com",
  },
  {
    slug: "kayaxstudio-site",
    name: "kayaXstudio.com",
    kind: "saas",
    gradient: "cobalt",
    summary: "Site du studio, Labs (GmailVibe, VibePDF, VibeDetector, VibeTest) et Store.",
    objective: "Présenter le studio et convertir les visiteurs en utilisateurs des Labs et en clients.",
    next_milestone: "",
    stack: "Next.js 16, VPS Hostinger, Better Auth, SQLite",
    repo: "kayafamilly/kayaxstudio",
    folder: "C:\\Users\\chris\\Projets\\Production\\Kick_off\\kayaXstudio\\kayaxstudio",
    url: "https://kayaxstudio.com",
  },
  {
    slug: "reseaux",
    name: "Réseaux sociaux",
    kind: "content",
    gradient: "coral",
    summary: "La marque kayaXstudio sur YouTube, Instagram, Reddit et X.",
    objective: "Construire l'audience de la marque.",
    next_milestone: "Lancer le compte X",
    stack: "YouTube @kayaxstudio, Instagram kayaxstudio, Reddit u/kayaxstudio, X",
    repo: null,
    folder: null,
    url: "https://www.youtube.com/@kayaxstudio",
  },
  {
    slug: "desktop",
    name: "kayaXstudio Desktop",
    kind: "app",
    gradient: "indigo",
    summary: "Store Windows, macOS et Linux et ses agents IA : TestMe, AnythingFile, VoiceMe, OneForAllVideo.",
    objective: "Distribuer les agents IA du studio sur ordinateur.",
    next_milestone: "TestMe 1.7.0 avec Gemini 4 Live",
    stack: "Electron, Node 24, catalogue signé Ed25519, Gemini Live",
    repo: "kayafamilly/kayaxstudio",
    folder: "desktop/",
    url: "https://kayaxstudio.com",
  },
  {
    slug: "vibemobilestudio",
    name: "VibeMobileStudio",
    kind: "saas",
    gradient: "lime",
    summary: "Transforme un brief produit en prototype mobile pour tester une idée plus tôt.",
    objective: "",
    next_milestone: "",
    stack: "Flutter",
    repo: null,
    folder: "D:\\VibeMobile-N3",
    url: null,
  },
  {
    slug: "vocalia",
    name: "Vocalia",
    kind: "app",
    gradient: "amber",
    summary: "Traduction vocale en temps réel sur Android, basée sur Gemini Live Translate.",
    objective: "",
    next_milestone: "",
    stack: "Flutter, Kotlin, backend Node, Gemini Live Translate, protocole V3",
    repo: null,
    folder: "D:\\Projets\\vocalia",
    url: null,
  },
  {
    slug: "aurafarmmypix",
    name: "AuraFarmMyPix",
    kind: "app",
    gradient: "rose",
    summary: "Caméra IA embarquée qui améliore les photos sans cloud, Android d'abord.",
    objective: "Une caméra de remplacement utilisable au quotidien sur les téléphones modestes.",
    next_milestone: "MVP P0 selon le cahier d'implémentation v1.0",
    stack: "Flutter, Kotlin, C++, modèles Edge",
    repo: null,
    folder: "D:\\Projets\\AuraFarmMyPix",
    url: null,
  },
  {
    slug: "shadowos",
    name: "ShadowOS",
    kind: "app",
    gradient: "graphite",
    summary: "Agent local Windows : commande vocale en français, pilotage des fenêtres, recherche de fichiers.",
    objective: "Devenir les mains de Shadow sur le PC.",
    next_milestone: "",
    stack: ".NET 8 WPF, Qwen3.5-2B, llama.cpp Vulkan",
    repo: null,
    folder: "D:\\Projets\\ShadowOS",
    url: null,
  },
  {
    slug: "nomadrent",
    name: "NomadRent",
    kind: "saas",
    gradient: "turquoise",
    summary: "Agent de recherche de logement en Asie sur Facebook Marketplace, 10 € par semaine.",
    objective: "Passer du pilote à des abonnés payants.",
    next_milestone: "",
    stack: "Next.js 16, Cloudflare, Browserbase, Playwright",
    repo: null,
    folder: "D:\\Projets\\nomad_rent_agent",
    url: "https://nomadrent.kayaxstudio.com",
  },
  {
    slug: "prestations",
    name: "Prestations client",
    kind: "client",
    gradient: "sand",
    summary: "Missions de développement pour des clients.",
    objective: "",
    next_milestone: "",
    stack: "",
    repo: null,
    folder: null,
    url: null,
  },
] as const;

export const DEFAULT_PROFILE = `# Qui est kayaXstudio

kayaXstudio est l'auto-entreprise et la marque de Chris-Loïc : un studio indépendant de conception et de développement logiciel.

- **Offre** : des SaaS, applications web, mobiles et desktop, et des agents IA, livrés en SaaS ; des prestations de développement pour des clients.
- **Site** : kayaxstudio.com (FR / EN), avec les Labs et le Store.
- **Stack habituelle** : Next.js, Flutter, Electron, SQLite, Gemini, Claude, OpenAI.
- **Infra** : un VPS Hostinger, nginx, releases atomiques, dépôt GitHub kayafamilly.
- **Plateforme interne** : KayaFamily, où Shadow (l'agent IA) pilote projets, tâches, notes, agenda, contenus et stratégie.

## Façon de travailler
- Français par défaut, réponses courtes et concrètes.
- Shadow agit seul dans la plateforme et demande un accord pour tout ce qui sort (email, publication, déploiement).

_Complète ce profil : cibles, prix, objectifs de l'année, ton de la marque._`;

export function seed(db: Database.Database) {
  const now = Date.now();
  const insertProject = db.prepare(`INSERT INTO projects
    (id, slug, name, kind, status, health, summary, objective, next_milestone, gradient, repo, folder, url, stack, position, created_at, updated_at)
    VALUES (@id, @slug, @name, @kind, 'active', 'good', @summary, @objective, @next_milestone, @gradient, @repo, @folder, @url, @stack, @position, @now, @now)`);
  const ids = new Map<string, string>();
  SEED_PROJECTS.forEach((project, position) => {
    const id = randomUUID();
    ids.set(project.slug, id);
    insertProject.run({ ...project, id, position, now });
  });

  const task = db.prepare(`INSERT INTO tasks (id, title, notes, status, priority, due, project_id, created_by, created_at, updated_at)
    VALUES (?, ?, ?, 'todo', ?, ?, ?, 'owner', ?, ?)`);
  const today = new Date().toISOString().slice(0, 10);
  const starters: Array<[string, string, number, string | null, string]> = [
    ["Répondre aux questions restantes du plan KayaFamily", "Clés API, cerveau par défaut, compte Google, données à importer, objectifs réseaux, clients, couleurs.", 1, today, "kayafamily"],
    ["Compléter le profil « Qui est kayaXstudio »", "Cibles, prix, objectifs de l'année, ton de la marque. Shadow lit ce profil à chaque conversation.", 1, today, "kayafamily"],
    ["Finaliser TestMe 1.7.0 (Gemini 4 Live)", "Branche feature/testme-gemini4.", 1, null, "desktop"],
    ["Créer le compte X de kayaXstudio", "", 2, null, "reseaux"],
    ["Définir le rythme de publication par réseau", "YouTube, Instagram, Reddit, X.", 2, null, "reseaux"],
  ];
  for (const [title, notes, priority, due, slug] of starters) {
    task.run(randomUUID(), title, notes, priority, due, ids.get(slug) ?? null, now, now);
  }

  const decision = db.prepare(`INSERT INTO decisions (id, decided_on, decision, reason, project_id, created_by, created_at, updated_at)
    VALUES (?, '2026-12-14', ?, ?, ?, 'owner', ?, ?)`);
  for (const [text, reason] of [
    ["La plateforme s'appelle KayaFamily, l'agent IA s'appelle Shadow.", ""],
    ["KayaFamily vit sur kayafamily.kayaxstudio.com, pour un seul utilisateur.", "Même VPS que le site, service et base séparés."],
    ["Le cerveau de Shadow est Claude ou Codex, basculable, avec une mémoire commune.", "La mémoire appartient à Shadow Core, pas au fournisseur."],
    ["Shadow est autonome dans la plateforme et demande un accord pour ce qui sort.", ""],
    ["Design inspiré d'Arc, thèmes sombre et clair, couleurs par espace, animations fluides.", ""],
  ]) {
    decision.run(randomUUID(), text, reason, ids.get("kayafamily"), now, now);
  }

  db.prepare("INSERT INTO meta VALUES ('profile', ?)").run(DEFAULT_PROFILE);
}

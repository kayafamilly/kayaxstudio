import type { ListingCopy, ProjectPreview } from "./catalog";

// Des fiches éditoriales locales. Seul le catalogue signé rend un produit installable.
const projects: ListingCopy[] = [
  {
    id: "nomadrent", kind: "agent",
    name: { fr: "NomadRent", en: "NomadRent" },
    category: { fr: "Recherche de logement", en: "Rental search" },
    description: {
      fr: "Décrivez le logement recherché, la destination et le budget. NomadRent vise à repérer et présélectionner des annonces de location adaptées à votre séjour.",
      en: "Describe your ideal rental, destination and budget. NomadRent aims to find and shortlist listings for your stay.",
    },
  },
  {
    id: "shadow", kind: "agent",
    name: { fr: "Shadow", en: "Shadow" },
    category: { fr: "Assistant Android", en: "Android assistant" },
    description: {
      fr: "Un assistant vocal mains libres pour Android. Demandez une information, préparez un message ou lancez une tâche dans une application. Les actions sensibles demandent votre confirmation.",
      en: "A hands-free voice assistant for Android. Ask for information, draft a message or start a task in an app. Sensitive actions require your confirmation.",
    },
  },
  {
    id: "potentialai", kind: "agent",
    name: { fr: "PotentialAI", en: "PotentialAI" },
    category: { fr: "Recrutement", en: "Recruiting" },
    description: {
      fr: "PotentialAI aide les équipes à transformer un besoin de recrutement en évaluation sur mesure, avec des études de cas et des simulations adaptées au poste.",
      en: "PotentialAI helps teams turn a hiring brief into a tailored assessment with role-specific case studies and simulations.",
    },
  },
  {
    id: "vocalia", kind: "app",
    name: { fr: "Vocalia", en: "Vocalia" },
    category: { fr: "Traduction vocale", en: "Voice translation" },
    description: {
      fr: "Une application Android conçue pour traduire à voix haute pendant une conversation, afin que deux personnes puissent échanger dans leurs propres langues.",
      en: "An Android app designed to translate speech aloud during a conversation so both people can speak their own language.",
    },
  },
  {
    id: "vibemobilestudio", kind: "app",
    name: { fr: "VibeMobileStudio", en: "VibeMobileStudio" },
    category: { fr: "Création mobile", en: "Mobile development" },
    description: {
      fr: "Décrivez une idée d’application mobile. Le studio vise à transformer votre brief en prototype testable, depuis les premiers écrans jusqu’à une base Flutter.",
      en: "Describe a mobile app idea. The studio aims to turn your brief into a testable prototype, from the first screens to a Flutter foundation.",
    },
  },
  {
    id: "oneforallvideo", kind: "agent",
    name: { fr: "OneForAllVideo", en: "OneForAllVideo" },
    category: { fr: "Montage vidéo", en: "Video editing" },
    description: {
      fr: "Un studio de montage avec un agent IA. Demandez un remplacement de plan, examinez la proposition sur la timeline et gardez la main avant de valider et d’exporter.",
      en: "A video editor with an AI agent. Request a shot replacement, review the proposal on the timeline and stay in control before approving and exporting.",
    },
  },
  {
    id: "gmailvibe", kind: "agent",
    name: { fr: "GmailVibe", en: "GmailVibe" },
    category: { fr: "Messagerie vocale", en: "Voice email assistant" },
    description: {
      fr: "Retrouvez vos e-mails, résumez une conversation ou préparez une réponse à la voix. Vous confirmez avant tout envoi.",
      en: "Find emails, summarize conversations or draft a reply by voice. You confirm before any message is sent.",
    },
  },
  {
    id: "vibear", kind: "app",
    name: { fr: "VibeAR", en: "VibeAR" },
    category: { fr: "Réalité augmentée", en: "Augmented reality" },
    description: {
      fr: "Scannez un objet avec la caméra d’un téléphone. VibeAR vise à reconstruire sa copie en 3D et à la placer à taille réelle dans une autre pièce.",
      en: "Scan an object with a phone camera. VibeAR aims to reconstruct a 3D copy and place it at life size in another room.",
    },
  },
  {
    id: "vibedetector", kind: "app",
    name: { fr: "VibeDetector", en: "VibeDetector" },
    category: { fr: "Analyse d’images", en: "Image analysis" },
    description: {
      fr: "Un prototype privé qui explore les indices de génération ou de retouche par IA dans les images, avec des résultats qui peuvent rester indéterminés.",
      en: "A private prototype exploring signs of AI generation or editing in images. Results can remain inconclusive.",
    },
  },
  {
    id: "skydrop", kind: "app",
    name: { fr: "SkyDrop", en: "SkyDrop" },
    category: { fr: "Transfert de fichiers", en: "File transfer" },
    description: {
      fr: "Une alternative à AirDrop conçue pour transférer des fichiers entre téléphones et tablettes Android, iPhone, iPad et PC.",
      en: "An AirDrop alternative designed to transfer files between Android phones and tablets, iPhones, iPads and PCs.",
    },
  },
  {
    id: "domyfinance", kind: "agent",
    name: { fr: "DoMyFinance", en: "DoMyFinance" },
    category: { fr: "Gestion d’entreprise", en: "Business administration" },
    description: {
      fr: "Un assistant de direction IA conçu pour gérer la comptabilité et la fiscalité de votre entreprise, et pour suivre ses obligations légales et administratives.",
      en: "An AI executive assistant designed to manage your business accounting and taxes and track legal and administrative obligations.",
    },
  },
];

export const developmentProjects: ProjectPreview[] = projects.map((item) => ({ ...item, status: "development" }));

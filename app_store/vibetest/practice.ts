export const categories = {
  "job-interview": {
    name: "Job Interview",
    fr: "Préparez un entretien d’embauche",
    en: "Rehearse a job interview",
  },
  "business-pitch": {
    name: "Business Pitch",
    fr: "Convainquez un jury d’investisseurs de vous revoir",
    en: "Convince an investor panel your project merits a follow-up meeting",
  },
  "social-me": {
    name: "SocialMe",
    fr: "Créez votre propre simulation de conversation",
    en: "Create your own conversation to practise",
  },
} as const;

export const pitchStages = {
  idea: { fr: "Idée", en: "Idea" },
  prototype: { fr: "Prototype", en: "Prototype" },
  launched: { fr: "Lancé", en: "Launched" },
} as const;

export const socialScenarios = {
  introduction: {
    fr: "Parler à quelqu’un de nouveau", en: "Talk to someone new",
    role: "A person the participant has just met at a small gathering. Give them opportunities to start and sustain a conversation.",
  },
  refusal: {
    fr: "Refuser une demande insistante", en: "Decline an insistent request",
    role: "An acquaintance asking for a favour. Respond to the participant's boundaries naturally.",
  },
  disagreement: {
    fr: "Exprimer un désaccord à un proche", en: "Disagree with someone close",
    role: "A friend with a different preference about a shared plan. Listen and look for a workable agreement.",
  },
  neighbour: {
    fr: "Parler du bruit avec un voisin", en: "Speak to a neighbour about noise",
    role: "A neighbour asked to make less noise. Respond with realistic constraints and consider practical compromises.",
  },
} as const;

export const socialLevels = {
  calm: { fr: "Calme", en: "Calm", instruction: "Be receptive and cooperative. Ask one gentle clarifying question if useful." },
  realistic: { fr: "Réaliste", en: "Realistic", instruction: "Bring up one plausible objection and listen to the response." },
  demanding: { fr: "Exigeant", en: "Challenging", instruction: "Raise two distinct plausible objections over several turns. Stay civil and accept a clearly repeated boundary." },
} as const;

export type Practice =
  | { category: "business-pitch"; projectName: string; projectStage: keyof typeof pitchStages; projectSummary: string }
  | { category: "social-me"; situation: string; difficulty: keyof typeof socialLevels; goal: string }
  | { category: "social-me"; scenario: keyof typeof socialScenarios; difficulty: keyof typeof socialLevels; context: string };

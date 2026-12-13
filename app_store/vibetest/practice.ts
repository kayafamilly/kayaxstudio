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
} as const;

export const pitchStages = {
  idea: { fr: "Idée", en: "Idea" },
  prototype: { fr: "Prototype", en: "Prototype" },
  launched: { fr: "Lancé", en: "Launched" },
} as const;

export type Practice =
  | { category: "business-pitch"; projectName: string; projectStage: keyof typeof pitchStages; projectSummary: string };

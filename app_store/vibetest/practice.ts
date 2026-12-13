import type { LanguageLevel, PracticeLanguage } from "./languages";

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
  "test-my-language": {
    name: "TestMyLanguage",
    fr: "Parlez une langue avec un professeur IA",
    en: "Speak a language with an AI teacher",
  },
  "test-on-my-subject": {
    name: "TestOnMySubject",
    fr: "Passez un oral sur vos documents",
    en: "Take an oral exam on your documents",
  },
} as const;

export type CategoryId = keyof typeof categories;

export const pitchStages = {
  idea: { fr: "Idée", en: "Idea" },
  prototype: { fr: "Prototype", en: "Prototype" },
  launched: { fr: "Lancé", en: "Launched" },
} as const;

export const examStyles = {
  kind: { fr: "Bienveillant", en: "Supportive" },
  standard: { fr: "Standard", en: "Standard" },
  demanding: { fr: "Jury exigeant", en: "Demanding panel" },
} as const;

export const examDurations = [5, 10, 15] as const;

/** What TestMyLanguage remembers between sessions for a signed-in learner (never a transcript). */
export type LanguageMemory = { sessions: number; observedLevel: string | null; focus: string[]; recurring: string[] };

export type SubjectBrief = {
  title: string;
  language: string;
  summary: string;
  sections: Array<{ title: string; points: string[] }>;
  concepts: Array<{ name: string; explanation: string; quote: string; importance: "central" | "secondary"; verified: boolean }>;
  questions: Array<{ concepts: string[]; level: "recall" | "understand" | "apply" | "analyse"; question: string; expected: string[]; followUp: string; hint: string }>;
  misconceptions: string[];
};

export type Practice =
  | { category: "business-pitch"; projectName: string; projectStage: keyof typeof pitchStages; projectSummary: string }
  | { category: "test-my-language"; targetLanguage: PracticeLanguage; level: LanguageLevel; supportLanguage: "fr" | "en"; topics: string[]; memory?: LanguageMemory }
  | { category: "test-on-my-subject"; title: string; style: keyof typeof examStyles; minutes: typeof examDurations[number]; brief?: SubjectBrief };

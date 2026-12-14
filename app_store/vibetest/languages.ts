/**
 * Languages offered by TestMyLanguage: the twenty tested with Gemini Live at launch.
 * Adding a language is one line here, after a real session has been checked.
 */
export const practiceLanguages = {
  en: { fr: "Anglais", en: "English", native: "English" },
  fr: { fr: "Français", en: "French", native: "Français" },
  es: { fr: "Espagnol", en: "Spanish", native: "Español" },
  de: { fr: "Allemand", en: "German", native: "Deutsch" },
  it: { fr: "Italien", en: "Italian", native: "Italiano" },
  "pt-BR": { fr: "Portugais (Brésil)", en: "Portuguese (Brazil)", native: "Português (Brasil)" },
  nl: { fr: "Néerlandais", en: "Dutch", native: "Nederlands" },
  pl: { fr: "Polonais", en: "Polish", native: "Polski" },
  sv: { fr: "Suédois", en: "Swedish", native: "Svenska" },
  ru: { fr: "Russe", en: "Russian", native: "Русский" },
  uk: { fr: "Ukrainien", en: "Ukrainian", native: "Українська" },
  tr: { fr: "Turc", en: "Turkish", native: "Türkçe" },
  ar: { fr: "Arabe", en: "Arabic", native: "العربية" },
  hi: { fr: "Hindi", en: "Hindi", native: "हिन्दी" },
  "zh-Hans": { fr: "Chinois (simplifié)", en: "Chinese (Simplified)", native: "简体中文" },
  ja: { fr: "Japonais", en: "Japanese", native: "日本語" },
  ko: { fr: "Coréen", en: "Korean", native: "한국어" },
  vi: { fr: "Vietnamien", en: "Vietnamese", native: "Tiếng Việt" },
  id: { fr: "Indonésien", en: "Indonesian", native: "Bahasa Indonesia" },
  sw: { fr: "Swahili", en: "Swahili", native: "Kiswahili" },
} as const;

export type PracticeLanguage = keyof typeof practiceLanguages;
export const practiceLanguageCodes = Object.keys(practiceLanguages) as PracticeLanguage[];

/** Common European Framework of Reference levels, plus « Je ne connais pas mon niveau ». */
export const cefrLevels = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = typeof cefrLevels[number];
export const languageLevels = [...cefrLevels, "unknown"] as const;
export type LanguageLevel = typeof languageLevels[number];

export const levelNames: Record<LanguageLevel, { fr: string; en: string }> = {
  A1: { fr: "A1 · Découverte", en: "A1 · Beginner" },
  A2: { fr: "A2 · Survie", en: "A2 · Elementary" },
  B1: { fr: "B1 · Seuil", en: "B1 · Intermediate" },
  B2: { fr: "B2 · Avancé", en: "B2 · Upper intermediate" },
  C1: { fr: "C1 · Autonome", en: "C1 · Advanced" },
  C2: { fr: "C2 · Maîtrise", en: "C2 · Proficient" },
  unknown: { fr: "Je ne connais pas mon niveau", en: "I don’t know my level" },
};

import rome from "./data/rome.json";
import type { RomeMatch } from "./types";

type RomeEntry = (typeof rome.entries)[number];

const normalize = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/\b(senior|junior|alternance|alternant|alternante|stage|stagiaire|h f|h f x)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

function score(query: string, name: string): number {
  const target = normalize(name);
  if (!target || !query) return 0;
  if (query === target) return 1;
  const queryWords = new Set(query.split(" ").filter((word) => word.length > 2));
  const targetWords = new Set(target.split(" ").filter((word) => word.length > 2));
  if (!queryWords.size || !targetWords.size) return 0;
  let overlap = 0;
  for (const word of queryWords) if (targetWords.has(word)) overlap += 1;
  return (2 * overlap) / (queryWords.size + targetWords.size);
}

export function matchRome(jobTitle: string): RomeMatch | null {
  const query = normalize(jobTitle);
  if (!query) return null;
  let best: RomeEntry | null = null;
  let bestScore = 0;

  for (const entry of rome.entries) {
    const names = [entry.title, ...entry.names];
    for (const name of names) {
      const current = score(query, name);
      if (current > bestScore) {
        best = entry;
        bestScore = current;
      }
      if (bestScore === 1) break;
    }
    if (bestScore === 1) break;
  }

  // A weak lexical overlap is more misleading than a model-only interview.
  if (!best || bestScore < 0.72) return null;
  return {
    code: best.code,
    title: best.title,
    definition: best.definition,
    skills: best.skills,
    source: rome.source,
    sourceUrl: rome.sourceUrl,
    updated: rome.updated,
  };
}

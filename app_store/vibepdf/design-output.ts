import type { DesignManifest } from "./design-contracts";
import type { PdfInfo } from "./engine";

const counts = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const frCounts = ["zero", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"];
const formats: Record<string, [number, number]> = {
  a3: [841.89, 1190.55], a4: [595.28, 841.89], a5: [419.53, 595.28],
  letter: [612, 792], legal: [612, 1008],
};

export function requestedOutput(prompt: string, page: PdfInfo["pages"][number]): DesignManifest["output"] {
  const text = prompt.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const explicit = /\b(?:(?:en|sur|into|to|across|exactement|exactly|a)\s+|d['’](?=une seule\s+page\b))(?:(?:exactement|exactly|a)\s+)?(?:(?:(?:un|une)\s+)?(?:brochure|livret|dossier|catalogue|rapport|affiche|document)\s+(?:de|of)\s+)?(\d+|[a-z]+)[ -]*(?:seules?\s+|single[ -]+)?(?:pages?|pagine)\b/g;
  const count = [...text.matchAll(explicit)].map(([, word]) => /^\d+$/.test(word) ? Number(word)
    : Math.max(counts.indexOf(word), frCounts.indexOf(word), word === "un" ? 1 : -1))
    .filter(value => value >= 0).at(-1) ?? -1;
  if (count === 0 || count > 12) throw new Error("DESIGN_CONTENT_LIMIT");
  const format = [...text.matchAll(/\b(a3|a4|a5)\b|\b(?:format|taille|paper size|page size|en|to|into|in)\s+(?:(?:format|papier|paper size)\s+)?(letter|legal)\b/g)]
    .map(match => match[1] || match[2]).at(-1);
  const orientation = [...text.matchAll(/\b(?:(?:format|orientation|papier|mode|en|in|to|a3|a4|a5|letter|legal)\s+(?:mode\s+)?(paysage|landscape|portrait)|(landscape|portrait)\s+(?:mode|orientation|a3|a4|a5|letter|legal))\b/g)]
    .map(match => match[1] || match[2]).at(-1);
  const landscape = orientation === "paysage" || orientation === "landscape";
  const portrait = orientation === "portrait";
  if (count < 0 && !format && !landscape && !portrait &&
      !/\b(?:repagin\w*|repaginat\w*|refonte multipage|reflow\s+across\s+pages)\b/.test(text)) return;
  let [width, height] = format ? formats[format] : [page.width, page.height];
  if (landscape && width < height || portrait && width > height) [width, height] = [height, width];
  return { width, height, ...(count > 0 ? { count } : {}) };
}

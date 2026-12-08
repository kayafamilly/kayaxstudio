import { designArea, type DesignDiagnostic, type DesignManifest, type DesignSpec } from "./design-contracts";
import { artworkDrawings } from "./design-artwork";
import type { PdfElement } from "./elements";

export function canReduceType(prompt: string) {
  const positive = /(?:rédui(?:s|re|sez)|diminu\w*|shrink|reduce|decrease).{0,38}(?:police|typo|caractères?|taille du texte|type size|font size|body text)|(?:texte courant|corps du texte|body text|body font|police du corps).{0,32}(?:plus petit\w*|smaller|\d+(?:[.,]\d+)?\s*(?:pt|points?)\b)/iu;
  const negative = /\b(?:ne\s+[^.!?;]{0,55}\s+(?:pas|jamais)|sans\s+(?:réduire|diminuer)|(?:do not|don't|never|without)\s+(?:shrink(?:ing)?|reduc(?:e|ing)|decreas(?:e|ing)))\b/iu;
  return prompt.split(/[!?;\r\n]|\.(?=\s)/u).some(clause=>positive.test(clause) && !negative.test(clause));
}

function median(samples: { size: number; weight: number }[]) {
  const half = samples.reduce((total, sample) => total + sample.weight, 0) / 2;
  let seen = 0;
  for (const sample of samples.sort((a, b) => a.size - b.size)) {
    seen += sample.weight;
    if (seen >= half) return sample.size;
  }
  return 0;
}

/** Returns evidence only for review findings that can be measured in the PDF. */
export function resolveMeasuredReviewFinding(
  finding: Pick<DesignDiagnostic, "area" | "note" | "reason">,
  manifest: DesignManifest,
  region: { x: number; y: number; width: number; height: number },
  elements: PdfElement[],
): boolean | undefined {
  if (!finding.area || !finding.note) return;
  const headings = new Map(manifest.blocks.filter(block => block.role === "title" || block.role === "heading")
    .map(block => [`vibepdf-design:${block.id}`, block]));
  const text = elements.filter(element => element.kind === "text" && !element.invisible &&
    element.text?.trim() && element.group?.startsWith("vibepdf-design:"));
  const headingsRendered = text.filter(element => headings.has(element.group!));
  const { x, y, width, height } = finding.area;
  const overlapsFinding = (element: PdfElement) => {
    const centerX = (element.x + element.width / 2 - region.x) / region.width;
    const centerY = (element.y + element.height / 2 - region.y) / region.height;
    return centerX >= x - .012 && centerX <= x + width + .012 && centerY >= y - .012 && centerY <= y + height + .012;
  };
  const requestedColor = [...new Set(finding.note.match(/#[0-9a-f]{6}\b/gi)?.map(color => color.toLowerCase()))];
  if (finding.reason === "MISSED_DIRECTION" && requestedColor.length === 1 && /titres?|headings?/iu.test(finding.note) &&
      !/fond|background|panneau|panel|taille|size|espac|spacing|position|placement|trop (?:petit|grand)|too (?:small|large)/iu.test(finding.note)) {
    const targeted = headingsRendered.filter(overlapsFinding);
    if (targeted.length && targeted.every(element => element.fill)) {
      return targeted.every(element => element.fill?.toLowerCase() === requestedColor[0]);
    }
  }
  if (!/(?:espace vide|grand espace|white\s*space|large gap).{0,35}(?:au[- ]dessus|above)|(?:au[- ]dessus|above).{0,35}(?:espace vide|grand espace|white\s*space|large gap)/iu
    .test(finding.note)) return;
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const note = normalize(finding.note);
  const keys = [...headings].filter(([, block]) => block.text.trim().length >= 5 &&
    note.includes(normalize(block.text.trim()))).map(([key]) => key);
  if (keys.length !== 1) return;
  const target = headingsRendered.filter(element => element.group === keys[0]).sort((a, b) => a.y - b.y)[0];
  if (!target) return;
  const previous = text.filter(element => element.group !== target.group &&
    Math.abs(element.x - target.x) <= Math.max(9, region.width * .027) &&
    element.y + element.height <= target.y + .5);
  if (!previous.length) return;
  const gap = target.y - Math.max(...previous.map(element => element.y + element.height));
  return gap <= Math.max(26, region.height * .05);
}

export function inspectDesignQuality(manifest: DesignManifest, spec: DesignSpec, page: DesignSpec["pages"][number], elements: PdfElement[], permitSmaller: boolean): DesignDiagnostic[] {
  const assigned = new Set(page.frames.flatMap(frame => frame.blockIds));
  const originals = manifest.blocks.filter(block => assigned.has(block.id));
  const area = designArea(manifest, page.number);
  const content = elements.filter(element => !element.invisible && element.kind !== "group"
    && element.group?.startsWith("vibepdf-design:") && element.group !== "vibepdf-design:decoration");
  const byBlock = new Map<string, PdfElement[]>();
  for (const element of content) {
    const id = element.group!.slice("vibepdf-design:".length);
    const existing = byBlock.get(id);
    if (existing) existing.push(element);
    else byBlock.set(id, [element]);
  }
  const findings: DesignDiagnostic[] = [];
  if (!permitSmaller) {
    const sizes = originals.filter(block => block.role === "body" && block.text.trim().length >= 24 && block.fontSize >= 9 && block.fontSize <= 16)
      .flatMap(block => {
        const lines = (byBlock.get(block.id) || []).filter(line => line.kind === "text" && line.fontSize && line.text?.trim());
        if (!lines.length) return [];
        const size = median(lines.map(line => ({ size: line.fontSize!, weight: line.text!.trim().length })));
        return [{ id: block.id, weight: block.text.trim().length, before: block.fontSize, after: size }];
      });
    const before = median(sizes.map(sample => ({ size: sample.before, weight: sample.weight })));
    const after = median(sizes.map(sample => ({ size: sample.after, weight: sample.weight })));
    if (before - after > .51) findings.push({
      code: "READABILITY", reason: "BODY_SIZE_REGRESSION", page: page.number,
      blockIds: sizes.filter(sample => sample.before - sample.after > .51).map(sample => sample.id),
      note: `Rendered median body type is ${after.toFixed(1)}pt, compared with ${before.toFixed(1)}pt in the source. Make room for body text before reducing type.`,
    });
  }

  const illustrations = [...page.drawings.filter(drawing=>drawing.layer !== "background"),...artworkDrawings(page,spec)];
  for (const drawing of page.drawings) {
    const { x = 0, y = 0, width = 1, height = 1 } = drawing;
    if (drawing.layer !== "background" || width * height < .09 || width * height > .89) continue;
    const inside = elements.some(element => !element.invisible && element.kind !== "group"
      && (element.kind === "text" ? element.text?.trim() : element.group !== "vibepdf-design:decoration")
      && (element.x + element.width / 2 - area.x) / area.width > x
      && (element.x + element.width / 2 - area.x) / area.width < x + width
      && (element.y + element.height / 2 - area.y) / area.height > y
      && (element.y + element.height / 2 - area.y) / area.height < y + height);
    const illustration = illustrations.some(other => (other.x ?? 0) >= x && (other.y ?? 0) >= y
      && (other.x ?? 0) + (other.width ?? 1) <= x + width
      && (other.y ?? 0) + (other.height ?? 1) <= y + height);
    if (!inside && !illustration) findings.push({
      code: "VISUAL_REVIEW", reason: "EMPTY_PANEL", page: page.number,
      area: { x, y, width, height },
      note: `The colored panel at x=${x.toFixed(2)}, y=${y.toFixed(2)} is empty. Remove it or integrate related content.`,
    });
  }
  for (const heading of originals.filter(block => block.role === "heading")) {
    const body = originals.filter(block => block.page === heading.page && block.role === "body" && block.text.trim().length >= 30
      && block.y >= heading.y + heading.height - 2 && block.y - heading.y - heading.height <= 17
      && Math.abs(block.x - heading.x) <= 7).sort((a,b) => a.y - b.y)[0];
    const headingLines = byBlock.get(heading.id), bodyLines = body && byBlock.get(body.id);
    if (!body || !headingLines?.length || !bodyLines?.length) continue;
    const last = headingLines.reduce((a,b) => a.y + a.height >= b.y + b.height ? a : b);
    const first = bodyLines.reduce((a,b) => a.y <= b.y ? a : b);
    const gap = first.y - last.y - last.height;
    if (Math.abs(last.x - first.x) <= 12 && gap > Math.max(42, area.height * .09)) findings.push({
      code: "VISUAL_REVIEW", reason: "DISCONNECTED_SECTION", page: page.number, blockIds: [heading.id, body.id],
      note: `The heading is ${Math.round(gap)}pt above the paragraph it introduces. Group the related blocks.`,
    });
  }
  return findings;
}

/** Preserve the layout while repairing measured type and removing empty panels. */
export function repairDesignQuality(manifest: DesignManifest, draft: DesignSpec, rendered: DesignSpec, diagnostics: DesignDiagnostic[]): DesignSpec | undefined {
  const ids = new Set(diagnostics.filter(issue => issue.reason === "BODY_SIZE_REGRESSION").flatMap(issue => issue.blockIds || []));
  const panels = diagnostics.filter(issue => issue.reason === "EMPTY_PANEL" && issue.area);
  if (!ids.size && !panels.length) return;
  const spec = structuredClone(panels.length && !ids.size ? rendered : draft);
  const styles: NonNullable<DesignSpec["styles"]> = spec.styles?.length ? spec.styles : manifest.blocks.filter(block => block.kind === "text").map(block => ({
    blockId: block.id, role: block.role === "graphic" ? "body" as const : block.role,
  }));
  const byId = new Map(styles.map(style => [style.blockId, style]));
  let changed = false;
  for (const page of spec.pages) {
    page.drawings = page.drawings.filter(drawing => {
      const remove = drawing.layer === "background" && panels.some(issue => issue.page === page.number
        && issue.area?.x === drawing.x && issue.area.y === drawing.y && issue.area.width === drawing.width && issue.area.height === drawing.height);
      changed ||= remove;
      return !remove;
    });
  }
  for (const block of manifest.blocks) {
    if (!ids.has(block.id)) continue;
    const fontSize = Math.min(16, Math.max(9, block.fontSize));
    const previous = byId.get(block.id);
    const current = previous?.fontSize ?? (previous?.role === "title" ? spec.titleSize : previous?.role === "heading" ? spec.headingSize : spec.bodySize);
    if (current >= fontSize) continue;
    byId.set(block.id, { ...previous, blockId: block.id, role: previous?.role || "body", fontSize });
    changed = true;
  }
  if (changed) return { ...spec, styles: ids.size ? [...byId.values()] : spec.styles };
}

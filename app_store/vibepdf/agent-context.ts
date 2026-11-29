import type { PdfElement } from "./elements";

/** PDFs often encode a word as many independent glyph objects. Keep complete lines together. */
export function textLines(elements: PdfElement[]) {
  const lines: { text: string; elements: PdfElement[]; fontSize: number }[] = [];
  for (const element of elements.filter(e => e.kind === "text" && e.text).sort((a, b) => a.order - b.order)) {
    const previous = lines.at(-1), last = previous?.elements.at(-1);
    const size = Math.max(3, element.fontSize || element.height);
    const gap = last ? element.x - last.x - last.width : Infinity;
    const sameLine = last && Math.abs((last.fontSize || last.height) - size) < size * 0.12
      && Math.abs(last.y - element.y) < size * 0.65 && gap >= -size * 0.3 && gap < size * 1.2;
    if (previous && sameLine) {
      previous.text += gap > size * 0.25 && !/\s$/.test(previous.text) && !/^\s/.test(element.text!) ? ` ${element.text}` : element.text;
      previous.elements.push(element); previous.fontSize = Math.max(previous.fontSize, size);
    } else lines.push({ text: element.text!, elements: [element], fontSize: size });
  }
  return lines;
}

export function sharedElements(elements: PdfElement[], limit = 300, textBudget = 120000) {
  elements=elements.filter(e=>!e.clipped&&e.group!=="vibepdf-background");
  let characters = 0;
  const result: PdfElement[] = [];
  // A large title can occur late in the PDF's painting order. Supply it before tiny body glyphs.
  for (const line of textLines(elements).sort((a, b) => b.fontSize - a.fontSize || a.elements[0].y - b.elements[0].y || a.elements[0].x - b.elements[0].x)) {
    if (result.length + line.elements.length > limit || characters + line.text.length > textBudget) continue;
    result.push(...line.elements); characters += line.text.length;
  }
  for (const element of elements) if (result.length < limit && element.kind !== "text" && element.kind !== "group") result.push(element);
  return result.map(e => ({ ...e }));
}

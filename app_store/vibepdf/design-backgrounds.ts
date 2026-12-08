import type { PdfElement } from "./elements";

export function replaceableBackgroundIds(elements: PdfElement[], page: { width: number; height: number }) {
  const text = elements.filter(element => element.kind === "text" && !element.invisible && element.text?.trim());
  return new Set(elements.filter(element => {
    if (!element.solidRectangle || !element.editable || element.clipped) return false;
    const wideBand = element.width >= page.width * .7 && element.height >= page.height * .025;
    const sidebar = element.width >= page.width * .18 && element.height >= page.height * .3;
    if (!wideBand && !sidebar) return false;
    const labels = text.filter(label => label.x >= element.x - .25 && label.y >= element.y - .25
      && label.x + label.width <= element.x + element.width + .25
      && label.y + label.height <= element.y + element.height + .25);
    return labels.length >= (sidebar && !wideBand ? 4 : 2) && labels.every(label => label.order > element.order);
  }).map(element => element.id));
}

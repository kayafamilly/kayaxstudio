import type { PdfRegion, VisualReference } from "./contracts";
import { openViewer } from "./viewer";

/** Render only the selected visible area. No PDF bytes leave the tab. */
export async function renderReference(bytes: Uint8Array, region: PdfRegion): Promise<VisualReference> {
  const pdf = await openViewer(bytes);
  try {
    const page = await pdf.getPage(region.page);
    const scale = Math.min(2, 1400 / Math.max(region.width, region.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(region.width*scale)); canvas.height = Math.max(1, Math.ceil(region.height*scale));
    await page.render({ canvas, viewport: page.getViewport({ scale }), transform: [1,0,0,1,-region.x*scale,-region.y*scale] }).promise;
    return { region, mime: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.88).split(",")[1] };
  } finally { await pdf.destroy(); }
}

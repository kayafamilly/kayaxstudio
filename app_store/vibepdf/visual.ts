import type { PdfRegion, VisualReference } from "./contracts";
import type { DesignDiagnostic } from "./design-contracts";
import { openViewer } from "./viewer";

/** Render only the selected visible area. No PDF bytes leave the tab. */
export async function renderReference(bytes: Uint8Array, region: PdfRegion, maxLength?: number): Promise<VisualReference> {
  const pdf = await openViewer(bytes);
  try {
    const page = await pdf.getPage(region.page);
    const scale = Math.min(2, (maxLength ? 1100 : 1400) / Math.max(region.width, region.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(region.width*scale)); canvas.height = Math.max(1, Math.ceil(region.height*scale));
    await page.render({ canvas, viewport: page.getViewport({ scale }), transform: [1,0,0,1,-region.x*scale,-region.y*scale] }).promise;
    let data = canvas.toDataURL("image/jpeg", maxLength ? .78 : .88).split(",")[1];
    if (maxLength && data.length > maxLength) data = canvas.toDataURL("image/jpeg", .55).split(",")[1];
    return { region, mime: "image/jpeg", data };
  } finally { await pdf.destroy(); }
}

export async function changedReviewAreas(before: VisualReference, after: VisualReference, areas: NonNullable<DesignDiagnostic["area"]>[]) {
  const width = 384;
  const height = Math.max(1, Math.min(512, Math.round(width * before.region.height / before.region.width)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return areas.map(() => false);
  const pixels = async (image: VisualReference) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(image.data), char => char.charCodeAt(0))], { type: image.mime }));
    try {
      ctx.drawImage(bitmap, 0, 0, width, height);
      return ctx.getImageData(0, 0, width, height).data;
    } finally { bitmap.close(); }
  };
  const first = await pixels(before), second = await pixels(after);
  return areas.map(area => {
    const left = Math.floor(area.x * width), right = Math.min(width,Math.ceil((area.x + area.width) * width));
    const top = Math.floor(area.y * height), bottom = Math.min(height,Math.ceil((area.y + area.height) * height));
    let changed = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const i = 4 * (y * width + x);
      if (Math.max(Math.abs(first[i] - second[i]), Math.abs(first[i+1] - second[i+1]), Math.abs(first[i+2] - second[i+2])) > 32) changed++;
    }
    return changed >= Math.max(2, (right - left) * (bottom - top) * .012);
  });
}

export async function preservesOutsideRegion(before: Uint8Array, after: Uint8Array, region: PdfRegion) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("VERIFICATION_FAILED");
  const pixels = async (bytes: Uint8Array) => {
    const pdf = await openViewer(bytes);
    try {
      const page = await pdf.getPage(region.page);
      const size = page.getViewport({ scale: 1 });
      const scale = Math.min(1, 780 / Math.max(size.width,size.height));
      const viewport = page.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return { width: canvas.width, height: canvas.height, scale, data: context.getImageData(0,0,canvas.width,canvas.height).data };
    } finally { await pdf.destroy(); }
  };
  const source = await pixels(before), result = await pixels(after);
  if (source.width !== result.width || source.height !== result.height) return false;
  const { width, height, scale } = source;
  const left = Math.floor(region.x * scale) - 2, right = Math.ceil((region.x + region.width) * scale) + 2;
  const top = Math.floor(region.y * scale) - 2, bottom = Math.ceil((region.y + region.height) * scale) + 2;
  let changes = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (x >= left && x < right && y >= top && y < bottom) continue;
    const i = 4 * (y * width + x);
    if (Math.max(Math.abs(source.data[i] - result.data[i]), Math.abs(source.data[i+1] - result.data[i+1]),
      Math.abs(source.data[i+2] - result.data[i+2])) > 36 && ++changes > 8) return false;
  }
  return true;
}

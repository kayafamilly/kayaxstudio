export type LocalSignature = { png: Uint8Array; url: string; width: number; height: number };
export class SignatureDraft {
  strokes: { x: number; y: number }[][] = [];
  clear() { this.strokes = []; }
  begin(point: { x: number; y: number }) { const points = [point]; this.strokes.push(points); return points; }
}
export type SignaturePlacement = { type: "place_signature"; page: number; x: number; y: number; width: number };

/** Fit the complete signature inside the visible page without stretching it. */
export function fitSignature(page: { width: number; height: number }, ratio: number, requested: { page: number; x?: number; y?: number; width?: number }): SignaturePlacement {
  const maximum = Math.min(page.width, page.height / ratio);
  const width = Math.max(Math.min(1, maximum), Math.min(requested.width ?? Math.min(150, page.width * 0.4, page.height * 0.4 / ratio), maximum));
  const height = width * ratio;
  return { type: "place_signature", page: requested.page, width,
    x: Math.max(0, Math.min(requested.x ?? (page.width - width) / 2, page.width - width)),
    y: Math.max(0, Math.min(requested.y ?? (page.height - height) / 2, page.height - height)) };
}

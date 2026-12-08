import { z } from "zod";

const coordinate = z.number().finite().min(-20000).max(20000);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const elementSchema = z.object({
  id: z.string().max(120), kind: z.enum(["text", "image", "path", "group", "unknown"]),
  x: coordinate, y: coordinate, width: z.number().finite().min(0).max(40000), height: z.number().finite().min(0).max(40000),
  text: z.string().max(10000).optional(), fontSize: z.number().finite().min(0).max(20000).optional(),
  fill: color.optional(), stroke: color.optional(), opacity: z.number().min(0).max(1).optional(),
  order: z.number().int().min(0), editable: z.boolean(), group: z.string().max(100).optional(),
  confidence: z.number().min(0).max(100).optional(),
  invisible: z.boolean().optional(),
  clipped:z.boolean().optional(),
  solidRectangle: z.boolean().optional(),
});
export type PdfElement = z.infer<typeof elementSchema>;
export type ElementGraph = { revision: string; page: number; elements: PdfElement[]; scanned: boolean; incomplete?: boolean; reading?: {text:string;ids:string[]}[] };
export const changeSchema = z.object({
  action: z.enum(["add", "update", "delete", "duplicate", "reorder", "group"]), id: z.string().max(120).optional(),
  kind: z.enum(["text", "image", "rectangle", "ellipse", "line", "path"]).optional(),
  x: coordinate.optional(), y: coordinate.optional(), width: z.number().min(0).max(20000).optional(), height: z.number().min(0).max(20000).optional(),
  text: z.string().max(10000).optional(), fontSize: z.number().min(3).max(500).optional(), font: z.enum(["sans", "serif"]).optional(),
  fill: color.optional(), stroke: color.optional(), strokeWidth: z.number().min(0).max(100).optional(), opacity: z.number().min(0).max(1).optional(),
  points: z.array(z.object({ x: coordinate, y: coordinate })).min(2).max(2000).optional(),
  assetId: z.string().max(100).optional(), order: z.enum(["front", "back"]).optional(), group: z.string().max(100).optional(),
}).strict().superRefine((change, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  const allowed: Record<typeof change.action, string[]> = {
    add: ["action", "kind", "x", "y", "width", "height", "text", "fontSize", "font", "fill", "stroke", "strokeWidth", "opacity", "points", "assetId", "group"],
    update: ["action", "id", "x", "y", "width", "height", "text", "fontSize", "font", "fill", "stroke", "strokeWidth", "opacity", "group"],
    delete: ["action", "id"], duplicate: ["action", "id", "x", "y", "width", "height", "group"],
    group: ["action", "id", "group"], reorder: ["action", "id", "order", "group"],
  };
  const unsupported = Object.entries(change).filter(([key, value]) => value !== undefined && !allowed[change.action].includes(key)).map(([key]) => key);
  if (unsupported.length) fail(`Unsupported properties for ${change.action}: ${unsupported.join(", ")}`);
  if (change.action === "add") {
    if (!change.kind || change.x === undefined || change.y === undefined || change.width === undefined || change.height === undefined) fail("Added elements need kind and bounds");
    if (change.kind === "text" && !change.text?.trim()) fail("Text cannot be empty");
    if (change.kind === "image" && !change.assetId) fail("Image requires a local asset");
    if (change.kind === "path" && !change.points) fail("Path requires points");
    if (change.kind !== "line" && change.kind !== "path" && (!change.width || !change.height)) fail("Element bounds cannot be empty");
  } else if (!change.id) fail("Existing element requires an id");
  if (change.action === "update" && (change.width === 0 || change.height === 0)) fail("Resized element cannot be empty");
  if (change.action === "update" && ![change.x, change.y, change.width, change.height, change.text, change.fontSize, change.font, change.fill, change.stroke, change.strokeWidth, change.opacity, change.group].some(v => v !== undefined)) fail("Update cannot be empty");
  if (change.action === "group" && !change.group) fail("Group requires a name");
  if (change.action === "reorder" && !change.order) fail("Reorder requires a destination");
});
export type ElementChange = z.infer<typeof changeSchema>;
export const editElementsSchema = z.object({ type: z.literal("edit_elements"), revision: z.string().regex(/^[a-f0-9]{64}$/), page: z.number().int().min(1).max(500), changes: z.array(changeSchema).min(1).max(200) });
export type ElementEdit = z.infer<typeof editElementsSchema>;
export type LocalAsset = { id: string; name: string; png: Uint8Array; rgba: Uint8Array; width: number; height: number };
export function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) { return a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y; }

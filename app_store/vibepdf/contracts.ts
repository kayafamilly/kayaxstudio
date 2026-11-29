import { z } from "zod";
import {designRequirementsSchema} from "./design-contracts";
import { editElementsSchema, elementSchema } from "./elements";

export const MAX_PDF_BYTES = 30 * 1024 * 1024;
export const MAX_PAGES = 500;
export const MAX_HISTORY_BYTES = 120 * 1024 * 1024;
const pages = z.array(z.number().int().min(1).max(MAX_PAGES)).min(1).max(MAX_PAGES);
export const regionSchema = z.object({ page: z.number().int().min(1).max(MAX_PAGES), x: z.number().min(0).max(20000), y: z.number().min(0).max(20000), width: z.number().positive().max(20000), height: z.number().positive().max(20000) });
export type PdfRegion = z.infer<typeof regionSchema>;
export const visualReferenceSchema = z.object({ region: regionSchema, data: z.string().min(1).max(3_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/), mime: z.literal("image/jpeg") });
export type VisualReference = z.infer<typeof visualReferenceSchema>;
export const operationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("design_document"), scope: z.enum(["document", "page", "region"]), revision: z.string().regex(/^[a-f0-9]{64}$/), page: z.number().int().min(1).max(MAX_PAGES).optional(),requirements:designRequirementsSchema.optional() }),
  z.object({ type: z.literal("inspect_document"), query: z.string().trim().min(1).max(200).regex(/[\p{L}\p{N}]/u).optional(), page: z.number().int().min(1).max(MAX_PAGES).optional(), pages: pages.max(12).optional(), ocr: z.boolean().optional() }).refine(op => Boolean(op.query || op.page || op.pages?.length) && !(op.ocr && op.pages), "Inspection requires a query or pages; OCR targets one page"),
  z.object({ type: z.literal("delete_pages"), pages }),
  z.object({ type: z.literal("rotate_pages"), pages, degrees: z.union([z.literal(90), z.literal(180), z.literal(270)]) }),
  z.object({ type: z.literal("move_page"), page: z.number().int().min(1), position: z.number().int().min(1) }),
  z.object({ type: z.literal("duplicate_page"), page: z.number().int().min(1) }),
  z.object({ type: z.literal("extract_pages"), pages }),
  z.object({ type: z.literal("add_text"), pages, text: z.string().min(1).max(500), x: z.number().min(0), y: z.number().min(0), size: z.number().min(6).max(100) }),
  z.object({ type: z.literal("watermark"), text: z.string().trim().min(1).max(80).regex(/^[^\r\n\t\x00-\x1f]+$/) }),
  z.object({ type: z.literal("number_pages") }),
  z.object({ type: z.literal("set_metadata"), title: z.string().max(200), author: z.string().max(200) }),
  z.object({ type: z.literal("clear_metadata") }),
  z.object({ type: z.literal("fill_form"), field: z.string().min(1).max(200), value: z.string().max(2000) }),
  z.object({ type: z.literal("flatten_forms") }),
  z.object({ type: z.literal("place_signature"), page: z.number().int().min(1).max(MAX_PAGES), x: z.number().min(0).max(20000).optional(), y: z.number().min(0).max(20000).optional(), width: z.number().positive().max(20000).optional() }),
  editElementsSchema,
]);
export type PdfOperation = z.infer<typeof operationSchema>;
export const planSchema = z.object({
  message: z.string().min(1).max(4000),
  continueDesign:z.boolean().optional(),
  operations: z.array(operationSchema).max(12).refine(operations => {
    if (operations.some(op => op.type === "place_signature" || op.type === "inspect_document" || op.type === "design_document")) return operations.length === 1;
    if (operations.some(op => op.type === "edit_elements")) return operations.every(op => op.type === "edit_elements") && new Set(operations.map(op => op.page)).size === operations.length;
    return true;
  }, "Inspection/signature is separate; element edits target distinct pages"),
}).refine(plan=>!plan.continueDesign||(plan.operations.length>0&&plan.operations.every(op=>op.type!=="inspect_document"&&op.type!=="place_signature"&&op.type!=="design_document")),"Only noninteractive changes may be staged before design");
export type AgentPlan = z.infer<typeof planSchema>;
export const documentSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  pageCount: z.number().int().min(1).max(MAX_PAGES),
  currentPage: z.number().int().min(1).max(MAX_PAGES).optional(),
  selection: regionSchema.optional(),
  revision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  elements: z.array(elementSchema).max(300).optional(),
  scope: z.enum(["selection", "page", "search"]).optional(),
  scanned: z.boolean().optional(),
  ocrPages: z.array(z.number().int().min(1).max(MAX_PAGES)).max(MAX_PAGES).optional(),
  inspection: z.string().max(2000).optional(),
  inspectedPages: z.array(z.object({ page: z.number().int().min(1).max(MAX_PAGES), elements: z.array(elementSchema).max(300) })).max(12).optional(),
  assets: z.array(z.object({ id: z.string().max(100), name: z.string().max(100), width: z.number(), height: z.number() })).max(30).optional(),
  pages: z.array(z.object({ number: z.number().int().min(1).max(MAX_PAGES), width: z.number().positive().max(20000), height: z.number().positive().max(20000), rotation: z.number(), text: z.string().max(3000).optional() })).max(MAX_PAGES),
  fields: z.array(z.object({ name: z.string().max(200), type: z.string().max(60) })).max(100),
  signed: z.boolean(),
});
export type DocumentContext = z.infer<typeof documentSchema>;
export const conversationSchema = z.array(z.object({ role: z.enum(["user", "agent", "system"]), text: z.string().max(2000) })).max(6);
export type Conversation = z.infer<typeof conversationSchema>;
export const agentInputSchema = z.object({ sessionId: z.string().uuid(), jobId: z.string().uuid().optional(), prompt: z.string().trim().min(1).max(4000), locale: z.enum(["fr", "en"]), document: documentSchema, conversation: conversationSchema.optional(), reference: visualReferenceSchema.optional() });

export function operationLabel(op: PdfOperation, fr = true): string {
  switch (op.type) {
    case "design_document": return fr ? "Nouvelle composition éditable" : "New editable composition";
    case "inspect_document": return fr ? "Recherche locale dans le document" : "Local document inspection";
    case "edit_elements": return `${fr ? "Modifier la composition" : "Edit composition"} · page ${op.page} · ${op.changes.length} ${fr ? "changements" : "changes"}`;
    case "delete_pages": return `${fr ? "Supprimer les pages" : "Delete pages"} ${op.pages.join(", ")}`;
    case "rotate_pages": return `${fr ? "Tourner les pages" : "Rotate pages"} ${op.pages.join(", ")} (${op.degrees}°)`;
    case "move_page": return `${fr ? "Déplacer la page" : "Move page"} ${op.page} → ${op.position}`;
    case "duplicate_page": return `${fr ? "Dupliquer la page" : "Duplicate page"} ${op.page}`;
    case "extract_pages": return `${fr ? "Conserver les pages" : "Keep pages"} ${op.pages.join(", ")}`;
    case "add_text": return `${fr ? "Ajouter" : "Add"} « ${op.text} » (${fr ? "pages" : "pages"} ${op.pages.join(", ")}) · x=${op.x}, y=${op.y} pt · ${op.size} pt`;
    case "watermark": return `${fr ? "Filigrane" : "Watermark"} « ${op.text} »`;
    case "number_pages": return fr ? "Numéroter les pages" : "Number pages";
    case "set_metadata": return `${fr ? "Titre" : "Title"} : « ${op.title} » · ${fr ? "Auteur" : "Author"} : « ${op.author} »`;
    case "clear_metadata": return fr ? "Effacer les métadonnées standard" : "Clear standard metadata";
    case "fill_form": return `${fr ? "Remplir" : "Fill"} « ${op.field} » → « ${op.value} »`;
    case "flatten_forms": return fr ? "Aplatir les formulaires" : "Flatten forms";
    case "place_signature": return `${fr ? "Placer la signature manuscrite sur la page" : "Place handwritten signature on page"} ${op.page}${op.x !== undefined && op.y !== undefined ? ` · x=${op.x}, y=${op.y} pt` : fr ? " · emplacement à choisir" : " · choose placement"}${op.width !== undefined ? ` · ${op.width} pt` : ""}`;
  }
}

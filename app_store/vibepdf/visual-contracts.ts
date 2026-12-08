import { z } from "zod";

export const MAX_PAGES = 500;
export const regionSchema = z.object({
  page: z.number().int().min(1).max(MAX_PAGES),
  x: z.number().min(0).max(20000),
  y: z.number().min(0).max(20000),
  width: z.number().positive().max(20000),
  height: z.number().positive().max(20000),
});
export type PdfRegion = z.infer<typeof regionSchema>;

export const visualReferenceSchema = z.object({
  region: regionSchema,
  data: z.string().min(1).max(3_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mime: z.literal("image/jpeg"),
});
export type VisualReference = z.infer<typeof visualReferenceSchema>;

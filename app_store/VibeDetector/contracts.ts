import { z } from "zod";

export const labels = ["real", "generated", "edited", "uncertain"] as const;
export const labelSchema = z.enum(labels);
const score = z.number().finite().min(0).max(1);
export const regionSchema = z.object({ x: score, y: score, width: score, height: score, score });
export const provenanceSchema = z.object({
  exifPresent: z.boolean(), cameraDeclared: z.boolean(), c2pa: z.enum(["unavailable", "absent", "present", "invalid"]), aiDeclared: z.boolean(),
  metadataOrigin: z.enum(["generated", "edited"]).nullable().optional(),
  metadataSources: z.array(z.enum(["xmp", "c2pa"])).max(2).optional(), generatorHint: z.enum(["openai"]).optional(),
});
export const metadataInspectionSchema = z.object({ width: z.number().int().positive().max(20000), height: z.number().int().positive().max(20000), provenance: provenanceSchema });
export const forensicSchema = z.object({
  width: z.number().int().positive().max(20000), height: z.number().int().positive().max(20000),
  image: z.string().startsWith("data:image/jpeg;base64,").max(4_000_000),
  global: score, regions: z.array(regionSchema).min(1).max(9),
  statistics: z.object({ noise: z.number().finite().nonnegative(), highFrequency: score, dctHighFrequency: score, blockiness: z.number().finite().nonnegative() }),
  provenance: provenanceSchema,
  model: z.string().max(160),
});
export type Forensic = z.infer<typeof forensicSchema>;
export const probabilitiesSchema = z.object({ real: score, generated: score, edited: score, uncertain: score }).refine(p => Math.abs(Object.values(p).reduce((a, b) => a + b, 0) - 1) < 0.02);
export type Probabilities = z.infer<typeof probabilitiesSchema>;
export type Label = z.infer<typeof labelSchema>;
export type Neighbor = { label: Exclude<Label, "uncertain">; similarity: number; source: string };
export type Detection = {
  basis?: "metadata" | "experimental";
  id: string; verdict: Label; calibrated: false; createdAt: string; elapsedMs: number;
  width: number; height: number; model: string; embeddingModel: string; referenceCount: number;
  neighbors: Neighbor[]; regions: z.infer<typeof regionSchema>[];
  signals: string[]; warnings: string[];
  diagnostics: { global: number | null; probabilities: Probabilities | null; statistics: Forensic["statistics"] | null; provenance: Forensic["provenance"]; costUsd: number | null };
};
export const feedbackSchema = z.object({ id: z.string().uuid(), truth: labelSchema.exclude(["uncertain"]), note: z.string().trim().max(500).default("") });
export const referenceManifestSchema = z.array(z.object({ file: z.string().min(1), label: labelSchema.exclude(["uncertain"]), source: z.string().min(1).max(160), rights: z.string().min(1).max(500) })).min(1).max(1000);

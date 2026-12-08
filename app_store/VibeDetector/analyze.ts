import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { inspectImage, inspectMetadata, embedImage, decide, EMBEDDING_MODEL, DECISION_MODEL } from "./providers";
import { nearest, reserve, release, saveResult } from "./store";
import { fuse } from "./fusion";
import type { Detection } from "./contracts";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export async function analyze(bytes: Uint8Array, userId: string): Promise<Detection> {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error("INVALID_IMAGE");
  const id = randomUUID();
  const hash = createHash("sha256").update(bytes).digest("hex");
  const started = Date.now();
  reserve(id, userId, hash);
  try {
    const metadata = await inspectMetadata(bytes);
    if (metadata.provenance.metadataOrigin && metadata.provenance.metadataSources?.length) {
      const result: Detection = {
        id, basis: "metadata", verdict: metadata.provenance.metadataOrigin, calibrated: false,
        createdAt: new Date().toISOString(), elapsedMs: Date.now() - started,
        width: metadata.width, height: metadata.height, model: "metadata:xmp+c2patool", embeddingModel: "not_used",
        referenceCount: 0, neighbors: [], regions: [],
        signals: ["metadata_ai_declaration", ...(metadata.provenance.aiDeclared ? ["signed_ai_declaration"] : [])],
        warnings: metadata.provenance.aiDeclared ? [] : ["metadata_declaration_unverified"],
        diagnostics: { global: null, probabilities: null, statistics: null, provenance: metadata.provenance, costUsd: 0 },
      };
      saveResult(userId, result);
      return result;
    }
    if (!process.env.OPENROUTER_API_KEY) throw new Error("NOT_CONFIGURED");
    const forensic = await inspectImage(bytes);
    const embedding = await embedImage(forensic.image);
    const references = nearest(embedding.vector, EMBEDDING_MODEL, hash);
    const decision = await decide(forensic, references.neighbors);
    const fusion = fuse(forensic, decision.probabilities);
    if (references.count < 10) fusion.warnings.push("reference_corpus_small");
    const result: Detection = {
      id, basis: "experimental", ...fusion, calibrated: false, createdAt: new Date().toISOString(), elapsedMs: Date.now() - started,
      width: forensic.width, height: forensic.height, model: DECISION_MODEL, embeddingModel: EMBEDDING_MODEL,
      referenceCount: references.count, neighbors: references.neighbors, regions: forensic.regions,
      diagnostics: { global: forensic.global, probabilities: decision.probabilities, statistics: forensic.statistics, provenance: forensic.provenance, costUsd: embedding.cost !== null && decision.cost !== null ? embedding.cost + decision.cost : null },
    };
    saveResult(userId, result);
    return result;
  } finally { release(id); }
}

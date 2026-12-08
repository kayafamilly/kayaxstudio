import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { referenceManifestSchema } from "../app_store/VibeDetector/contracts";
import { inspectImage, embedImage, EMBEDDING_MODEL } from "../app_store/VibeDetector/providers";
import { addReference, detectorDb } from "../app_store/VibeDetector/store";

async function main() {
const file = process.argv[2];
if (!file) throw new Error("Usage: node --env-file=.env.local --conditions=react-server --import tsx scripts/vibedetector-references.ts manifest.json");
const manifest = referenceManifestSchema.parse(JSON.parse(readFileSync(file, "utf8")));
try {
  for (let i = 0; i < manifest.length; i++) {
    const entry = manifest[i];
    const bytes = readFileSync(path.resolve(path.dirname(file), entry.file));
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (detectorDb().prepare("SELECT 1 FROM detector_reference WHERE image_hash=? AND model=?").get(hash, EMBEDDING_MODEL)) { console.log(`${i + 1}/${manifest.length}: already indexed`); continue; }
    const forensic = await inspectImage(bytes);
    const embedding = await embedImage(forensic.image);
    addReference(hash, EMBEDDING_MODEL, entry.label, entry.source, entry.rights, embedding.vector);
    console.log(`${i + 1}/${manifest.length}: indexed (${entry.label})`);
  }
} catch {
  // Never print provider exceptions: they may contain sensitive image or authentication data.
  console.error("Reference indexing failed. Check the worker, manifest and OpenRouter quota.");
  process.exitCode = 1;
} finally { detectorDb().close(); }
}
void main().catch(() => { console.error("Invalid reference manifest or missing arguments. See app_store/VibeDetector/README.md."); process.exitCode = 1; });

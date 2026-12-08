import { requireTester, detectorError } from "@/app_store/VibeDetector/access";
import { exportRuns } from "@/app_store/VibeDetector/store";
import type { Detection } from "@/app_store/VibeDetector/contracts";

export const runtime = "nodejs";
// Prefix spreadsheet formulas, including leading control characters, before quoting.
export function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export async function GET(request: Request) {
  try {
    const user = await requireTester(request.headers);
    const rows = exportRuns(user.id).map(row => {
      const r = JSON.parse(row.result) as Detection;
      return [row.id, row.image_hash, new Date(row.created_at).toISOString(), r.verdict, row.truth, row.note, r.elapsedMs, r.referenceCount, r.diagnostics.global, r.diagnostics.costUsd, r.model, r.embeddingModel, "mvp-1-uncalibrated"].map(csvCell).join(",");
    });
    return new Response("\uFEFF" + ["id,image_sha256,date,verdict,truth,note,elapsed_ms,references,pixel_raw,cost_usd,decision_model,embedding_model,version", ...rows].join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="vibedetector-tests.csv"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return detectorError(error); }
}

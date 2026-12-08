import type { Forensic, Label, Probabilities } from "./contracts";

// Experimental thresholds, versioned with the MVP; never described as calibrated probabilities.
export function fuse(forensic: Forensic, probabilities: Probabilities): { verdict: Label; signals: string[]; warnings: string[] } {
  const ranked = Object.entries(probabilities).sort((a, b) => b[1] - a[1]) as [Label, number][];
  const [label, confidence] = ranked[0];
  const values = forensic.regions.map(r => r.score);
  const spread = Math.max(...values) - Math.min(...values);
  const signals = [forensic.global >= 0.8 ? "pixel_generated" : forensic.global <= 0.2 ? "pixel_low_response" : "pixel_ambiguous"];
  if (spread >= 0.5) signals.push("regional_disagreement");
  if (forensic.provenance.cameraDeclared) signals.push("camera_metadata");
  if (forensic.provenance.aiDeclared) signals.push("signed_ai_declaration");
  const warnings = ["uncalibrated", "regions_experimental"];
  if (forensic.provenance.c2pa === "unavailable") warnings.push("c2pa_unavailable");
  if (forensic.provenance.c2pa === "invalid") warnings.push("c2pa_invalid");
  let verdict: Label = "uncertain";
  if (confidence >= 0.8 && confidence - ranked[1][1] >= 0.25) {
    // Low UnivFD response and Clef agreement do not establish authenticity.
    // The first local trial missed generated images; keep authenticity
    // unresolved until an independent evaluation supports this conclusion.
    const median = [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    if (label === "generated" && ((forensic.global >= 0.8 && median >= 0.8) || forensic.provenance.aiDeclared)) verdict = "generated";
    if (label === "edited" && spread >= 0.5 && Math.max(...values) >= 0.8) verdict = "edited";
  }
  if (verdict === "uncertain") warnings.push("insufficient_agreement");
  if (label === "real" || forensic.global <= 0.2) warnings.push("authenticity_unverified");
  return { verdict, signals, warnings };
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

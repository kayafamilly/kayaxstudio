import { applyOperations, inspectPdf, mergePdfs, rebuildPage } from "./engine";
import type { PdfOperation } from "./contracts";
import { applyElementBatch, editElements, inspectElements, inspectDesignElements, composeDesign } from "./native-engine";
import type { DesignManifest, DesignSpec } from "./design-contracts";
import type { LocalAsset } from "./elements";

let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<{ id: number; action: string; bytes: Uint8Array; operations?: PdfOperation[]; other?: Uint8Array; signaturePng?: Uint8Array; page?: number; assets?: LocalAsset[]; design?: { manifest: DesignManifest; spec: DesignSpec } }>) => { queue = queue.then(async () => {
  const { id, action, bytes, operations, other, signaturePng, page, assets } = event.data;
  try {
    let result;
    if (action === "design" && event.data.design) result = await composeDesign(bytes, event.data.design.manifest, event.data.design.spec);
    else if(action==="design_elements")result=await inspectDesignElements(bytes,page||1);
    else if (action === "elements") result = await inspectElements(bytes, page || 1);
    else if (action === "rebuild" && signaturePng) result = await rebuildPage(bytes, page || 1, signaturePng);
    else if (action === "blank_page") result = await rebuildPage(bytes, page || 1);
    else if (action === "inspect") result = await inspectPdf(bytes);
    else if (action === "merge" && other) result = await mergePdfs(bytes, other);
    else if (operations?.length && operations.every(op => op.type === "edit_elements")) result = await applyElementBatch(bytes, operations, assets);
    else {
      let state = { bytes, info: await inspectPdf(bytes), checks: [] as string[] };
      for (const op of operations || []) {
        const next = op.type === "edit_elements" ? await editElements(state.bytes, op, assets) : await applyOperations(state.bytes, [op], signaturePng);
        state = { ...next, checks: [...state.checks, ...next.checks] };
      }
      result = state;
    }
    self.postMessage({ id, result });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "INVALID_PDF";
    const message = /memory access out of bounds|table index|Aborted\(/i.test(raw) ? "WORKER_FAILED" : /encrypt/i.test(raw) ? "ENCRYPTED_PDF" : /WinAnsi|encode/i.test(raw) ? "UNSUPPORTED_CHARACTERS" : raw;
    self.postMessage({ id, error: message });
  }
}); };

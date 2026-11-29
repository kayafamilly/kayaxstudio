import type { PdfOperation } from "./contracts";
import type { PdfInfo } from "./engine";
import type { ElementGraph, LocalAsset } from "./elements";
import type { DesignManifest, DesignSpec, DesignDiagnostic } from "./design-contracts";
type Result = { bytes: Uint8Array; info: PdfInfo; checks: string[] };

export class PdfWorker {
  private worker: Worker | null = null;
  private closed = false;
  private sequence = 0;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private start() {
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url));
    this.worker = worker;
    worker.onmessage = event => {
      const { id, result, error } = event.data;
      const pending = this.pending.get(id);
      if (!pending) return;
      this.pending.delete(id);
      clearTimeout(pending.timer);
      if (error) pending.reject(new Error(error)); else pending.resolve(result);
      if (error === "WORKER_FAILED") this.fail("WORKER_FAILED");
    };
    worker.onerror = () => this.fail("WORKER_FAILED");
    worker.onmessageerror = () => this.fail("WORKER_FAILED");
    return worker;
  }
  private fail(code: string) {
    this.worker?.terminate();
    this.worker = null;
    for (const task of this.pending.values()) { clearTimeout(task.timer); task.reject(new Error(code)); }
    this.pending.clear();
  }
  private request<T>(action: string, bytes: Uint8Array, operations?: PdfOperation[], other?: Uint8Array, signaturePng?: Uint8Array, page?: number, assets?: LocalAsset[], design?: { manifest: DesignManifest; spec: DesignSpec }): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.closed) { reject(new Error("WORKER_CLOSED")); return; }
      const worker = this.worker || this.start();
      const id = ++this.sequence;
      const timer = setTimeout(() => this.fail("WORKER_TIMEOUT"), 120000);
      this.pending.set(id, { resolve: value => resolve(value as T), reject, timer });
      // Structured cloning deliberately keeps the original and history buffers intact.
      try { worker.postMessage({ id, action, bytes, operations, other, signaturePng, page, assets, design }); }
      catch { this.fail("WORKER_FAILED"); }
    });
  }
  inspect(bytes: Uint8Array) { return this.request<PdfInfo>("inspect", bytes); }
  compose(bytes: Uint8Array, manifest: DesignManifest, spec: DesignSpec) { return this.request<Partial<Result> & { diagnostics: DesignDiagnostic[]; spec?: DesignSpec }>("design", bytes, undefined, undefined, undefined, undefined, undefined, { manifest, spec }); }
  rebuild(bytes: Uint8Array, page: number, background: Uint8Array) { return this.request<Result>("rebuild", bytes, undefined, undefined, background, page); }
  blankPage(bytes: Uint8Array, page: number) { return this.request<Result>("blank_page", bytes, undefined, undefined, undefined, page); }
  elements(bytes: Uint8Array, page: number) { return this.request<ElementGraph>("elements", bytes, undefined, undefined, undefined, page); }
  designElements(bytes: Uint8Array, page: number) { return this.request<ElementGraph>("design_elements", bytes, undefined, undefined, undefined, page); }
  apply(bytes: Uint8Array, operations: PdfOperation[], signaturePng?: Uint8Array, assets?: LocalAsset[]) { return this.request<Result>("apply", bytes, operations, undefined, signaturePng, undefined, assets); }
  merge(bytes: Uint8Array, other: Uint8Array) { return this.request<Result>("merge", bytes, undefined, other); }
  cancelPending() { this.fail("DESIGN_CANCELLED"); }
  destroy() {
    this.closed = true;
    this.fail("WORKER_CLOSED");
  }
}

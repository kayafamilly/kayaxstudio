"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { openViewer } from "./viewer";
import { SignatureOverlay } from "./SignatureOverlay";
import type { LocalSignature, SignaturePlacement } from "./signature";

export function PdfCanvas({ bytes, page, zoom, onError, signature, placement, dimensions, onPlacementChange, disabled, fr = true, editor }: { bytes: Uint8Array; page: number; zoom: number; onError: (message: string) => void; signature?: LocalSignature | null; placement?: SignaturePlacement | null; dimensions?: { width: number; height: number }; onPlacementChange?: (value: SignaturePlacement) => void; disabled?: boolean; fr?: boolean; editor?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loadedPdf, setPdf] = useState<{ bytes: Uint8Array; pdf: PDFDocumentProxy; isActive: () => boolean } | null>(null);
  const pdf = loadedPdf?.bytes === bytes ? loadedPdf.pdf : null;
  const [renderedWidth, setRenderedWidth] = useState(0);
  const [availableWidth, setAvailableWidth] = useState(760);
  const [rendered, setRendered] = useState<{ bytes: Uint8Array; page: number; zoom: number; availableWidth: number } | null>(null);
  const ready = rendered?.bytes === bytes && rendered.page === page && rendered.zoom === zoom && rendered.availableWidth === availableWidth;
  useEffect(() => {
    const container = canvas.current?.parentElement?.parentElement;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(container);
      setAvailableWidth(Math.max(100, container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    let loaded: PDFDocumentProxy | undefined;
    void openViewer(bytes).then(value => {
      loaded = value;
      if (active) setPdf({ bytes, pdf: value, isActive: () => active }); else void value.destroy();
    }).catch(() => { if (active) onError("PREVIEW_FAILED"); });
    return () => { active = false; if (loaded) void loaded.destroy(); };
  }, [bytes, onError]);
  useEffect(() => {
    // Undo can reuse the same byte buffer while its previous proxy has already been destroyed.
    if (!pdf || !loadedPdf?.isActive() || !canvas.current) return;
    const target = canvas.current;
    let active = true;
    let task: RenderTask | undefined;
    void Promise.resolve().then(() => active ? pdf.getPage(Math.min(page, pdf.numPages)) : null).then(value => {
      if (!active || !value) return;
      const base = value.getViewport({ scale: 1 });
      const scale = Math.min(1.15, 760 / base.width, availableWidth / base.width) * zoom;
      const viewport = value.getViewport({ scale });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      setRenderedWidth(viewport.width);
      target.width = Math.ceil(viewport.width * ratio); target.height = Math.ceil(viewport.height * ratio);
      target.style.width = `${viewport.width}px`; target.style.height = `${viewport.height}px`;
      task = value.render({ canvas: target, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      return task.promise;
    }).then(() => { if (active) setRendered({ bytes, page, zoom, availableWidth }); }).catch(error => { if (active && error?.name !== "RenderingCancelledException") onError("PREVIEW_FAILED"); });
    return () => { active = false; task?.cancel(); };
  }, [bytes, pdf, loadedPdf, page, zoom, onError, availableWidth]);
  return <div className="relative mx-auto w-fit" style={{width:renderedWidth||undefined}}><canvas ref={canvas} aria-label={`PDF — page ${page}`} aria-busy={!ready} data-render-ready={ready} className="block bg-white shadow-[0_12px_55px_-15px_#18203d30]" />
    {editor}
    {signature && placement?.page === page && dimensions && onPlacementChange && <SignatureOverlay signature={signature} placement={placement} dimensions={dimensions} onChange={onPlacementChange} disabled={Boolean(disabled)} fr={fr} />}
  </div>;
}

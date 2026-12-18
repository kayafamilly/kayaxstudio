import { useEffect, useId, useState } from "react";

/**
 * The kayaXstudio K, redrawn from branding/logo.png on a 64 × 64 grid: three rounded bars in the Prisme
 * gradient, the upper arm breaking into square pixels. The same drawing serves the sidebar logo (static),
 * the loader (the arm keeps shedding its pixels) and the first-launch intro (driven by GSAP).
 */
// [x, y, size]: the first four still belong to the arm, the others have already escaped.
export const kPixels: [number, number, number][] = [
  [29.4, 19.2, 4.4], [34.2, 19.2, 4.4], [34.2, 24, 4.4], [34.2, 14.4, 4.4],
  [39.2, 19.4, 3.8], [39.4, 12.6, 3.4], [43.8, 16.6, 3], [44.2, 8.8, 2.8], [49.2, 12.8, 2.4], [49.6, 4.8, 2.2],
];
export const attachedPixels = 4;

export type KVariant = "static" | "float" | "loader" | "intro";

export function KMark({ size = 32, variant = "static", className = "", trail = 0 }: {
  size?: number; variant?: KVariant; className?: string; trail?: number;
}) {
  const gradient = `kx-k-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return <svg className={`kx-k ${className}`} data-variant={variant} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" overflow="visible">
    <defs>
      <linearGradient id={gradient} x1="13" y1="10" x2="52" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#b4f5a8" /><stop offset=".3" stopColor="#19e6b0" /><stop offset=".55" stopColor="#12c6ee" />
        <stop offset=".78" stopColor="#4c5cff" /><stop offset="1" stopColor="#8e2df5" />
      </linearGradient>
    </defs>
    <g className="kx-k-body" fill="none" stroke={`url(#${gradient})`} strokeWidth="10.5">
      <path className="kx-k-leg" d="M23 35.5 46.5 50.5" strokeLinecap="round" pathLength={1} />
      <path className="kx-k-stem" d="M18.75 47.5V16.5" strokeLinecap="round" pathLength={1} />
      <path className="kx-k-arm" d="M21.5 36 34 23.5" pathLength={1} />
    </g>
    <g className="kx-k-pixels" fill={`url(#${gradient})`}>
      {kPixels.map(([x, y, side], index) => <rect key={index} className="kx-k-px" data-attached={index < attachedPixels || undefined}
        x={x} y={y} width={side} height={side} rx={side * .18} />)}
      {Array.from({ length: trail }, (_, index) => <rect key={`t${index}`} className="kx-k-trail" x={35 + index % 3 * 1.6} y={18 + index % 4 * 1.4}
        width={2.6 - index % 3 * .5} height={2.6 - index % 3 * .5} rx=".5" />)}
    </g>
  </svg>;
}

/** Shows the K shedding its pixels while something loads. Waits `delay` ms first, so quick loads never flash. */
export function KLoader({ size = 48, label, delay = 160, className = "" }: { size?: number; label?: string; delay?: number; className?: string }) {
  const [visible, setVisible] = useState(delay <= 0);
  useEffect(() => {
    if (delay <= 0) return;
    const timer = setTimeout(() => setVisible(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);
  return <div className={`kx-loader ${className}`} role="status" data-visible={visible || undefined}>
    <KMark size={size} variant="loader" />
    {label ? <span className="kx-loader-label">{label}</span> : <span className="kx-visually-hidden">Chargement…</span>}
  </div>;
}

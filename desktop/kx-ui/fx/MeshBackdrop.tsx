import { MeshGradient } from "@paper-design/shaders-react";

/** Paper Shaders mesh gradient used behind the hero and app pages. Loaded lazily with the effects chunk. */
export default function MeshBackdrop({ colors, speed = .18, className = "" }: { colors: string[]; speed?: number; className?: string }) {
  return <MeshGradient className={`kx-mesh ${className}`} colors={colors} distortion={.85} swirl={.35} grainMixer={.12} grainOverlay={.06}
    speed={speed} minPixelRatio={1} maxPixelCount={1600 * 900} aria-hidden="true" />;
}

import { useEffect, useRef, type PointerEvent } from "react";
import { mountWaveform } from "../ui/waveform.js";
import { artworkFor, type ListingCopy, type Locale } from "./catalog";

export function Artwork({ item, locale, featured = false }: { item: ListingCopy; locale: Locale; featured?: boolean }) {
  const art = artworkFor(item.id);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvas.current) return mountWaveform(canvas.current);
  }, []);

  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--art-x", `${((event.clientX - box.left) / box.width - .5) * 12}px`);
    event.currentTarget.style.setProperty("--art-y", `${((event.clientY - box.top) / box.height - .5) * 8}px`);
  }

  const name = item.name[locale].trim();
  const capitals = name.match(/\p{Lu}/gu);
  const initials = (capitals?.length && capitals.length > 1 ? capitals.slice(0, 2).join("") : name.slice(0, 2)).toLocaleUpperCase(locale);
  return <div className="cover" data-ink={art.color} aria-hidden="true" onPointerMove={move} onPointerLeave={(event) => {
    event.currentTarget.style.removeProperty("--art-x");
    event.currentTarget.style.removeProperty("--art-y");
  }}>
    <div className="cover-art">
      {art.file ? <img src={`/assets/cover-${art.file}.webp`} alt="" draggable="false" /> : <span className="cover-initials">{initials}</span>}
    </div>
    {featured && item.id === "vibetest" && <canvas ref={canvas} id="waveform" />}
    <div className="cover-frame" />
  </div>;
}

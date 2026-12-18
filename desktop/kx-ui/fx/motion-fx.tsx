import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useInView } from "motion/react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { reducedMotion } from "../prefs";
import { AgentEmblem } from "./identity";

gsap.registerPlugin(SplitText, useGSAP);

/**
 * Infinite ribbon of agent emblems (in the spirit of React Bits' LogoLoop).
 * It slows to a stop under the pointer, speeds up with the page scroll and sleeps off screen.
 */
export function AgentRibbon({ items, onSelect, speed = 38, reverse = false, label }: {
  items: { id: string; name: string; hint?: string }[]; onSelect?: (id: string) => void; speed?: number; reverse?: boolean; label: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const inView = useInView(frame, { margin: "80px" });
  useEffect(() => {
    const element = track.current;
    if (!element || !inView || reducedMotion()) return;
    const scroller = element.closest(".main-scroll");
    let offset = Number(element.dataset.offset || 0);
    let velocity = speed;
    let boost = 0;
    let last = performance.now();
    let lastScroll = scroller?.scrollTop ?? 0;
    let id = 0;
    const tick = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      const scroll = scroller?.scrollTop ?? 0;
      boost += (Math.abs(scroll - lastScroll) * 6 - boost) * .1;
      lastScroll = scroll;
      velocity += ((hovered.current ? 0 : speed + boost) - velocity) * Math.min(1, dt * 4);
      const half = element.scrollWidth / 2;
      offset = (offset + velocity * dt) % (half || 1);
      element.dataset.offset = String(offset);
      element.style.transform = `translate3d(${reverse ? offset - half : -offset}px, 0, 0)`;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [inView, speed, reverse, items.length]);
  const row = (copy: boolean) => items.map((item) => <button key={`${copy}-${item.id}`} type="button" className="kx-ribbon-item"
    aria-hidden={copy || undefined} tabIndex={copy ? -1 : undefined} data-agent={item.id} onClick={() => onSelect?.(item.id)}
    aria-label={copy ? undefined : `${item.name}${item.hint ? ` · ${item.hint}` : ""}`}>
    <AgentEmblem id={item.id} size={52} />
    <span className="kx-ribbon-name">{item.name}</span>
  </button>);
  return <div ref={frame} className="kx-ribbon" role="group" aria-label={label}
    onPointerEnter={() => { hovered.current = true; }} onPointerLeave={() => { hovered.current = false; }}
    onFocus={() => { hovered.current = true; }} onBlur={() => { hovered.current = false; }}>
    <div ref={track} className="kx-ribbon-track">{row(false)}{row(true)}</div>
  </div>;
}

/** Number that rolls to its value when it enters the screen (React Bits CountUp, rebuilt on Motion). */
export function CountUp({ value, format = (n) => String(Math.round(n)), className = "" }: { value: number; format?: (value: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!inView || reducedMotion()) { element.textContent = format(value); return; }
    const controls = animate(0, value, { duration: 1.1, ease: [.22, 1, .36, 1], onUpdate: (latest) => { element.textContent = format(latest); } });
    return () => controls.stop();
  }, [inView, value]);
  return <span ref={ref} className={`kx-num ${className}`}>{format(value)}</span>;
}

const glyphs = "▚▞▖▗▘▝◼◻01KX#%&";
/** Text revealed pixel by pixel (React Bits DecryptedText idea), used for projects still in the lab. */
export function DecryptedText({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (!inView || reducedMotion()) { setShown(text); return; }
    let frame = 0;
    const total = text.length * 2 + 6;
    const timer = window.setInterval(() => {
      frame++;
      setShown([...text].map((char, index) => char === " " || index < (frame - 6) / 2 ? char : glyphs[(index * 7 + frame) % glyphs.length]).join(""));
      if (frame >= total) { window.clearInterval(timer); setShown(text); }
    }, 38);
    return () => window.clearInterval(timer);
  }, [inView, text]);
  return <span ref={ref} className={className} aria-label={text}><span aria-hidden="true">{shown}</span></span>;
}

/** Title whose characters rise into place with GSAP SplitText whenever `text` changes. */
type SplitTitleProps = { text: string; as?: "h1" | "h2"; id?: string; className?: string };
/** A new text remounts the heading: SplitText's revert would otherwise restore the previous text over React's. */
export function SplitTitle(props: SplitTitleProps) {
  return <SplitHeading key={props.text} {...props} />;
}

function SplitHeading({ text, as: Tag = "h2", id, className = "" }: SplitTitleProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useGSAP(() => {
    if (!ref.current || reducedMotion()) return;
    const split = SplitText.create(ref.current, { type: "chars,words", charsClass: "kx-char", aria: "auto" });
    gsap.from(split.chars, { yPercent: 70, opacity: 0, rotateX: -50, filter: "blur(6px)", duration: .8, ease: "expo.out", stagger: .022 });
    return () => split.revert();
  }, { scope: ref });
  return <Tag ref={ref} id={id} className={className} tabIndex={-1}>{text}</Tag>;
}

/** Elements that rise into place one after another (cards, rows). */
export function Reveal({ children, index = 0, className = "", as = "div" }: { children: ReactNode; index?: number; className?: string; as?: "div" | "li" }) {
  const Component = as === "li" ? motion.li : motion.div;
  return <Component className={className} initial={reducedMotion() ? false : { opacity: 0, y: 16, filter: "blur(6px)" }}
    whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }} viewport={{ once: true, margin: "-20px" }}
    transition={{ duration: .55, ease: [.22, 1, .36, 1], delay: Math.min(index, 8) * .04 }}>{children}</Component>;
}

/** Pixel burst (React Bits ClickSpark spirit) fired from an element, in the Prisme colours. */
export function burstFrom(element: Element | null, count = 18) {
  if (!element || reducedMotion()) return;
  const box = element.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "kx-burst";
  document.body.append(layer);
  const colours = ["#19e6b0", "#12c6ee", "#4c5cff", "#8e2df5", "#b4f5a8"];
  const pixels = Array.from({ length: count }, (_, index) => {
    const pixel = document.createElement("span");
    pixel.style.left = `${box.left + box.width / 2}px`;
    pixel.style.top = `${box.top + box.height / 2}px`;
    pixel.style.background = colours[index % colours.length];
    const size = 4 + (index % 4) * 2;
    pixel.style.width = pixel.style.height = `${size}px`;
    layer.append(pixel);
    return pixel;
  });
  gsap.to(pixels, {
    x: () => gsap.utils.random(-110, 110), y: () => gsap.utils.random(-90, 40), rotate: () => gsap.utils.random(-180, 180),
    opacity: 0, scale: .4, duration: () => gsap.utils.random(.6, 1), ease: "expo.out", onComplete: () => layer.remove(),
  });
}

/** Pixels that fly from an element to a target (the Library icon) after an install. */
export function flyPixels(from: Element | null, to: Element | null) {
  if (!from || !to || reducedMotion()) return;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "kx-burst";
  document.body.append(layer);
  const colours = ["#19e6b0", "#12c6ee", "#4c5cff", "#8e2df5"];
  const pixels = Array.from({ length: 10 }, (_, index) => {
    const pixel = document.createElement("span");
    pixel.style.left = `${start.left + start.width / 2}px`;
    pixel.style.top = `${start.top + start.height / 2}px`;
    pixel.style.background = colours[index % colours.length];
    pixel.style.width = pixel.style.height = `${5 + (index % 3) * 2}px`;
    layer.append(pixel);
    return pixel;
  });
  const dx = end.left + end.width / 2 - (start.left + start.width / 2);
  const dy = end.top + end.height / 2 - (start.top + start.height / 2);
  const timeline = gsap.timeline({ onComplete: () => layer.remove() });
  pixels.forEach((pixel, index) => {
    const lift = gsap.utils.random(-120, -40);
    timeline.to(pixel, { keyframes: [
      { x: dx * .35 + gsap.utils.random(-30, 30), y: lift, duration: .35, ease: "power2.out" },
      { x: dx, y: dy, scale: .5, duration: .5, ease: "power3.in" },
      { opacity: 0, duration: .12 },
    ] }, index * .035);
  });
  timeline.add(() => to.animate?.([{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.22,1,.36,1)" }), "-=.15");
}

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { PrismeLogo } from "./identity";

// The K drawn on a 7 × 9 pixel grid, plus three pixels escaping its arm like in the logo.
const map = ["XX...XX", "XX..XX.", "XX.XX..", "XXXX...", "XXX....", "XXXX...", "XX.XX..", "XX..XX.", "XX...XX"];
const cells = map.flatMap((row, y) => [...row].flatMap((cell, x) => cell === "X" ? [{ x, y }] : []))
  .concat([{ x: 7.4, y: -1.2 }, { x: 8.5, y: .1 }, { x: 8.9, y: -2.1 }]);
const colours = ["#b4f5a8", "#19e6b0", "#12c6ee", "#2a8cf5", "#4c5cff", "#8e2df5"];
const key = "kx-splash-day";

export const splashDue = () => !matchMedia("(prefers-reduced-motion: reduce)").matches
  && document.documentElement.dataset.motion !== "reduced" && localStorage.getItem(key) !== new Date().toDateString();

/** « Assemblage du K »: pixels fly in, lock into the K, which then glides to its place in the sidebar. */
export function Splash({ onDone, target }: { onDone: () => void; target: () => Element | null }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    localStorage.setItem(key, new Date().toDateString());
    const element = root.current;
    if (!element) return;
    const pixels = element.querySelectorAll<HTMLElement>(".kx-splash-pixel");
    const logo = element.querySelector<HTMLElement>(".kx-splash-logo")!;
    const grid = element.querySelector<HTMLElement>(".kx-splash-grid")!;
    const context = gsap.context(() => {
      const timeline = gsap.timeline({ onComplete: onDone });
      timeline.from(pixels, {
        x: () => gsap.utils.random(-innerWidth * .6, innerWidth * .6), y: () => gsap.utils.random(-innerHeight * .6, innerHeight * .6),
        rotate: () => gsap.utils.random(-260, 260), scale: () => gsap.utils.random(.2, 2.4), opacity: 0,
        duration: .9, ease: "expo.out", stagger: { each: .012, from: "random" },
      })
        .to(grid, { scale: 1.06, duration: .18, ease: "power2.out" }, "-=.15")
        .to(grid, { opacity: 0, scale: .9, filter: "blur(6px)", duration: .26, ease: "power2.in" })
        .fromTo(logo, { opacity: 0, scale: .7, filter: "blur(8px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: .32, ease: "back.out(2)" }, "<.05")
        .add(() => {
          const end = target()?.getBoundingClientRect();
          const start = logo.getBoundingClientRect();
          if (!end) return;
          gsap.to(logo, {
            x: end.left + end.width / 2 - (start.left + start.width / 2), y: end.top + end.height / 2 - (start.top + start.height / 2),
            scale: end.width / start.width, duration: .55, ease: "expo.inOut",
          });
        }, "+=.18")
        .to(element, { "--kx-splash-veil": 0, duration: .5, ease: "power2.inOut" }, "<")
        .to(element, { opacity: 0, duration: .2 }, ">-.05");
    }, element);
    const skip = () => { context.revert(); onDone(); };
    element.addEventListener("pointerdown", skip);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") skip(); };
    document.addEventListener("keydown", escape);
    return () => { context.revert(); element.removeEventListener("pointerdown", skip); document.removeEventListener("keydown", escape); };
  }, []);
  return <div ref={root} className="kx-splash" aria-hidden="true">
    <div className="kx-splash-grid">
      {cells.map((cell, index) => {
        const t = Math.min(.999, Math.max(0, (cell.x * .5 + cell.y * .7) / 10.5));
        return <span key={index} className="kx-splash-pixel" ref={(node) => {
          if (!node) return;
          node.style.left = `${cell.x * 18}px`;
          node.style.top = `${cell.y * 18}px`;
          node.style.background = colours[Math.floor(t * colours.length)];
        }} />;
      })}
    </div>
    <div className="kx-splash-logo"><PrismeLogo size={160} /></div>
  </div>;
}

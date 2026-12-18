import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { KMark, attachedPixels, kPixels } from "./KMark";

const key = "kx-intro-v1";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";

/** The intro plays once, on the first launch. With reduced motion it is skipped for good. */
export function introDue() {
  if (localStorage.getItem(key)) return false;
  if (reduced()) { localStorage.setItem(key, "skipped"); return false; }
  return true;
}

const copy = {
  fr: { tagline: "Le Store de vos agents IA", skip: "Passer l’introduction" },
  en: { tagline: "The Store for your AI agents", skip: "Skip the intro" },
};
// Centre of the arm's broken tip, in the K's 64-unit grid: every escaped pixel starts packed there.
const tip = { x: 36.4, y: 21.6 };

/**
 * First-launch intro: the K draws itself bar by bar, its arm fills with pixels, then the pixels come loose
 * and flow away to the upper right, as on the logo. The wordmark rises, and the K glides into the sidebar.
 * Any click or key fast-forwards it instead of cutting it.
 */
export function Intro({ locale, onDone, target }: { locale: "fr" | "en"; onDone: () => void; target: () => Element | null }) {
  const root = useRef<HTMLDivElement>(null);
  const t = copy[locale];
  useEffect(() => {
    localStorage.setItem(key, new Date().toISOString());
    const element = root.current;
    if (!element) return;
    const q = gsap.utils.selector(element);
    let timeline: gsap.core.Timeline | undefined;
    const context = gsap.context(() => {
      const mark = q(".kx-intro-mark")[0] as HTMLElement;
      const bars = ["stem", "leg", "arm"].map((name) => q(`.kx-k-${name}`)[0]);
      const pixels = q(".kx-k-px");
      const escaped = pixels.slice(attachedPixels);
      const attached = pixels.slice(0, attachedPixels);
      const trail = q(".kx-k-trail");
      const packed = (index: number) => {
        const [x, y, side] = kPixels[index + attachedPixels];
        return { x: tip.x - (x + side / 2) + (index % 2 ? 1.6 : -1.6), y: tip.y - (y + side / 2) + (index % 3 - 1) * 1.6 };
      };
      timeline = gsap.timeline({ onComplete: onDone });
      timeline
        .set(bars, { strokeDasharray: "1 1", strokeDashoffset: 1, opacity: 1 })
        .set(escaped, { x: (index) => packed(index).x, y: (index) => packed(index).y, scale: .2, opacity: 0, transformOrigin: "50% 50%" })
        .set(attached, { scale: .2, opacity: 0, transformOrigin: "50% 50%" })
        .fromTo(".kx-intro-glow", { opacity: 0, scale: .5 }, { opacity: 1, scale: 1, duration: 1.4, ease: "power2.out" }, 0)
        .to(bars[0], { strokeDashoffset: 0, duration: .8, ease: "expo.out" }, .15)
        .to(bars[1], { strokeDashoffset: 0, duration: .7, ease: "expo.out" }, .42)
        .to(bars[2], { strokeDashoffset: 0, duration: .5, ease: "power3.out" }, .6)
        // The tip fills in: every pixel is part of the arm for a moment.
        .to([...attached, ...escaped], { scale: 1, opacity: 1, duration: .28, ease: "back.out(2.2)", stagger: .018 }, .9)
        .addLabel("detach", 1.3)
        // The escaped pixels come loose one after the other and flow to their place; x and y use different
        // eases, so each one travels on a curve rather than a straight line.
        .to(escaped, { x: 0, duration: 1.15, ease: "power2.out", stagger: .07 }, "detach")
        .to(escaped, { y: 0, duration: 1.15, ease: "sine.inOut", stagger: .07 }, "detach")
        .fromTo(escaped, { rotation: -90 }, { rotation: 0, duration: 1.15, ease: "power3.out", stagger: .07 }, "detach")
        .to(attached, { scale: 1.14, duration: .18, ease: "power2.out", stagger: .04, yoyo: true, repeat: 1 }, "detach")
        .set(trail, { x: 0, y: 0, opacity: 0, transformOrigin: "50% 50%" }, 0);
      // Loose specks of the arm flow further out and fade: the "flow" behind the pixels that stay.
      trail.forEach((speck, index) => {
        const at = 1.4 + index * .065;
        const life = gsap.utils.random(1.1, 1.6);
        timeline!
          .to(speck, { x: gsap.utils.random(14, 34), y: gsap.utils.random(-30, -12), rotation: gsap.utils.random(-120, 160),
            scale: gsap.utils.random(.3, .7), duration: life, ease: "power1.out" }, at)
          .to(speck, { opacity: 1, duration: .14, ease: "none" }, at)
          .to(speck, { opacity: 0, duration: .5, ease: "power1.in" }, at + life - .5);
      });
      timeline
        .fromTo(q(".kx-intro-word span"), { y: 26, opacity: 0, filter: "blur(10px)" },
          { y: 0, opacity: 1, filter: "blur(0px)", duration: .75, ease: "expo.out", stagger: .032 }, 1.6)
        .fromTo(".kx-intro-tagline", { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: .6, ease: "power2.out" }, 2.05)
        .to([".kx-intro-word", ".kx-intro-tagline"], { y: -10, opacity: 0, filter: "blur(6px)", duration: .4, ease: "power2.in" }, 3.05)
        .add(() => {
          const end = target()?.getBoundingClientRect();
          const start = mark.getBoundingClientRect();
          if (!end || !end.width) return;
          gsap.to(mark, {
            x: end.left + end.width / 2 - (start.left + start.width / 2), y: end.top + end.height / 2 - (start.top + start.height / 2),
            scale: end.width / start.width, duration: .75, ease: "expo.inOut",
          });
        }, 3.1)
        .to(".kx-intro-glow", { opacity: 0, scale: 1.4, duration: .6, ease: "power2.in" }, 3.1)
        .to(element, { "--kx-intro-veil": 0, duration: .7, ease: "power2.inOut" }, 3.2)
        .to(element, { opacity: 0, duration: .22 }, 3.78);
    }, element);
    const fastForward = () => { if (timeline && timeline.timeScale() < 2) timeline.timeScale(5); };
    element.addEventListener("pointerdown", fastForward);
    document.addEventListener("keydown", fastForward);
    return () => { context.revert(); element.removeEventListener("pointerdown", fastForward); document.removeEventListener("keydown", fastForward); };
  }, []);
  return <div ref={root} className="kx-intro" aria-hidden="true">
    <div className="kx-intro-stage">
      <span className="kx-intro-glow" />
      <div className="kx-intro-mark"><KMark size={168} variant="intro" trail={10} /></div>
      <p className="kx-intro-word">{[..."kaya"].map((letter, index) => <span key={`a${index}`}>{letter}</span>)}<span className="kx-intro-x">X</span>{[..."studio"].map((letter, index) => <span key={`b${index}`}>{letter}</span>)}</p>
      <p className="kx-intro-tagline">{t.tagline}</p>
    </div>
    <span className="kx-intro-skip">{t.skip}</span>
  </div>;
}

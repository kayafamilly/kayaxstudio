import type { Transition } from "motion/react";

/** Durations in seconds, shared by Motion and GSAP (CSS mirrors them in tokens.css). */
export const duration = { instant: .09, fast: .16, base: .24, slow: .36, cinematic: .9 } as const;

export const ease = {
  out: [.22, 1, .36, 1] as const,
  in: [.4, 0, 1, 1] as const,
  inOut: [.65, 0, .35, 1] as const,
};

export const spring = {
  snappy: { type: "spring", stiffness: 500, damping: 32, mass: .8 } satisfies Transition,
  smooth: { type: "spring", visualDuration: .35, bounce: .12 } satisfies Transition,
  bouncy: { type: "spring", visualDuration: .5, bounce: .35 } satisfies Transition,
};

/** Cascade used for lists: 35 ms apart, never more than 8 items delayed. */
export const stagger = (index: number, step = .035) => Math.min(index, 8) * step;

export const rise = {
  initial: { opacity: 0, y: 14, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -8, filter: "blur(4px)" },
};

"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

export function MotionReveal({ children, className = "", delay = 0, direction = "up" }: { children: ReactNode; className?: string; delay?: number; direction?: "up" | "left" | "right" }) {
  const reduceMotion = useReducedMotion();
  const offset = direction === "left" ? { x: -20, y: 0 } : direction === "right" ? { x: 20, y: 0 } : { x: 0, y: 18 };

  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0.22, filter: "blur(3px)", ...offset }}
      whileInView={reduceMotion ? undefined : { opacity: 1, x: 0, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, amount: 0.16 }}
      transition={{ duration: 0.72, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function HeroTitle({ children, className = "" }: { children: string; className?: string }) {
  const reduceMotion = useReducedMotion();
  const words = children.split(" ");

  return (
    <motion.h1
      className={className}
      aria-label={children}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.055, delayChildren: reduceMotion ? 0 : 0.12 } },
      }}
    >
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="mr-[0.22em] inline-block overflow-hidden align-bottom last:mr-0" aria-hidden="true">
          <motion.span
            className="inline-block"
            variants={{
              hidden: reduceMotion ? { opacity: 1 } : { y: "0.32em", opacity: 0.22, filter: "blur(4px)" },
              visible: { y: 0, opacity: 1, filter: "blur(0px)", transition: { duration: 0.72, ease: [0.22, 1, 0.36, 1] } },
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </motion.h1>
  );
}

export function ImageReveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0.88, scale: 1.018 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

"use client";

import { motion, useReducedMotion } from "framer-motion";
import { MousePointer2 } from "lucide-react";
import styles from "./ProductBuildDemo.module.css";

type DemoCopy = {
  label: string;
  status: string;
  aria: string;
  canvas: string;
};

const duration = 7.2;
const loop = { duration, repeat: Number.POSITIVE_INFINITY, repeatDelay: 0.7, ease: "easeInOut" as const };

export function ProductBuildDemo({ copy }: { copy: DemoCopy }) {
  const reduceMotion = useReducedMotion();
  const animated = !reduceMotion;

  return (
    <div className={styles.frame} role="img" aria-label={copy.aria}>
      <div className={styles.toolbar}>
        <div className={styles.windowDots} aria-hidden="true"><span /><span /><span /></div>
        <span className={styles.toolbarLabel}>{copy.label}</span>
        <span className={styles.status}><i aria-hidden="true" />{copy.status}</span>
      </div>

      <div className={styles.canvas} aria-hidden="true">
        <motion.div
          className={styles.appShell}
          animate={animated ? { opacity: [0.2, 0.2, 1, 1, 1, 0.2], scale: [0.985, 0.985, 1, 1, 1, 0.985] } : undefined}
          transition={animated ? { ...loop, times: [0, 0.08, 0.18, 0.82, 0.94, 1] } : undefined}
        >
          <motion.div
            className={styles.sideRail}
            animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], scaleY: [0.2, 0.2, 1, 1, 1, 0.2] } : undefined}
            transition={animated ? { ...loop, times: [0, 0.1, 0.22, 0.82, 0.94, 1] } : undefined}
          >
            <span className={styles.brandMark} />
            <span /><span /><span />
          </motion.div>

          <div className={styles.interface}>
            <motion.div
              className={styles.topNav}
              animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], scaleX: [0.1, 0.1, 1, 1, 1, 0.1] } : undefined}
              transition={animated ? { ...loop, times: [0, 0.16, 0.28, 0.82, 0.94, 1] } : undefined}
            >
              <span /><span /><span />
            </motion.div>

            <div className={styles.productGrid}>
              <div className={styles.copyBlock}>
                <motion.span
                  className={styles.kicker}
                  animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], width: [0, 0, "38%", "38%", "38%", 0] } : undefined}
                  transition={animated ? { ...loop, times: [0, 0.24, 0.34, 0.82, 0.94, 1] } : undefined}
                />
                <motion.span
                  className={styles.heading}
                  animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], width: [0, 0, "88%", "88%", "88%", 0] } : undefined}
                  transition={animated ? { ...loop, times: [0, 0.29, 0.39, 0.82, 0.94, 1] } : undefined}
                />
                <motion.span
                  className={styles.headingShort}
                  animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], width: [0, 0, "62%", "62%", "62%", 0] } : undefined}
                  transition={animated ? { ...loop, times: [0, 0.32, 0.42, 0.82, 0.94, 1] } : undefined}
                />
                <motion.div
                  className={styles.copyLines}
                  animate={animated ? { opacity: [0, 0, 1, 1, 1, 0] } : undefined}
                  transition={animated ? { ...loop, times: [0, 0.36, 0.46, 0.82, 0.94, 1] } : undefined}
                ><span /><span /></motion.div>
                <motion.span
                  className={styles.action}
                  animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], scale: [0.82, 0.82, 1, 1, 1, 0.82] } : undefined}
                  transition={animated ? { ...loop, times: [0, 0.43, 0.52, 0.82, 0.94, 1] } : undefined}
                />
              </div>

              <motion.div
                className={styles.dataCard}
                animate={animated ? { opacity: [0, 0, 1, 1, 1, 0], scale: [0.9, 0.9, 1, 1, 1, 0.9] } : undefined}
                transition={animated ? { ...loop, times: [0, 0.47, 0.58, 0.82, 0.94, 1] } : undefined}
              >
                <div className={styles.cardHeader}><span /><i /></div>
                <div className={styles.chart}>
                  {[42, 68, 54, 88, 72].map((height, index) => (
                    <motion.span
                      key={height}
                      style={{ height: `${height}%` }}
                      animate={animated ? { scaleY: [0.1, 0.1, 1, 1, 1, 0.1] } : undefined}
                      transition={animated ? { ...loop, times: [0, 0.53 + index * 0.025, 0.63 + index * 0.025, 0.84, 0.94, 1] } : undefined}
                    />
                  ))}
                </div>
                <div className={styles.cardFooter}><span /><span /><span /></div>
              </motion.div>
            </div>
          </div>
        </motion.div>

        <motion.div
          className={styles.selection}
          animate={animated ? { opacity: [0, 0, 0, 1, 1, 0, 0], scale: [0.96, 0.96, 0.96, 1, 1, 1.015, 1.015] } : undefined}
          transition={animated ? { ...loop, times: [0, 0.52, 0.59, 0.65, 0.78, 0.86, 1] } : undefined}
        ><span /><span /><span /><span /></motion.div>

        {animated && (
          <>
            <motion.span
              className={styles.clickPulse}
              animate={{ left: ["82%", "82%", "31%", "31%", "71%", "71%", "46%", "46%", "82%"], top: ["78%", "78%", "29%", "29%", "57%", "57%", "76%", "76%", "78%"], opacity: [0, 0, 0, 0.8, 0, 0.8, 0, 0.7, 0], scale: [0.2, 0.2, 0.2, 1.8, 0.2, 1.8, 0.2, 1.8, 0.2] }}
              transition={{ ...loop, times: [0, 0.06, 0.22, 0.3, 0.38, 0.56, 0.64, 0.76, 1] }}
            />
            <motion.span
              className={styles.cursor}
              animate={{ left: ["82%", "82%", "31%", "31%", "71%", "71%", "46%", "46%", "82%"], top: ["78%", "78%", "29%", "29%", "57%", "57%", "76%", "76%", "78%"], opacity: [0, 1, 1, 1, 1, 1, 1, 0, 0] }}
              transition={{ ...loop, times: [0, 0.06, 0.22, 0.3, 0.46, 0.56, 0.7, 0.82, 1] }}
            ><MousePointer2 size={18} strokeWidth={2.2} /></motion.span>
          </>
        )}
      </div>

      <div className={styles.caption}><span>{copy.canvas}</span><i aria-hidden="true" /></div>
    </div>
  );
}

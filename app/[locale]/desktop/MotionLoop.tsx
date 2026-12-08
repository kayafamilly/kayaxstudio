"use client";

import { useEffect, useRef } from "react";
import styles from "./desktop.module.css";

export function MotionLoop({ media, label, featured, onLoop }: {
  media: string;
  label: string;
  featured?: boolean;
  onLoop?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const previousTime = useRef(0);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const syncPlayback = () => {
      if (visible && !document.hidden && !preference.matches) {
        void video.play().catch(() => { /* The poster stays visible when autoplay is unavailable. */ });
      } else {
        video.pause();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(video);
    // Some WebKit decoders pause while seeking back to the first frame of a loop.
    const resumeLoop = () => {
      if (video.paused && video.currentTime < 0.3) syncPlayback();
    };
    video.addEventListener("seeked", resumeLoop);
    video.addEventListener("pause", resumeLoop);
    preference.addEventListener("change", syncPlayback);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      observer.disconnect();
      video.removeEventListener("seeked", resumeLoop);
      video.removeEventListener("pause", resumeLoop);
      preference.removeEventListener("change", syncPlayback);
      document.removeEventListener("visibilitychange", syncPlayback);
      video.pause();
    };
  }, [media]);

  return <video ref={ref} className={styles.motionLoop} role="img" aria-label={label}
    width={featured ? 1120 : 960} height={featured ? 700 : 600}
    muted playsInline loop disablePictureInPicture disableRemotePlayback preload="none"
    {...(featured ? {} : { loading: "lazy" })}
    poster={`/desktop/demos/${media}.webp`} src={`/desktop/demos/${media}.mp4`}
    onTimeUpdate={onLoop && (event => {
      const time = event.currentTarget.currentTime;
      if (time < previousTime.current) onLoop();
      previousTime.current = time;
    })} />;
}


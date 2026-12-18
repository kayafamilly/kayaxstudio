"use client";

import { useId, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, SquareTerminal } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import type { Locale } from "@/lib/site";
import { copy, type DemoApp } from "./desktop-copy";
import { MotionLoop } from "./MotionLoop";
import styles from "./desktop.module.css";

export function DesktopDemos({ apps, locale, requestedDemo }: { apps: DemoApp[]; locale: Locale; requestedDemo?: string }) {
  const t = copy[locale];
  const id = useId();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const active = apps.findIndex(app => app.id === requestedDemo);
  const [index, setIndex] = useState(Math.max(0, active));
  const [rotate, setRotate] = useState(active < 0);
  const [hovered, setHovered] = useState(false);

  function select(next: number) {
    setRotate(false);
    setIndex((next + apps.length) % apps.length);
  }

  return <div className={styles.showcase} data-astryx-theme="neutral" data-theme="dark"
    aria-label={t.catalogLabel} role="region" aria-roledescription={locale === "fr" ? "carrousel" : "carousel"}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={event => {
      if (event.target.matches(":focus-visible")) setRotate(false);
    }}>
    <div className={styles.carouselControls}>
      <TabList role="tablist" value={apps[index].id} onChange={value => select(apps.findIndex(app => app.id === value))}
        size="lg" hasDivider aria-label={t.examples}>
        {apps.map(app => <Tab key={app.id} id={`${id}-tab-${app.id}`} value={app.id} label={app.name}
          panelId={`${id}-panel-${app.id}`}
          icon={app.cover && <Image src={app.cover} className={styles.tabCover} alt="" width={34} height={34} sizes="34px" />} />)}
      </TabList>
      {apps.length > 1 && <div className={styles.carouselArrows}>
        <Button label={t.previousApp} isIconOnly variant="ghost" size="md" icon={<ArrowLeft size={18} aria-hidden="true" />} onClick={() => select(index - 1)} />
        <Button label={t.nextApp} isIconOnly variant="ghost" size="md" icon={<ArrowRight size={18} aria-hidden="true" />} onClick={() => select(index + 1)} />
      </div>}
    </div>

    {apps.map((app, appIndex) => <section key={app.id} id={`${id}-panel-${app.id}`} role="tabpanel"
      aria-labelledby={`${id}-tab-${app.id}`} hidden={index !== appIndex}>
      {index === appIndex && <div className={styles.demoLayout} data-app={app.id}>
        <div className={styles.demoMedia}
          onTouchStart={event => {
            const point = event.touches[0];
            touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
          }}
          onTouchCancel={() => { touch.current = null; }}
          onTouchEnd={event => {
            const start = touch.current;
            touch.current = null;
            if (!start) return;
            const point = event.changedTouches[0];
            const dx = point.clientX - start.x;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(point.clientY - start.y) * 1.5) {
              select(index + (dx < 0 ? 1 : -1));
            }
          }}>
          {app.scene ? <MotionLoop media={app.scene === "oneforallvideo" ? app.scene : `${app.scene}-${locale}`}
            label={app.steps?.join(" · ") || app.name}
            onLoop={() => { if (rotate && !hovered) setIndex((index + 1) % apps.length); }} />
            : app.cover ? <Image src={app.cover} className={styles.demoCover} alt="" sizes="(max-width: 760px) 100vw, 60vw" />
            : <div className={styles.demoPlaceholder}><SquareTerminal size={36} aria-hidden="true" /></div>}
        </div>
        <div className={styles.demoText}>
          <p className={styles.appType}>{app.kind} · {app.category}</p>
          <h3 className="font-display">{app.name}</h3>
          <p>{app.description}</p>
          <dl className={styles.releaseInfo}>
            <div><dt>{t.publishedVersion}</dt><dd>{app.version}</dd></div>
            <div><dt>{t.minDesktop}</dt><dd>{app.minDesktop}</dd></div>
            <div><dt>{t.compatibility}</dt><dd>{app.platforms.join(" · ")}</dd></div>
          </dl>
          {app.access && <p className={styles.appAccess}>{app.access}</p>}
        </div>
      </div>}
    </section>)}

    <noscript>
      <ul className={styles.staticCatalog}>
        {apps.filter((_, appIndex) => appIndex !== index).map(app => <li key={app.id}>
          <strong>{app.name}</strong> · {app.version} · {app.platforms.join(" / ")}
          <p>{app.description}</p>
        </li>)}
      </ul>
    </noscript>
  </div>;
}

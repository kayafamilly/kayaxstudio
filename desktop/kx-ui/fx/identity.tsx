import { useId, type CSSProperties, type PointerEvent, type ReactNode } from "react";

/** Each agent's two-tone gradient (mirrors [data-agent] in tokens.css) and its emblem glyph. */
const agents: Record<string, { a: string; b: string; glyph: Glyph }> = {
  vibetest: { a: "#ffc24b", b: "#ff8a3d", glyph: "mic" },
  voiceme: { a: "#ff8ad8", b: "#9d5cff", glyph: "voice" },
  vibepdf: { a: "#2ee6a6", b: "#12c6ee", glyph: "files" },
  oneforallvideo: { a: "#ff7a59", b: "#ff3d6e", glyph: "film" },
};
const projectGlyphs: Record<string, Glyph> = {
  nomadrent: "home", shadow: "shadow", potentialai: "spark", vocalia: "voice", vibemobilestudio: "phone",
  gmailvibe: "mail", vibear: "cube", vibedetector: "scan", skydrop: "drop", domyfinance: "chart",
};

type Glyph = "mic" | "voice" | "files" | "film" | "cube" | "home" | "shadow" | "spark" | "phone" | "mail" | "scan" | "drop" | "chart";

/** Projects without a fixed identity get a hue from a ring of 10 steps of 36°, so they never clash. */
export function identity(id: string) {
  const known = agents[id];
  if (known) return known;
  const total = [...id].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7);
  const hue = Math.abs(total) % 10 * 36;
  return { a: `oklch(.82 .14 ${hue})`, b: `oklch(.64 .19 ${(hue + 38) % 360})`, glyph: projectGlyphs[id] ?? "cube" };
}

/** Inline accent variables for any element showing this app (CSSOM, so it stays within the Store CSP). */
export function accentStyle(id: string): CSSProperties {
  const { a, b } = identity(id);
  return { "--kx-accent-1": a, "--kx-accent-2": b } as CSSProperties;
}

const glyphs: Record<Glyph, ReactNode> = {
  mic: <><rect x="18.5" y="9" width="11" height="19" rx="5.5" /><path d="M13 23.5a11 11 0 0 0 22 0M24 34.5V39M19 39h10" /><path d="M38.5 17q2.5 3.5 0 7M10 17q-2.5 3.5 0 7" opacity=".7" /></>,
  voice: <><circle cx="24" cy="24" r="4" /><path d="M16 17a10 10 0 0 0 0 14M32 17a10 10 0 0 1 0 14" /><path d="M11 12a17 17 0 0 0 0 24M37 12a17 17 0 0 1 0 24" opacity=".6" /></>,
  files: <><path d="M15 13.5h12l7 7V37a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V15.5a2 2 0 0 1 2-2z" /><path d="M27 13.5v7h7M18 27h11M18 32h7" /><rect x="35" y="7" width="3.5" height="3.5" rx=".8" /><rect x="39.5" y="11.5" width="2.5" height="2.5" rx=".6" /></>,
  film: <><rect x="8" y="12" width="32" height="24" rx="6" /><path d="M21 19.5 29.5 24 21 28.5z" /><path d="M13 12v-3M19 12v-3M25 12v-3M31 12v-3M37 12v-3" opacity=".6" /></>,
  cube: <><path d="M24 8.5 37.5 16v16L24 39.5 10.5 32V16z" /><path d="M10.5 16 24 23.5 37.5 16M24 23.5v16" /></>,
  home: <><path d="M10 22 24 11l14 11" /><path d="M14 19v17h20V19" /><path d="M21 36v-8h6v8" /></>,
  shadow: <><circle cx="21" cy="22" r="9" /><path d="M27 15a9 9 0 0 1 0 14" opacity=".6" transform="translate(4 1)" /><path d="M12 38h24" opacity=".6" /></>,
  spark: <><path d="M24 9v8M24 31v8M9 24h8M31 24h8" /><path d="M24 17l2.5 4.5L31 24l-4.5 2.5L24 31l-2.5-4.5L17 24l4.5-2.5z" /></>,
  phone: <><rect x="16" y="8" width="16" height="32" rx="4" /><path d="M22 35h4" /></>,
  mail: <><rect x="9" y="13" width="30" height="22" rx="4" /><path d="m10 15 14 11 14-11" /></>,
  scan: <><path d="M10 17v-4a3 3 0 0 1 3-3h4M31 10h4a3 3 0 0 1 3 3v4M38 31v4a3 3 0 0 1-3 3h-4M17 38h-4a3 3 0 0 1-3-3v-4" /><path d="M14 24h20" /></>,
  drop: <><path d="M24 9c6 8 10 13.5 10 18.5a10 10 0 0 1-20 0C14 22.5 18 17 24 9z" /><path d="M20 28a4 4 0 0 0 4 4" opacity=".7" /></>,
  chart: <><path d="M11 37h26" /><path d="M15 31v-6M22 31V17M29 31v-9M36 31V12" /></>,
};

export type EmblemState = "idle" | "busy" | "ready" | "sleep";

/** Glass tile with the agent's glyph drawn in its gradient. `state` drives a ring (busy) or a dimmed look (sleep). */
export function AgentEmblem({ id, size = 48, state = "idle", className = "" }: { id: string; size?: number; state?: EmblemState; className?: string }) {
  const { a, b, glyph } = identity(id);
  const gradient = `kx-e-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return <span className={`kx-emblem ${className}`} data-state={state} style={{ width: size, height: size }} aria-hidden="true">
    <svg viewBox="0 0 48 48" width={size} height={size}>
      <defs>
        <linearGradient id={gradient} x1="6" y1="4" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <rect className="kx-emblem-tile" x="1" y="1" width="46" height="46" rx="14" fill={`url(#${gradient})`} />
      <rect className="kx-emblem-edge" x="1.5" y="1.5" width="45" height="45" rx="13.5" fill="none" stroke={`url(#${gradient})`} />
      <g className="kx-emblem-glyph" fill="none" stroke={`url(#${gradient})`} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">{glyphs[glyph]}</g>
    </svg>
    {state === "busy" && <span className="kx-emblem-orbit" />}
  </span>;
}

/** Generative cover: a mesh of the agent's two colours, a pixel grid and its emblem. Replaces the comics artwork. */
export function AgentCover({ id, size = 72, children, className = "" }: { id: string; size?: number; children?: ReactNode; className?: string }) {
  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || document.documentElement.dataset.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--art-x", `${((event.clientX - box.left) / box.width - .5) * 12}px`);
    event.currentTarget.style.setProperty("--art-y", `${((event.clientY - box.top) / box.height - .5) * 8}px`);
  }
  return <div className={`cover kx-cover ${className}`} style={accentStyle(id)} aria-hidden="true" onPointerMove={move}
    onPointerLeave={(event) => {
      event.currentTarget.style.removeProperty("--art-x");
      event.currentTarget.style.removeProperty("--art-y");
    }}>
    <span className="kx-cover-mesh" />
    <span className="kx-cover-grid" />
    <AgentEmblem id={id} size={size} className="kx-cover-emblem" />
    {children}
  </div>;
}

/** The K logo redrawn as a vector: gradient legs and the pixels escaping its arm. */
export function PrismeLogo({ size = 32, animated = false, className = "" }: { size?: number; animated?: boolean; className?: string }) {
  const gradient = `kx-k-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return <svg className={`kx-logo ${className}`} data-animated={animated || undefined} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id={gradient} x1="12" y1="8" x2="54" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#b4f5a8" /><stop offset=".28" stopColor="#19e6b0" /><stop offset=".52" stopColor="#12c6ee" />
        <stop offset=".76" stopColor="#4c5cff" /><stop offset="1" stopColor="#8e2df5" />
      </linearGradient>
    </defs>
    <g fill={`url(#${gradient})`}>
      <rect x="13" y="13" width="11" height="40" rx="5.5" />
      <path d="M18.6 34.5a5.5 5.5 0 0 1 7.6-1.6l23.3 15.3a5.5 5.5 0 1 1-6 9.2L20.2 42.1a5.5 5.5 0 0 1-1.6-7.6z" transform="rotate(10 30 45)" />
      <path d="M19.6 36.8a5.5 5.5 0 0 1 .4-7.8l13.6-12.2 7.4 8.2-13.6 12.2a5.5 5.5 0 0 1-7.8-.4z" />
      <g className="kx-logo-pixels">
        <rect x="36" y="15" width="5" height="5" rx="1" /><rect x="42.5" y="10" width="4" height="4" rx=".9" />
        <rect x="41" y="18" width="3.6" height="3.6" rx=".8" /><rect x="47.5" y="14.5" width="3.4" height="3.4" rx=".8" />
        <rect x="49" y="6" width="3.2" height="3.2" rx=".7" /><rect x="45" y="22.5" width="3" height="3" rx=".7" />
      </g>
    </g>
  </svg>;
}

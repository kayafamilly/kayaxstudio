"use client";

import { useId, useState } from "react";
import { motion } from "motion/react";

/** Smooth area chart with a hover readout. Values are plotted left to right. */
export function AreaChart({ points, height = 150, colors = ["var(--space-a)", "var(--space-b)"], unit = "" }: {
  points: Array<{ label: string; value: number }>;
  height?: number;
  colors?: [string, string];
  unit?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const width = 600;
  const pad = 6;
  const max = Math.max(1, ...points.map((p) => p.value));
  const x = (i: number) => pad + (i * (width - pad * 2)) / Math.max(1, points.length - 1);
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2 - 14);
  const coords = points.map((p, i) => [x(i), y(p.value)] as const);
  const line = coords.reduce((d, [cx, cy], i) => {
    if (i === 0) return `M${cx},${cy}`;
    const [px, py] = coords[i - 1];
    const mx = (px + cx) / 2;
    return `${d} C${mx},${py} ${mx},${cy} ${cx},${cy}`;
  }, "");
  const area = `${line} L${x(points.length - 1)},${height} L${x(0)},${height} Z`;
  const active = hover !== null ? points[hover] : points[points.length - 1];

  return (
    <div style={{ position: "relative" }}>
      <div className="row" style={{ alignItems: "baseline", marginBottom: 6 }}>
        <span className="big-number" style={{ fontSize: 34 }}>{active?.value.toLocaleString("fr-FR") ?? 0}{unit}</span>
        <span className="muted mono" style={{ fontSize: 12 }}>{active?.label}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = (e.clientX - rect.left) / rect.width;
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
        }}>
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={colors[0]} stopOpacity="0.45" />
            <stop offset="1" stopColor={colors[1]} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`stroke-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={colors[0]} />
            <stop offset="1" stopColor={colors[1]} />
          </linearGradient>
        </defs>
        <motion.path d={area} fill={`url(#fill-${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9 }} />
        <motion.path d={line} fill="none" stroke={`url(#stroke-${id})`} strokeWidth={2.4} strokeLinecap="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
        {hover !== null && coords[hover] && (
          <g>
            <line x1={coords[hover][0]} x2={coords[hover][0]} y1={0} y2={height} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            <circle cx={coords[hover][0]} cy={coords[hover][1]} r={4} fill="var(--card-solid)" stroke={colors[0]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>
    </div>
  );
}

/** Concentric progress rings, one per series, animated on mount. */
export function Rings({ rings, size = 150 }: { rings: Array<{ label: string; value: number; colors: readonly [string, string] }>; size?: number }) {
  const id = useId().replace(/:/g, "");
  const stroke = 12;
  const gap = 5;
  return (
    <div className="row" style={{ gap: 20, alignItems: "center" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none", transform: "rotate(-90deg)" }}>
        <defs>
          {rings.map((r, i) => (
            <linearGradient key={i} id={`ring-${id}-${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={r.colors[0]} /><stop offset="1" stopColor={r.colors[1]} />
            </linearGradient>
          ))}
        </defs>
        {rings.map((r, i) => {
          const radius = size / 2 - stroke / 2 - i * (stroke + gap);
          const circumference = 2 * Math.PI * radius;
          const value = Math.max(0, Math.min(100, r.value));
          return (
            <g key={i}>
              <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--elev-strong)" strokeWidth={stroke} />
              <motion.circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={`url(#ring-${id}-${i})`} strokeWidth={stroke} strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: circumference * (1 - value / 100) }}
                transition={{ duration: 1.3, delay: 0.15 * i, ease: [0.22, 1, 0.36, 1] }} />
            </g>
          );
        })}
      </svg>
      <div className="stack" style={{ gap: 8, minWidth: 0 }}>
        {rings.map((r) => (
          <div key={r.label} style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 8 }}>
              <span className="space-dot" style={{ background: `linear-gradient(135deg, ${r.colors[0]}, ${r.colors[1]})`, width: 10, height: 10 }} />
              <span className="mono" style={{ fontWeight: 600 }}>{Math.round(r.value)}%</span>
            </div>
            <div className="muted" style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars with gradient fills. */
export function Bars({ items }: { items: Array<{ label: string; value: number; colors: readonly [string, string]; hint?: string }> }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="stack" style={{ gap: 9 }}>
      {items.map((item, index) => (
        <div key={item.label}>
          <div className="row" style={{ fontSize: 12.5, marginBottom: 4 }}>
            <span style={{ fontWeight: 600 }}>{item.label}</span>
            <span className="spacer" />
            <span className="mono muted">{item.hint ?? item.value}</span>
          </div>
          <div className="progress" style={{ height: 7 }}>
            <motion.i style={{ background: `linear-gradient(90deg, ${item.colors[0]}, ${item.colors[1]})` }}
              initial={{ width: 0 }} animate={{ width: `${(item.value / max) * 100}%` }}
              transition={{ duration: 1, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** GitHub-style activity heatmap (columns are weeks, rows are weekdays). */
export function Heatmap({ days }: { days: Array<{ day: string; value: number }> }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  return (
    <div className="heat" role="img" aria-label="Tâches terminées par jour">
      {days.map((d) => (
        <i key={d.day} title={`${d.day} · ${d.value} tâche(s)`}
          style={d.value ? { background: `color-mix(in oklab, var(--space-a) ${25 + (d.value / max) * 75}%, var(--space-b))`, opacity: 0.35 + (d.value / max) * 0.65 } : undefined} />
      ))}
    </div>
  );
}

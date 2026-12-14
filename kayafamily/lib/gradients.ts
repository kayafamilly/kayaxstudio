export const GRADIENTS = {
  aurora: ["#7c5cff", "#22d3ee"],
  cobalt: ["#4c5cff", "#a855f7"],
  coral: ["#ff6b6b", "#e0409b"],
  indigo: ["#4f46e5", "#06b6d4"],
  lime: ["#a3e635", "#10b981"],
  amber: ["#f59e0b", "#f97316"],
  rose: ["#f472b6", "#fdba74"],
  graphite: ["#64748b", "#4c5cff"],
  turquoise: ["#14b8a6", "#38bdf8"],
  sand: ["#d6b98c", "#eab308"],
} as const;

export type GradientName = keyof typeof GRADIENTS;

export function gradientOf(name: string | null | undefined): readonly [string, string] {
  return GRADIENTS[(name ?? "cobalt") as GradientName] ?? GRADIENTS.cobalt;
}

export function gradientCss(name: string | null | undefined, angle = 135) {
  const [a, b] = gradientOf(name);
  return `linear-gradient(${angle}deg, ${a}, ${b})`;
}

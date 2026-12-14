export const TIME_ZONE = "Europe/Paris";

/** YYYY-MM-DD in Europe/Paris. */
export function todayIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function nowParis(now = new Date()) {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: TIME_ZONE, weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(now);
  return parts;
}

export function addDaysIso(day: string, days: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function currentQuarter(now = new Date()) {
  const [y, m] = todayIso(now).split("-").map(Number);
  return `${y}-T${Math.floor((m - 1) / 3) + 1}`;
}

export function startOfWeekIso(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDaysIso(day, -dow);
}

const DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function formatDay(day: string, long = false) {
  return (long ? LONG : DAY).format(new Date(`${day}T12:00:00Z`));
}

export function relativeDue(due: string | null, today = todayIso()) {
  if (!due) return null;
  if (due < today) return { label: due === addDaysIso(today, -1) ? "Hier" : formatDay(due), tone: "late" as const };
  if (due === today) return { label: "Aujourd'hui", tone: "today" as const };
  if (due === addDaysIso(today, 1)) return { label: "Demain", tone: "soon" as const };
  return { label: formatDay(due), tone: "later" as const };
}

export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 5) return "Bonne nuit";
  if (hour < 12) return "Bonjour";
  if (hour < 18) return "Bon après-midi";
  return "Bonsoir";
}

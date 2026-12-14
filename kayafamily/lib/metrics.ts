import Database from "better-sqlite3";
import { existsSync } from "node:fs";
import { addDaysIso, todayIso } from "./dates";

declare global {
  var __kayafamilyAnalytics: Database.Database | null | undefined;
}

/** kayaxstudio.com analytics, opened read-only. Absent locally: the charts show an empty state. */
function analytics() {
  if (globalThis.__kayafamilyAnalytics !== undefined) return globalThis.__kayafamilyAnalytics;
  const file = process.env.KAYAFAMILY_ANALYTICS_DB_PATH;
  globalThis.__kayafamilyAnalytics = file && existsSync(file) ? new Database(file, { readonly: true, fileMustExist: true }) : null;
  return globalThis.__kayafamilyAnalytics;
}

export function analyticsAvailable() {
  return analytics() !== null;
}

/** Unique visitors per day for the last `days` days, zero-filled. */
export function audienceSeries(days = 90): Array<{ day: string; visitors: number }> {
  const end = todayIso();
  const start = addDaysIso(end, -(days - 1));
  const db = analytics();
  const rows = db
    ? (db.prepare("SELECT day, COUNT(*) AS n FROM audience_days WHERE day >= ? GROUP BY day").all(start) as Array<{ day: string; n: number }>)
    : [];
  const byDay = new Map(rows.map((r) => [r.day, r.n]));
  return Array.from({ length: days }, (_, i) => {
    const day = addDaysIso(start, i);
    return { day, visitors: byDay.get(day) ?? 0 };
  });
}

/** Authenticated actions per Labs app over the last `days` days. */
export function labsActivity(days = 30): Array<{ app: string; actions: number }> {
  const db = analytics();
  if (!db) return [];
  const since = Date.now() - days * 86400000;
  return db.prepare("SELECT app, COUNT(*) AS actions FROM activity WHERE at >= ? GROUP BY app ORDER BY actions DESC").all(since) as Array<{ app: string; actions: number }>;
}

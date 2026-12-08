import "server-only";
import { accountDb } from "./account-db";

// Counts the AI requests made with each user's own key, so Settings can show a simple meter.
export const usageApps = ["vibetest", "vibepdf", "oneforallvideo"] as const;
export type UsageApp = typeof usageApps[number];

const today = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);

export function recordAiUsage(userId: string, app: UsageApp, provider = "google"): void {
  try {
    accountDb().prepare(`INSERT INTO ai_usage (user_id, provider, app, day, requests) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT(user_id, provider, app, day) DO UPDATE SET requests = requests + 1`).run(userId, provider, app, today());
  } catch {
    // A meter must never block the request it counts.
  }
}

export function aiUsage(userId: string, provider = "google") {
  const day = today();
  const month = day.slice(0, 7);
  const rows = accountDb().prepare("SELECT app, day, requests FROM ai_usage WHERE user_id = ? AND provider = ? AND day >= ?")
    .all(userId, provider, `${month}-01`) as { app: UsageApp; day: string; requests: number }[];
  const byApp = Object.fromEntries(usageApps.map((app) => [app, 0])) as Record<UsageApp, number>;
  let todayCount = 0;
  let monthCount = 0;
  for (const row of rows) {
    monthCount += row.requests;
    if (row.day === day) todayCount += row.requests;
    if (Object.hasOwn(byApp, row.app)) byApp[row.app] += row.requests;
  }
  return { today: todayCount, month: monthCount, byApp };
}

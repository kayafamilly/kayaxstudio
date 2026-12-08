import "server-only";
import { accountDb } from "./account-db";

// One free trial per computer: the device hash survives new accounts, so recreating an account starts nothing.
export const STORE_TRIAL_DAYS = 3;
const DAY = 86_400_000;
export const storePlans = {
  monthly: { amountCents: 1000, currency: "eur", interval: "month" },
  yearly: { amountCents: 10000, currency: "eur", interval: "year" },
} as const;
export type StorePlan = keyof typeof storePlans;

export type StoreAccess =
  | { status: "subscribed"; plan: StorePlan; endsAt: number }
  | { status: "trial"; endsAt: number; daysLeft: number }
  | { status: "expired"; endsAt: number | null };

type TrialRow = { ends_at: number };
type SubscriptionRow = { plan: StorePlan; status: string; current_period_end: number };

function activeSubscription(userId: string | null): SubscriptionRow | null {
  if (!userId) return null;
  const row = accountDb().prepare("SELECT plan, status, current_period_end FROM store_subscription WHERE user_id = ?")
    .get(userId) as SubscriptionRow | undefined;
  return row && (row.status === "active" || row.status === "trialing") && row.current_period_end > Date.now() ? row : null;
}

function deviceTrial(device: string, userId: string | null, start: boolean): TrialRow | null {
  const db = accountDb();
  if (start) {
    const now = Date.now();
    db.prepare("INSERT OR IGNORE INTO store_trial (device_hash, user_id, started_at, ends_at) VALUES (?, ?, ?, ?)")
      .run(device, userId, now, now + STORE_TRIAL_DAYS * DAY);
    if (userId) db.prepare("UPDATE store_trial SET user_id = ? WHERE device_hash = ? AND user_id IS NULL").run(userId, device);
  }
  return (db.prepare("SELECT ends_at FROM store_trial WHERE device_hash = ?").get(device) as TrialRow | undefined) ?? null;
}

/** Reads the Store right of a computer and, on its first visit, starts its 3-day trial. */
export function storeAccess(device: string, userId: string | null, start = true): StoreAccess {
  const subscription = activeSubscription(userId);
  if (subscription) return { status: "subscribed", plan: subscription.plan, endsAt: subscription.current_period_end };
  const trial = deviceTrial(device, userId, start);
  if (trial && trial.ends_at > Date.now()) {
    return { status: "trial", endsAt: trial.ends_at, daysLeft: Math.max(1, Math.ceil((trial.ends_at - Date.now()) / DAY)) };
  }
  return { status: "expired", endsAt: trial?.ends_at ?? null };
}

export function assertStoreAccess(device: string | null, userId: string | null): void {
  if (device && storeAccess(device, userId).status === "expired") throw new Error("SUBSCRIPTION_REQUIRED");
}

/** Called by the payment webhook once Stripe is connected. */
export function saveSubscription(userId: string, plan: StorePlan, status: string, currentPeriodEnd: number,
  stripeCustomerId: string | null, stripeSubscriptionId: string | null): void {
  accountDb().prepare(`INSERT INTO store_subscription (user_id, plan, status, current_period_end, stripe_customer_id, stripe_subscription_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, status = excluded.status, current_period_end = excluded.current_period_end,
      stripe_customer_id = COALESCE(excluded.stripe_customer_id, stripe_customer_id),
      stripe_subscription_id = COALESCE(excluded.stripe_subscription_id, stripe_subscription_id), updated_at = excluded.updated_at`)
    .run(userId, plan, status, currentPeriodEnd, stripeCustomerId, stripeSubscriptionId, Date.now());
}

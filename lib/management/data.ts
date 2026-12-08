import Database from "better-sqlite3";
import path from "node:path";
import { existsSync } from "node:fs";
import { analyticsDb, apps, parisDay } from "./analytics";

function dateBoundary(day: string) {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const zone = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Paris",
    timeZoneName: "longOffset",
  })
    .formatToParts(utc)
    .find((p) => p.type === "timeZoneName")!.value;
  const match = zone.match(/GMT([+-])(\d{2}):(\d{2})/);
  return (
    utc -
    (match
      ? (match[1] === "+" ? 1 : -1) *
        (Number(match[2]) * 60 + Number(match[3])) *
        60000
      : 0)
  );
}
export function period(query: URLSearchParams) {
  const today = parisDay();
  const from =
    query.get("from") ||
    new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10);
  const to = query.get("to") || today;
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value);
  if (
    !valid(from) ||
    !valid(to) ||
    from > to ||
    to > today ||
    Date.parse(to) - Date.parse(from) > 365 * 86400000
  )
    throw new Error("INVALID_PERIOD");
  const following = new Date(Date.parse(to) + 86400000)
    .toISOString()
    .slice(0, 10);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  return {
    from,
    to,
    start: dateBoundary(from),
    end: dateBoundary(following),
    previousFrom: new Date(Date.parse(from) - days * 86400000)
      .toISOString()
      .slice(0, 10),
    previousTo: new Date(Date.parse(from) - 86400000)
      .toISOString()
      .slice(0, 10),
  };
}
export const activityLabels: Record<string, string> = {
  account_created: "Compte créé",
  login: "Connexion",
  key_saved: "IA configurée",
  key_removed: "Clé retirée",
  like_changed: "Like modifié",
  review_published: "Avis envoyé",
  review_removed: "Avis retiré",
  preparation_ready: "Préparation terminée",
  session_authorized: "Démarrage autorisé",
  session_connected: "Session connectée",
  session_ended: "Session terminée",
  report_created: "Bilan produit",
  app_error: "Erreur rencontrée",
  quota_blocked: "Quota atteint",
  access_blocked: "Compte ou IA à configurer",
};
const userTime =
  "CASE WHEN typeof(u.createdAt)='integer' THEN u.createdAt ELSE CAST(strftime('%s',u.createdAt) AS INTEGER)*1000 END";
type CountRow = { count: number };
function openSource(name: "accounts" | "public-reviews") {
  const base = path.dirname(
    process.env.VIBETEST_DB_PATH ||
      path.join(process.cwd(), ".data", "vibetest.sqlite"),
  );
  const filename =
    name === "accounts"
      ? process.env.KAYAX_ACCOUNT_DB_PATH || path.join(base, "accounts.sqlite")
      : process.env.PUBLIC_REVIEWS_DB_PATH ||
        path.join(base, "public-reviews.sqlite");
  if (!existsSync(filename)) return null;
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  db.pragma("query_only = ON");
  db.pragma("busy_timeout = 250");
  return db;
}
export function managementData(query: URLSearchParams) {
  const dates = period(query),
    db = analyticsDb();
  const trackingStartedAt = Number(
    (
      db.prepare("SELECT value FROM meta WHERE key='started_at'").get() as {
        value: string;
      }
    ).value,
  );
  const retainedFrom = parisDay(Date.now() - 365 * 86400000);
  const complete =
    dates.start >= trackingStartedAt && dates.from >= retainedFrom;
  const rows = db
    .prepare(
      "SELECT kind,dimension,sum(count) AS count FROM counters WHERE day BETWEEN ? AND ? GROUP BY kind,dimension",
    )
    .all(dates.from, dates.to) as {
    kind: string;
    dimension: string;
    count: number;
  }[];
  const count = (kind: string, dimension?: string) =>
    rows
      .filter(
        (r) =>
          r.kind === kind &&
          (dimension === undefined || r.dimension === dimension),
      )
      .reduce((n, r) => n + r.count, 0);
  const list = (kind: string) =>
    rows
      .filter((r) => r.kind === kind)
      .sort((a, b) => b.count - a.count)
      .map((r) => ({ label: r.dimension, count: r.count }));
  const unique = (from: string, to: string) =>
    (
      db
        .prepare(
          "SELECT count(DISTINCT visitor) AS count FROM audience_days WHERE day BETWEEN ? AND ?",
        )
        .get(from, to) as CountRow
    ).count;
  const measuredTrend = db
    .prepare(
      "SELECT day,sum(count) AS count FROM counters WHERE kind='page_view' AND day BETWEEN ? AND ? GROUP BY day ORDER BY day",
    )
    .all(dates.from, dates.to) as { day: string; count: number }[];
  const trend: { day: string; count: number }[] = [];
  if (measuredTrend.length) {
    const first = [dates.from, parisDay(trackingStartedAt), retainedFrom]
      .sort()
      .at(-1)!;
    for (
      let at = Date.parse(first);
      at <= Date.parse(dates.to);
      at += 86400000
    ) {
      const day = new Date(at).toISOString().slice(0, 10);
      trend.push({
        day,
        count: measuredTrend.find((row) => row.day === day)?.count || 0,
      });
    }
  }
  const comparison =
    dateBoundary(dates.previousFrom) >= trackingStartedAt &&
    dates.previousFrom >= retainedFrom
      ? {
          visitors: unique(dates.previousFrom, dates.previousTo),
          views: (
            db
              .prepare(
                "SELECT coalesce(sum(count),0) AS count FROM counters WHERE kind='page_view' AND day BETWEEN ? AND ?",
              )
              .get(dates.previousFrom, dates.previousTo) as CountRow
          ).count,
        }
      : null;
  let accounts: Database.Database | null = null,
    reviews: Database.Database | null = null;
  const unavailable: string[] = [];
  try {
    try {
      accounts = openSource("accounts");
    } catch {
      /* Source status below. */
    }
    try {
      reviews = openSource("public-reviews");
    } catch {
      /* Source status below. */
    }
    if (!accounts) unavailable.push("Comptes");
    if (!reviews) unavailable.push("Avis");
    const accountStats = accounts
      ? {
          total: (
            accounts
              .prepare("SELECT count(*) AS count FROM user")
              .get() as CountRow
          ).count,
          new: (
            accounts
              .prepare(
                `SELECT count(*) AS count FROM user u WHERE ${userTime}>=? AND ${userTime}<?`,
              )
              .get(dates.start, dates.end) as CountRow
          ).count,
          verified: (
            accounts
              .prepare(
                "SELECT count(*) AS count FROM user WHERE emailVerified=1",
              )
              .get() as CountRow
          ).count,
          configured: (
            accounts
              .prepare(
                "SELECT count(*) AS count FROM user u JOIN labs_account l ON l.user_id=u.id WHERE l.gemini_key IS NOT NULL",
              )
              .get() as CountRow
          ).count,
          newsletter: (
            accounts
              .prepare(
                "SELECT count(*) AS count FROM user WHERE newsletterConsent=1",
              )
              .get() as CountRow
          ).count,
          acquisition: accounts
            .prepare(
              "SELECT acquisitionSource AS label,count(*) AS count FROM user GROUP BY acquisitionSource",
            )
            .all(),
        }
      : null;
    const likes = accounts
      ?.prepare("SELECT app,count(*) AS count FROM labs_like GROUP BY app")
      .all() as { app: string; count: number }[] | undefined;
    const publicReviews = reviews
      ?.prepare("SELECT app,count(*) AS count FROM public_reviews GROUP BY app")
      .all() as { app: string; count: number }[] | undefined;
    const labs = apps.map((app) => ({
      app,
      available:
        app === "VibeTest" ||
        (app === "GmailVibe" &&
          process.env.GMAILVIBE_PUBLIC_ENABLED === "true"),
      openings: count("app_open", app),
      reviewsOpened: count("reviews_open", app),
      externalClicks: count("external_click", app),
      authorized: count("session_authorized", app),
      connected: count("session_connected", app),
      ended: count("session_ended", app),
      reports: count("report_created", app),
      errors: count("app_error", app),
      quotas: count("quota_blocked", app),
      accessBlocked: count("access_blocked", app),
      likes: accounts ? likes?.find((r) => r.app === app)?.count || 0 : null,
      reviews: reviews
        ? publicReviews?.find((r) => r.app === app)?.count || 0
        : null,
    }));
    const view = query.get("view") || "overview";
    let users: unknown = null,
      detail: unknown = null;
    if (view === "users" && accounts) {
      const search = (query.get("search") || "").trim().slice(0, 100),
        escaped = `%${search.replace(/[\\%_]/g, "\\$&")}%`,
        page = Math.min(100000, Math.max(1, Number(query.get("page")) || 1));
      const filter =
        "WHERE u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\'";
      const total = (
        accounts
          .prepare(`SELECT count(*) AS count FROM user u ${filter}`)
          .get(escaped, escaped) as CountRow
      ).count;
      const entries = accounts
        .prepare(
          `SELECT u.id,u.name,u.email,u.emailVerified,u.acquisitionSource,u.newsletterConsent,${userTime} AS createdAt,coalesce(l.trial_used,0) AS trialUsed,CASE WHEN l.gemini_key IS NOT NULL THEN 1 ELSE 0 END AS configured FROM user u LEFT JOIN labs_account l ON l.user_id=u.id ${filter} ORDER BY ${userTime} DESC LIMIT 20 OFFSET ?`,
        )
        .all(escaped, escaped, (Math.floor(page) - 1) * 20);
      users = { total, page: Math.floor(page), entries };
      const id = query.get("userId");
      if (id && id.length <= 200) {
        const user = accounts
          .prepare(
            `SELECT u.id,u.name,u.email,u.emailVerified,u.acquisitionSource,u.newsletterConsent,${userTime} AS createdAt,coalesce(l.trial_used,0) AS trialUsed,CASE WHEN l.gemini_key IS NOT NULL THEN 1 ELSE 0 END AS configured FROM user u LEFT JOIN labs_account l ON l.user_id=u.id WHERE u.id=?`,
          )
          .get(id);
        if (user)
          detail = {
            user,
            likes: accounts
              .prepare(
                "SELECT app,created_at AS at FROM labs_like WHERE identity_kind='user' AND identity_id=? ORDER BY created_at DESC",
              )
              .all(id),
            reviews:
              reviews
                ?.prepare(
                  "SELECT app,quote,created_at AS at FROM public_reviews WHERE user_id=? ORDER BY created_at DESC",
                )
                .all(id) || [],
            activity: db
              .prepare(
                "SELECT at,kind,app FROM activity WHERE user_id=? AND at>=? AND at<? ORDER BY at DESC LIMIT 100",
              )
              .all(id, dates.start, dates.end),
            labels: activityLabels,
          };
      }
    }
    const top = list("page_view")[0],
      connected = count("session_connected"),
      quota = count("quota_blocked");
    const insights = [
      top
        ? `${top.label} est la page la plus consultée : ${top.count} vues sur la période.`
        : "Pas encore de visites mesurées sur cette période.",
      connected
        ? `${connected} session${connected > 1 ? "s" : ""} réellement connectée${connected > 1 ? "s" : ""} dans Labs.`
        : "Données insuffisantes pour identifier l’application la plus utilisée.",
      quota
        ? `${quota} blocage${quota > 1 ? "s" : ""} lié${quota > 1 ? "s" : ""} aux quotas ${quota > 1 ? "ont" : "a"} été enregistré${quota > 1 ? "s" : ""}.`
        : "Aucun blocage de quota enregistré sur cette période.",
    ];
    return {
      dates,
      trackingStartedAt,
      complete,
      retainedFrom,
      comparison,
      unavailable,
      visitors: unique(dates.from, dates.to),
      visits: count("visits"),
      views: count("page_view"),
      pages: list("page_view"),
      devices: list("device"),
      sources: list("source"),
      trend,
      accounts: accountStats,
      labsVisits: rows
        .filter(
          (r) =>
            r.kind === "page_view" && /^\/(fr|en)\/labs$/.test(r.dimension),
        )
        .reduce((n, r) => n + r.count, 0),
      labs,
      insights,
      users,
      detail,
    };
  } finally {
    accounts?.close();
    reviews?.close();
  }
}

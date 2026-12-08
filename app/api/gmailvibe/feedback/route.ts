import type { NextRequest } from "next/server";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { z } from "zod";
import { boundedJson } from "@/app_store/vibetest/http";
import { currentAccount } from "@/app_store/gmailvibe/oauth-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";
import { hasPublicReview, publishReview } from "@/app_store/reviews/server";
import { currentUser } from "@/lib/labs-account";
import { visitor } from "@/app_store/vibetest/quota";

export const runtime = "nodejs";

const feedbackSchema = z.object({ comment: z.string().trim().min(1).max(2_000), publish: z.boolean().default(false), author: z.string().trim().max(60).optional(), locale: z.enum(["fr", "en"]).default("fr"), submissionId: z.string().uuid().optional() });
let database: Database.Database | undefined;

function feedbackDb() {
  if (database) return database;
  const filename = process.env.GMAILVIBE_DB_PATH || path.join(process.cwd(), ".data", "gmailvibe.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true });
  database = new Database(filename);
  database.pragma("journal_mode = WAL");
  database.exec("CREATE TABLE IF NOT EXISTS gmail_feedback_quota (day TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day, subject))");
  return database;
}

export async function POST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const account = currentAccount(request.cookies.get("gmailvibe_session")?.value);
  if (!account) return Response.json({ error: "GMAIL_NOT_CONNECTED" }, { status: 401 });
  let feedback: z.infer<typeof feedbackSchema>;
  try { feedback = feedbackSchema.parse(await boundedJson(request, 4_000)); }
  catch { return Response.json({ error: "INVALID_FEEDBACK" }, { status: 400 }); }
  if (feedback.publish && (feedback.comment.length > 600 || !feedback.submissionId)) return Response.json({ error: "INVALID_FEEDBACK" }, { status: 400 });
  if (feedback.publish && hasPublicReview(feedback.submissionId!)) return Response.json({ ok: true, published: true }, { headers: { "Cache-Control": "no-store" } });
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return Response.json({ error: "FEEDBACK_UNAVAILABLE" }, { status: 503 });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const store = feedbackDb();
  const reserved = store.prepare("INSERT INTO gmail_feedback_quota (day, subject, count) VALUES (?, ?, 1) ON CONFLICT(day, subject) DO UPDATE SET count = count + 1 WHERE count < 12").run(day, account.subject);
  if (!reserved.changes) return Response.json({ error: "FEEDBACK_LIMIT" }, { status: 429 });
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "kayaXstudio", email: "contact@kayaxstudio.com" },
        to: [{ name: "kayaXstudio", email: "kayaxstudio@gmail.com" }],
        subject: "[GmailVibe] Retour d’expérience",
        textContent: `Avis facultatif sur GmailVibe\n\n${feedback.comment}`,
        tags: ["gmailvibe-feedback"],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("FEEDBACK_SEND_FAILED");
  } catch {
    store.prepare("UPDATE gmail_feedback_quota SET count = max(0, count - 1) WHERE day = ? AND subject = ?").run(day, account.subject);
    return Response.json({ error: "FEEDBACK_SEND_FAILED" }, { status: 502 });
  }
  if (feedback.publish) {
    try {
      const user = await currentUser(request);
      publishReview({ id: feedback.submissionId!, app: "GmailVibe", locale: feedback.locale, author: feedback.author || "", quote: feedback.comment, userId: user?.id, visitorId: user ? undefined : visitor(request).id });
    }
    catch { return Response.json({ error: "REVIEWS_UNAVAILABLE" }, { status: 503 }); }
  }
  return Response.json({ ok: true, published: feedback.publish }, { headers: { "Cache-Control": "no-store" } });
}

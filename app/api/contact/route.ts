import { NextResponse } from "next/server";

export const runtime = "nodejs";

const SENDER_EMAIL = "contact@kayaxstudio.com";
const DELIVERY_EMAIL = "kayaxstudio@gmail.com";
const submissionLog = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
let lastPrune = 0;

const html = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

function valueOf(payload: Record<string, unknown>, key: string) {
  return typeof payload[key] === "string" ? payload[key].trim() : "";
}

function isRateLimited(request: Request) {
  // nginx replaces X-Real-IP with the actual peer address before proxying.
  const address = request.headers.get("x-real-ip") || "local";
  const now = Date.now();
  if (now - lastPrune > RATE_WINDOW_MS) {
    for (const [key, timestamps] of submissionLog) {
      if (timestamps.every((timestamp) => now - timestamp >= RATE_WINDOW_MS)) submissionLog.delete(key);
    }
    lastPrune = now;
  }
  const recent = (submissionLog.get(address) || []).filter((timestamp) => now - timestamp < RATE_WINDOW_MS);
  if (recent.length >= 5) return true;
  recent.push(now);
  submissionLog.set(address, recent);
  return false;
}

export async function POST(request: Request) {
  if (isRateLimited(request)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const name = valueOf(payload, "name");
  const email = valueOf(payload, "email").toLowerCase();
  const company = valueOf(payload, "company");
  const service = valueOf(payload, "service");
  const message = valueOf(payload, "message");
  const website = valueOf(payload, "website");

  if (website) return NextResponse.json({ ok: true });
  if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || company.length > 100 || service.length < 2 || service.length > 80 || message.length < 20 || message.length > 2000) {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    console.error("BREVO_API_KEY is not configured");
    return NextResponse.json({ error: "Email is not configured" }, { status: 503 });
  }

  const textContent = [
    "New kayaXstudio contact request",
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    `Company: ${company || "Not provided"}`,
    `Project type: ${service}`,
    "",
    "Message:",
    message,
  ].join("\n");

  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "kayaXstudio", email: SENDER_EMAIL },
        to: [{ email: DELIVERY_EMAIL, name: "kayaXstudio" }],
        replyTo: { email, name },
        subject: `[kayaXstudio] ${service} — ${name}`,
        textContent,
        htmlContent: `<h2>New kayaXstudio contact request</h2><p><strong>Name:</strong> ${html(name)}<br><strong>Email:</strong> ${html(email)}<br><strong>Company:</strong> ${html(company || "Not provided")}<br><strong>Project type:</strong> ${html(service)}</p><p><strong>Message</strong></p><p>${html(message).replace(/\n/g, "<br>")}</p>`,
        tags: ["kayaxstudio-contact"],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Brevo request failed", error);
    return NextResponse.json({ error: "Email delivery failed" }, { status: 502 });
  }

  if (!response.ok) {
    console.error("Brevo request failed", response.status);
    return NextResponse.json({ error: "Email delivery failed" }, { status: 502 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}

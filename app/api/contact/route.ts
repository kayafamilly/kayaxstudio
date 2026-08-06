import { NextResponse } from "next/server";

export const runtime = "nodejs";

const DELIVERY_EMAIL = "chrislo.kaya@outlook.com";
const submissionLog = new Map<string, number[]>();

const html = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

function valueOf(payload: Record<string, unknown>, key: string) {
  return typeof payload[key] === "string" ? payload[key].trim() : "";
}

function isRateLimited(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (submissionLog.get(address) || []).filter((timestamp) => now - timestamp < 10 * 60 * 1000);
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

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "kayaXstudio", email: DELIVERY_EMAIL },
      to: [{ email: DELIVERY_EMAIL, name: "Chris-Loic Kaya-Kaya" }],
      replyTo: { email, name },
      subject: `[kayaXstudio] ${service} — ${name}`,
      textContent,
      htmlContent: `<h2>New kayaXstudio contact request</h2><p><strong>Name:</strong> ${html(name)}<br><strong>Email:</strong> ${html(email)}<br><strong>Company:</strong> ${html(company || "Not provided")}<br><strong>Project type:</strong> ${html(service)}</p><p><strong>Message</strong></p><p>${html(message).replace(/\n/g, "<br>")}</p>`,
      tags: ["kayaxstudio-contact"],
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    console.error("Brevo request failed", response.status);
    return NextResponse.json({ error: "Email delivery failed" }, { status: 502 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}

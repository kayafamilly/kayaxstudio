import { NextResponse, type NextRequest } from "next/server";
import { loginAllowed, recordFailedLogin, verifyPassword } from "@/lib/auth";
import { createSessionToken, SESSION_COOKIE, SESSION_HOURS } from "@/lib/session";

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-real-ip") ?? "local";
  if (!loginAllowed(ip)) {
    return NextResponse.json({ error: "Trop de tentatives. Réessaie dans 15 minutes." }, { status: 429 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Origine refusée" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (!verifyPassword(password)) {
    recordFailedLogin(ip);
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return response;
}

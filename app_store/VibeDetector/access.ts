import "server-only";
import { auth } from "@/lib/auth";
import { isLocalTestRequest, LOCAL_TESTER_ID } from "./local-testing";

export function testerAllowed(email: string, verified: boolean) {
  const emails = (process.env.VIBEDETECTOR_TESTER_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return process.env.VIBEDETECTOR_ENABLED === "true" && verified && emails.includes(email.toLowerCase());
}
export async function requireTester(headers: Headers) {
  if (isLocalTestRequest(headers)) return { id: LOCAL_TESTER_ID };
  const session = await auth.api.getSession({ headers });
  if (!session?.user) throw new Error("SIGN_IN_REQUIRED");
  if (!testerAllowed(session.user.email, session.user.emailVerified)) throw new Error("TESTER_REQUIRED");
  return session.user;
}
export function detectorError(error: unknown) {
  const statuses: Record<string, number> = { SIGN_IN_REQUIRED: 401, TESTER_REQUIRED: 403, FORBIDDEN: 403, INVALID_INPUT: 400, INVALID_IMAGE: 400, PAYLOAD_TOO_LARGE: 413, DAILY_LIMIT: 429, PROVIDER_QUOTA: 429, DETECTOR_BUSY: 409, NOT_FOUND: 404, NOT_CONFIGURED: 503, LOCAL_ENGINE_UNAVAILABLE: 503, PROVIDER_UNAVAILABLE: 503, INVALID_PROVIDER_RESPONSE: 502 };
  const code = error instanceof Error && error.message in statuses ? error.message : "SERVICE_UNAVAILABLE";
  return Response.json({ error: code }, { status: statuses[code] || 503, headers: { "Cache-Control": "private, no-store" } });
}

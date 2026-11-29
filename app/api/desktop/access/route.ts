import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { auth } from "@/lib/auth";
import { accountStatus, consumeTrial, trialAvailable } from "@/lib/labs-account";

export const runtime = "nodejs";
const input = z.object({
  appId: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  action: z.enum(["check", "reserve", "open"]),
});

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = input.safeParse(await boundedJson(request, 1024).catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { appId, action } = parsed.data;
  const local = ["vibepdf", "voiceme", "oneforallvideo"].includes(appId);
  const session = action === "open" && !local ? await auth.api.getSession({ headers: request.headers }) : null;
  const guest = visitor(request);
  let error: string | null;

  if (action !== "open" || local) {
    error = null;
  } else if (session?.user) {
    error = !session.user.emailVerified ? "SIGN_IN_REQUIRED"
      : accountStatus(session.user.id).keyHint ? null : "API_KEY_REQUIRED";
  } else {
    // TestMe consumes its trial when the voice session starts.
    const allowed = appId === "vibetest" ? trialAvailable(request, guest.id, null) : consumeTrial(request, guest.id, null);
    error = allowed ? null : "ACCOUNT_REQUIRED";
  }

  const response = Response.json(error ? { error } : { allowed: true }, {
    status: error ? 403 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
  setVisitorCookie(response, guest.cookie);
  return response;
}

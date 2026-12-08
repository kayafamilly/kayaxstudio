import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { auth } from "@/lib/auth";
import { accountStatus, consumeTrial, desktopTrialDevice, rememberDesktopTrial, trialAvailable } from "@/lib/labs-account";

export const runtime = "nodejs";
const input = z.object({
  appId: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  action: z.enum(["check", "reserve", "open", "consume"]),
});
const localTrialApps = new Set(["vibepdf", "voiceme"]);
const geminiApps = new Set(["vibetest", "vibepdf", "oneforallvideo"]);

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = input.safeParse(await boundedJson(request, 1024).catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { appId, action } = parsed.data;
  const header = request.headers.get("x-kayax-desktop-device");
  if (header !== null && !/^[a-f0-9]{64}$/.test(header)) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  const device = desktopTrialDevice(request);
  if (action === "consume" && (!device || !localTrialApps.has(appId))) {
    return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const guest = visitor(request);
  let error: string | null = null;
  let keySetupRequired = false;

  // Keep the existing route compatible for old Desktop versions during rollout.
  if (device || (action === "open" && !localTrialApps.has(appId) && appId !== "oneforallvideo")) {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user) {
      if (device) rememberDesktopTrial(device, guest.id);
      error = !session.user.emailVerified ? "SIGN_IN_REQUIRED"
        : !device && appId === "vibetest" && !accountStatus(session.user.id).keyHint ? "API_KEY_REQUIRED" : null;
      if (device && action === "open" && !error && geminiApps.has(appId)) {
        keySetupRequired = !accountStatus(session.user.id).keyHint;
      }
    } else if (appId === "oneforallvideo") {
      error = "VIDEO_ACCOUNT_REQUIRED";
    } else {
      const allowed = action === "consume" || (action === "open" && !localTrialApps.has(appId) && appId !== "vibetest")
        ? consumeTrial(request, guest.id, null) : trialAvailable(request, guest.id, null);
      if (!allowed) error = "ACCOUNT_REQUIRED";
    }
  }

  const response = Response.json({
    ...(error ? { error } : { allowed: true }),
    ...(device ? { policy: 2 } : {}),
    ...(keySetupRequired ? { keySetupRequired: true } : {}),
  }, {
    status: error ? 403 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
  setVisitorCookie(response, guest.cookie);
  return response;
}

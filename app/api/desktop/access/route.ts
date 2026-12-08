import type { NextRequest } from "next/server";
import { z } from "zod";
import { boundedJson, sameOrigin } from "@/app_store/vibetest/http";
import { visitor, setVisitorCookie } from "@/app_store/vibetest/quota";
import { auth } from "@/lib/auth";
import { accountStatus, consumeTrial, desktopTrialDevice, trialAvailable } from "@/lib/labs-account";
import { storeAccess, type StoreAccess } from "@/lib/store-access";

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
  let access: StoreAccess | null = null;

  if (device) {
    // Desktop: the Store right is a 3-day trial per computer, then a subscription. AI keys stay the user's own.
    const session = await auth.api.getSession({ headers: request.headers });
    const user = session?.user ?? null;
    access = storeAccess(device, user?.emailVerified ? user.id : null);
    if (appId !== "store") {
      if (access.status === "expired") error = "SUBSCRIPTION_REQUIRED";
      else if (user && !user.emailVerified) error = "SIGN_IN_REQUIRED";
      else if (!user && appId === "oneforallvideo") error = "VIDEO_ACCOUNT_REQUIRED";
      else if (action === "open" && geminiApps.has(appId)) keySetupRequired = !user || !accountStatus(user.id).keyHint;
    }
  } else if (action === "open" && !localTrialApps.has(appId) && appId !== "oneforallvideo") {
    // Older web entry points without a desktop device keep their previous rule.
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user) {
      error = !session.user.emailVerified ? "SIGN_IN_REQUIRED"
        : appId === "vibetest" && !accountStatus(session.user.id).keyHint ? "API_KEY_REQUIRED" : null;
    } else {
      const allowed = appId !== "vibetest" ? consumeTrial(request, guest.id, null) : trialAvailable(request, guest.id, null);
      if (!allowed) error = "ACCOUNT_REQUIRED";
    }
  }

  const response = Response.json({
    ...(error ? { error } : { allowed: true }),
    ...(device ? { policy: 2 } : {}),
    ...(keySetupRequired ? { keySetupRequired: true } : {}),
    ...(access ? { access } : {}),
  }, {
    status: error ? 403 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
  setVisitorCookie(response, guest.cookie);
  return response;
}

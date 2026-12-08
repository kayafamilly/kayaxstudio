import { after, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { apps, recordOperation, type Operation } from "./analytics";

export function trackedRoute(
  handler: (request: NextRequest) => Promise<Response>,
  kind: Operation,
  app = "",
) {
  return async (request: NextRequest) => {
    let likeBody: Request | null = null;
    try {
      if (
        kind === "like_changed" &&
        process.env.KAYAX_ANALYTICS_ENABLED === "true"
      )
        likeBody = request.clone();
    } catch {
      /* The original route still runs. */
    }
    const response = await handler(request);
    if (process.env.KAYAX_ANALYTICS_ENABLED !== "true") return response;
    try {
      const clone =
        !response.ok || kind === "account_created" || kind === "login"
          ? response.clone()
          : null;
      // Only the app name is read for likes; passwords, keys and application contents are never read.
      after(async () => {
        try {
          const session = await auth.api.getSession({
            headers: request.headers,
          });
          let dimension = app;
          if (likeBody && response.ok) {
            const input = await likeBody.json();
            if (apps.includes(input.app)) dimension = input.app;
          }
          if (response.ok) {
            if (kind === "account_created" || kind === "login") {
              const result = await clone!.json();
              const id = result.user?.id;
              if (typeof id === "string")
                recordOperation(
                  kind,
                  "",
                  id,
                  kind === "account_created" ? id : undefined,
                );
            } else recordOperation(kind, dimension, session?.user?.id || null);
          } else if (app && response.status >= 400) {
            const result = await clone!.json().catch(() => ({}));
            const code = String(result.error);
            if (/FORBIDDEN|INVALID_INPUT|INVALID_SESSION|NOT_FOUND/.test(code))
              return;
            const event = /QUOTA|DAILY_LIMIT/.test(code)
              ? "quota_blocked"
              : /ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED|GMAIL_NOT_CONNECTED|GMAIL_RECONNECT_REQUIRED/.test(
                    code,
                  )
                ? "access_blocked"
                : "app_error";
            recordOperation(event, app, session?.user?.id || null);
          }
        } catch {
          console.warn("management_tracking_unavailable");
        }
      });
    } catch {
      /* Tracking never changes the application's response. */
    }
    return response;
  };
}

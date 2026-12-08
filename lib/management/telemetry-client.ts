"use client";
let pending: Promise<unknown> = Promise.resolve();
export function telemetry(kind: string, app = "", sessionId?: string) {
  try {
    if (
      navigator.doNotTrack === "1" ||
      ("globalPrivacyControl" in navigator &&
        navigator.globalPrivacyControl === true)
    )
      return;
    const body = JSON.stringify({
      id: crypto.randomUUID(),
      kind,
      app,
      path: location.pathname,
      source: document.referrer ? new URL(document.referrer).hostname : "",
      sessionId,
    });
    pending = pending
      .then(() =>
        fetch("/api/telemetry", {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body,
        }),
      )
      .catch(() => undefined);
  } catch {
    /* Optional analytics. */
  }
}

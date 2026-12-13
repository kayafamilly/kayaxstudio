import { createHash } from "node:crypto";

/**
 * TestMe server switches. They are read from the environment on every request,
 * never captured at build time, so restarting the service is enough to change them.
 */
export const GEMINI_4_LIVE_ID = "gemini-4-live";
export const DEFAULT_MIN_VERSION = "1.6.0";
/** Desktop relays older than 1.10.0 do not send X-KayaX-App-Version; they can only run TestMe 1.6.0 or older. */
export const UNVERSIONED_DESKTOP_APP = "1.6.0";

const versionPattern = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;

function flag(name: string): boolean {
  return /^(?:1|true|yes|on)$/i.test(process.env[name]?.trim() || "");
}

export function testmeFlags() {
  const percent = Number.parseInt(process.env.TESTME_LIVE_GEMINI4_PERCENT?.trim() || "", 10);
  const minVersion = process.env.TESTME_MIN_VERSION?.trim() || "";
  return {
    livePrimary: process.env.TESTME_LIVE_PRIMARY?.trim() === GEMINI_4_LIVE_ID ? GEMINI_4_LIVE_ID : "gemini-3.8-live-extended-thinking",
    gemini4Percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
    languageEnabled: flag("TESTME_LANGUAGE_ENABLED"),
    subjectEnabled: flag("TESTME_SUBJECT_ENABLED"),
    allowlist: new Set((process.env.TESTME_FEATURE_ALLOWLIST || "").split(",").map((value) => value.trim()).filter(Boolean)),
    minVersion: versionPattern.test(minVersion) ? minVersion : DEFAULT_MIN_VERSION,
    recordMistakes: flag("TESTME_RECORD_MISTAKE_ENABLED"),
  } as const;
}

export type TestMeFlags = ReturnType<typeof testmeFlags>;

export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/** A stable 0–99 bucket for one visitor or account, so a progressive rollout does not flip between sessions. */
export function rolloutBucket(seed: string): number {
  return createHash("sha256").update(`testme-gemini4:${seed}`).digest().readUInt32BE(0) % 100;
}

export function usesGemini4(seed: string, flags: TestMeFlags = testmeFlags()): boolean {
  return flags.livePrimary === GEMINI_4_LIVE_ID && rolloutBucket(seed) < flags.gemini4Percent;
}

/** New categories are visible when switched on, or to accounts on the allowlist before everyone else. */
export function visibleCategories(userId: string | null, flags: TestMeFlags = testmeFlags()) {
  const early = Boolean(userId && flags.allowlist.has(userId));
  return {
    "test-my-language": flags.languageEnabled || early,
    "test-on-my-subject": flags.subjectEnabled || early,
  };
}

/**
 * Requests relayed by Desktop carry X-KayaX-Desktop-Device. They are refused under
 * TESTME_MIN_VERSION. The Labs web page sends no device header and is served from
 * this same release, so it is never out of date.
 */
export function appVersionAllowed(headers: Headers, flags: TestMeFlags = testmeFlags()): boolean {
  if (!headers.get("x-kayax-desktop-device")) return true;
  const declared = headers.get("x-kayax-app-version")?.trim() || "";
  const version = versionPattern.test(declared) ? declared : UNVERSIONED_DESKTOP_APP;
  return compareVersions(version, flags.minVersion) >= 0;
}

export function appVersion(headers: Headers): string {
  const declared = headers.get("x-kayax-app-version")?.trim() || "";
  if (versionPattern.test(declared)) return declared;
  return headers.get("x-kayax-desktop-device") ? "desktop-unversioned" : "web";
}

export function updateRequiredResponse(flags: TestMeFlags = testmeFlags()): Response {
  return Response.json({ error: "APP_UPDATE_REQUIRED", minVersion: flags.minVersion }, { status: 426, headers: { "Cache-Control": "no-store" } });
}

/** Returns the 426 response for an outdated Desktop app, or null when the request may continue. */
export function versionGuard(request: Request): Response | null {
  const flags = testmeFlags();
  return appVersionAllowed(request.headers, flags) ? null : updateRequiredResponse(flags);
}

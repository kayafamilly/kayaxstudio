import "server-only";

export const LOCAL_TESTER_ID = "vibedetector-local-tester";
export function localTestingEnabled() { return process.env.NODE_ENV === "development"; }
export function detectorEnabled() { return localTestingEnabled() || process.env.VIBEDETECTOR_ENABLED === "true"; }

function loopbackHost(value: string) {
  try {
    const url = new URL(`http://${value}`);
    return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
export function isLocalTestRequest(headers: Headers) {
  if (!localTestingEnabled() || !loopbackHost(headers.get("host") || "")) return false;
  const forwardedHost = headers.get("x-forwarded-host");
  if (forwardedHost && !loopbackHost(forwardedHost)) return false;
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor && !forwardedFor.split(",").every(value => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(value.trim()))) return false;
  return true;
}
export function unlimitedLocalTester(userId: string) { return localTestingEnabled() && userId === LOCAL_TESTER_ID; }

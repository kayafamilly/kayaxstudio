import "server-only";
import type { NextRequest } from "next/server";
import { vibepdfStudioKeys } from "./provider-routing";

function loopback(value: string): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname);
  } catch { return false; }
}

/** Explicit server opt-in; never enable a public deployment based on its Host alone. */
export function localPdfAccess(request: NextRequest): boolean {
  if (process.env.VIBEPDF_LOCAL_MODE !== "true" || !vibepdfStudioKeys().length) return false;
  if (!loopback(request.url)) return false;
  const host = request.headers.get("host");
  if (!host || !loopback(`http://${host}`)) return false;
  const origin = request.headers.get("origin");
  if (origin && !loopback(origin)) return false;
  // Local access is direct, rather than forwarded through a public proxy.
  const forwardedFor = request.headers.get("x-forwarded-for");
  return !request.headers.has("forwarded")
    && (!forwardedFor || forwardedFor.split(",").every(ip => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip.trim())))
    && (!request.headers.has("x-forwarded-host") || request.headers.get("x-forwarded-host") === host);
}

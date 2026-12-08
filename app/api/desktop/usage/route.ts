import type { NextRequest } from "next/server";
import { currentUser, accountStatus } from "@/lib/labs-account";
import { aiUsage } from "@/lib/ai-usage";

export const runtime = "nodejs";

// Settings > Usage in Desktop: whether the Google key is connected, and how many AI requests it made.
export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return Response.json({ signedIn: false }, { headers: { "Cache-Control": "private, no-store" } });
  const { keyHint } = accountStatus(user.id);
  return Response.json({ signedIn: true, google: { keyHint, ...aiUsage(user.id) } }, { headers: { "Cache-Control": "private, no-store" } });
}

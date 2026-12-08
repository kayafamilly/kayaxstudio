import { listPublicReviews } from "@/app_store/reviews/server";

export const runtime = "nodejs";

export function GET() {
  try {
    return Response.json(listPublicReviews(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "REVIEWS_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

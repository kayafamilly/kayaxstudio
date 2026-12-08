import { administrator } from "@/lib/management/auth";
import { managementData } from "@/lib/management/data";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
  if (!(await administrator(request.headers)))
    return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
  try {
    return Response.json(managementData(new URL(request.url).searchParams), {
      headers,
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && error.message === "INVALID_PERIOD"
            ? "INVALID_PERIOD"
            : "DATA_UNAVAILABLE",
      },
      {
        status:
          error instanceof Error && error.message === "INVALID_PERIOD"
            ? 400
            : 503,
        headers,
      },
    );
  }
}

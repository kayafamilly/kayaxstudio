import { managementAuth } from "@/lib/management/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handler(request: Request) {
  const endpoint = new URL(request.url).pathname.split("/").pop();
  if (
    !(request.method === "GET" && endpoint === "get-session") &&
    !(
      request.method === "POST" &&
      ["sign-in", "email", "sign-out"].includes(endpoint || "")
    )
  )
    return new Response(null, { status: 404 });
  const pathname = new URL(request.url).pathname;
  if (
    ![
      "/api/management/auth/sign-in/email",
      "/api/management/auth/sign-out",
      "/api/management/auth/get-session",
    ].includes(pathname)
  )
    return new Response(null, { status: 404 });
  try {
    const response = await managementAuth().handler(request);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  } catch {
    return Response.json(
      { error: "SERVICE_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
export const GET = handler;
export const POST = handler;

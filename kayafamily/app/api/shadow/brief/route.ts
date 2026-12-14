import { bearerAllowed, isAuthenticated } from "@/lib/auth";
import { isProvider } from "@/lib/shadow/brains";
import { generateBrief } from "@/lib/shadow/core";

export const maxDuration = 300;

/** Generates today's brief. Called from the dashboard, or by the morning timer with the MCP token. */
export async function POST(request: Request) {
  if (!(await isAuthenticated()) && !bearerAllowed(request.headers.get("authorization"))) {
    return Response.json({ error: "Non authentifié" }, { status: 401 });
  }
  const url = new URL(request.url);
  const provider = url.searchParams.get("provider");
  try {
    const brief = await generateBrief(isProvider(provider) ? provider : null);
    return Response.json(brief);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erreur" }, { status: 500 });
  }
}

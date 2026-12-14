import { z } from "zod";
import { isAuthenticated } from "@/lib/auth";
import { chat } from "@/lib/shadow/core";

export const maxDuration = 300;

const Body = z.object({
  message: z.string().trim().min(1).max(20000),
  conversationId: z.string().nullable().optional(),
  provider: z.enum(["claude-code", "codex", "claude", "openai", "gemini", "openrouter", "custom"]).nullable().optional(),
  depth: z.enum(["fast", "standard", "deep"]).optional(),
  page: z.string().max(200).optional(),
});

/** Streams Shadow's turn as newline-delimited JSON events. */
export async function POST(request: Request) {
  if (!(await isAuthenticated())) return Response.json({ error: "Non authentifié" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: "Origine refusée" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Requête invalide" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const result = await chat({ ...parsed.data, onEvent: send, signal: request.signal });
        send({ type: "done", conversationId: result.conversationId, messageId: result.messageId, provider: result.provider, model: result.model, costUsd: result.costUsd });
      } catch (error) {
        send({ type: "error", message: error instanceof Error ? error.message : "Erreur inconnue" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

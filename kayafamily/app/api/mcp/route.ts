import { bearerAllowed } from "@/lib/auth";
import { TOOLS, inputSchema, runTool, type ToolContext } from "@/lib/shadow/tools";
import { getMeta } from "@/lib/data";

/**
 * Shadow's MCP server (Streamable HTTP, stateless JSON responses).
 * Claude Code, Codex and the Claude app connect here with the personal token
 * and share Shadow's tools and memory.
 */
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26"];

type RpcRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

function reply(id: RpcRequest["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function failure(id: RpcRequest["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function handle(message: RpcRequest, ctx: ToolContext) {
  switch (message.method) {
    case "initialize": {
      const asked = String(message.params?.protocolVersion ?? "");
      return reply(message.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false }, resources: {} },
        serverInfo: { name: "shadow", title: "Shadow · KayaFamily", version: "0.1.0" },
        instructions: "Shadow est le cerveau business de kayaXstudio. Utilise ces outils pour lire et mettre à jour projets, tâches, notes, décisions et mémoire. Quand tu termines un travail de code sur un projet, marque la tâche terminée ou consigne la décision.",
      });
    }
    case "ping":
      return reply(message.id, {});
    case "tools/list":
      return reply(message.id, {
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: inputSchema(t.schema) })),
      });
    case "tools/call": {
      const name = String(message.params?.name ?? "");
      const outcome = runTool(name, message.params?.arguments ?? {}, ctx);
      return reply(message.id, { content: [{ type: "text", text: outcome.result }], isError: !outcome.ok });
    }
    case "resources/list":
      return reply(message.id, { resources: [{ uri: "kayafamily://profile", name: "Profil kayaXstudio", mimeType: "text/markdown" }] });
    case "resources/read":
      if (message.params?.uri !== "kayafamily://profile") return failure(message.id, -32602, "Ressource inconnue");
      return reply(message.id, { contents: [{ uri: "kayafamily://profile", mimeType: "text/markdown", text: getMeta("profile") ?? "" }] });
    default:
      return failure(message.id, -32601, `Méthode inconnue : ${message.method}`);
  }
}

export async function POST(request: Request) {
  if (!bearerAllowed(request.headers.get("authorization"))) {
    return Response.json({ error: "Jeton MCP invalide" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const body = (await request.json().catch(() => null)) as RpcRequest | RpcRequest[] | null;
  if (!body) return Response.json(failure(null, -32700, "JSON invalide"), { status: 400 });
  const batch = Array.isArray(body) ? body : [body];
  // Shadow's subscription brains (Claude Code, Codex) call back here and sign their actions as Shadow.
  const ctx: ToolContext = request.headers.get("x-kayafamily-actor") === "shadow"
    ? { actor: "shadow", conversationId: request.headers.get("x-kayafamily-conversation") || null }
    : { actor: "mcp" };
  const responses = batch.filter((m) => m.id !== undefined && m.id !== null).map((m) => handle(m, ctx));
  if (responses.length === 0) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0]);
}

export async function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

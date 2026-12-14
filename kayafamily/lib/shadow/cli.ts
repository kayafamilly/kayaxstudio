import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { databasePath } from "../db";
import type { BrainRequest, BrainResult, NeutralMessage } from "./brains";
import { effortFor, modelFor } from "./brains";
import { findTool } from "./tools";

/**
 * Subscription brains. Shadow drives the official, unmodified Claude Code and Codex CLIs,
 * signed in with Chris-Loïc's own plans. They get no shell and no file tools: their only tools
 * are Shadow's, served by KayaFamily's MCP server, so every action lands in the same journal.
 */

const TIMEOUT_MS = 280_000;
const env = (key: string) => process.env[key]?.trim() || undefined;

function agentHome() {
  const dir = env("SHADOW_AGENT_HOME") ?? path.join(path.dirname(databasePath()), "agent-home");
  mkdirSync(path.join(dir, "work"), { recursive: true, mode: 0o700 });
  return dir;
}

function codexHome() {
  return env("CODEX_HOME") ?? path.join(agentHome(), ".codex");
}

function mcpReady() {
  return (env("KAYAFAMILY_MCP_TOKEN")?.length ?? 0) >= 32;
}

function mcpUrl() {
  return `${env("KAYAFAMILY_INTERNAL_URL") ?? `http://127.0.0.1:${env("PORT") ?? "3020"}`}/api/mcp`;
}

export function claudeCodeReady() {
  return mcpReady() && Boolean(env("CLAUDE_CODE_OAUTH_TOKEN") || env("SHADOW_CLAUDE_CODE") === "on");
}

export function codexReady() {
  return mcpReady() && (env("SHADOW_CODEX") === "on" || existsSync(path.join(codexHome(), "auth.json")));
}

/** Only what the CLIs need: never the app's own secrets. */
function childEnv(extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const base = { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: agentHome(), LANG: "C.UTF-8", NODE_ENV: "production" } as NodeJS.ProcessEnv & Record<string, string>;
  for (const [k, v] of Object.entries(extra)) if (v) base[k] = v;
  return base;
}

function transcript(history: NeutralMessage[]) {
  const turns = history.map((m) => `### ${m.role === "user" ? "Chris-Loïc" : "Shadow"}\n${m.content}`).join("\n\n");
  return `${turns}\n\nRéponds maintenant au dernier message de Chris-Loïc, en tant que Shadow.`;
}

const TOOLS_NOTE = "\n\n## Tes outils\nTes seuls outils sont ceux du serveur MCP « kayafamily » (projets, tâches, notes, agenda, contenus, objectifs, décisions, mémoire). Tu n'as ni terminal ni accès aux fichiers.";

function labelFor(name: string, input: unknown) {
  const tool = findTool(name);
  if (!tool) return name;
  const parsed = tool.schema.safeParse(input ?? {});
  return parsed.success ? (tool.label as (i: unknown) => string)(parsed.data) : name;
}

type RunOptions = { bin: string; args: string[]; env: NodeJS.ProcessEnv; input: string; signal?: AbortSignal; onLine: (event: Record<string, unknown>) => void };

function runJsonl({ bin, args, env: childVars, input, signal, onLine }: RunOptions) {
  return new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn(bin, args, { cwd: path.join(agentHome(), "work"), env: childVars, stdio: ["pipe", "pipe", "pipe"] });
    let buffer = "";
    let stderr = "";
    const kill = () => child.kill("SIGTERM");
    const timer = setTimeout(kill, TIMEOUT_MS);
    signal?.addEventListener("abort", kill, { once: true });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error((error as NodeJS.ErrnoException).code === "ENOENT" ? `${bin} n'est pas installé sur le serveur.` : error.message));
    });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try { onLine(JSON.parse(line)); } catch { /* non-JSON noise */ }
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", kill);
      if (buffer.trim()) { try { onLine(JSON.parse(buffer)); } catch { /* ignore */ } }
      resolve({ code, stderr });
    });
    child.stdin.end(input);
  });
}

// ---------------- Claude Code (claude -p, stream-json) ----------------

export async function thinkClaudeCode({ system, history, depth, ctx, onEvent, tools = true, signal }: BrainRequest): Promise<BrainResult> {
  const model = modelFor("claude-code", depth);
  const result: BrainResult = { text: "", toolCalls: [], provider: "claude-code", model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const configPath = path.join(agentHome(), `mcp-${randomUUID()}.json`);
  writeFileSync(configPath, JSON.stringify({
    mcpServers: {
      kayafamily: {
        type: "http",
        url: mcpUrl(),
        headers: {
          Authorization: `Bearer ${env("KAYAFAMILY_MCP_TOKEN")}`,
          "X-KayaFamily-Actor": "shadow",
          "X-KayaFamily-Conversation": ctx.conversationId ?? "",
        },
      },
    },
  }), { mode: 0o600 });

  const pending = new Map<string, { name: string; input: unknown }>();
  let failure: string | null = null;
  let sawText = false;
  try {
    const { code, stderr } = await runJsonl({
      bin: env("SHADOW_CLAUDE_BIN") ?? "claude",
      args: [
        "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--model", model, "--effort", effortFor(depth),
        "--system-prompt", system + (tools ? TOOLS_NOTE : ""),
        "--tools", "",
        "--strict-mcp-config", "--mcp-config", configPath,
        ...(tools ? ["--allowedTools", "mcp__kayafamily"] : []),
        "--permission-mode", "dontAsk",
        "--no-session-persistence",
      ],
      env: childEnv({ CLAUDE_CODE_OAUTH_TOKEN: env("CLAUDE_CODE_OAUTH_TOKEN") }),
      input: transcript(history),
      signal,
      onLine: (event) => {
        if (event.type === "stream_event") {
          const inner = event.event as { type?: string; delta?: { type?: string; text?: string } } | undefined;
          if (inner?.type === "message_start" && sawText && !result.text.endsWith("\n\n")) {
            result.text += "\n\n";
            onEvent?.({ type: "text", delta: "\n\n" });
          }
          if (inner?.type === "content_block_delta" && inner.delta?.type === "text_delta" && inner.delta.text) {
            sawText = true;
            result.text += inner.delta.text;
            onEvent?.({ type: "text", delta: inner.delta.text });
          }
        } else if (event.type === "assistant") {
          const message = event.message as { content?: Array<{ type: string; id?: string; name?: string; input?: unknown }>; usage?: { input_tokens?: number; output_tokens?: number } };
          if (typeof event.error === "string" && !failure) failure = event.error;
          for (const block of message.content ?? []) {
            if (block.type === "tool_use" && block.id) pending.set(block.id, { name: (block.name ?? "").replace(/^mcp__kayafamily__/, ""), input: block.input });
          }
        } else if (event.type === "user") {
          const message = event.message as { content?: Array<{ type: string; tool_use_id?: string; is_error?: boolean }> | string };
          for (const block of Array.isArray(message.content) ? message.content : []) {
            if (block.type !== "tool_result" || !block.tool_use_id) continue;
            const call = pending.get(block.tool_use_id);
            if (!call) continue;
            const item = { name: call.name, label: labelFor(call.name, call.input), ok: !block.is_error };
            result.toolCalls.push(item);
            onEvent?.({ type: "tool", ...item });
          }
        } else if (event.type === "result") {
          const usage = event.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } | undefined;
          result.inputTokens = (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0);
          result.outputTokens = usage?.output_tokens ?? 0;
          if (event.is_error) failure = String(event.result ?? failure ?? "Claude Code a échoué");
          else if (!result.text && typeof event.result === "string") {
            result.text = event.result;
            onEvent?.({ type: "text", delta: event.result });
          }
        }
      },
    });
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!failure && code !== 0 && !result.text) failure = stderr.trim().split("\n").pop() || `Claude Code s'est arrêté (code ${code})`;
  } finally {
    rmSync(configPath, { force: true });
  }
  if (failure) throw new Error(`Claude (abonnement) : ${failure}`);
  return result;
}

// ---------------- Codex (codex exec --json) ----------------

export async function thinkCodex({ system, history, depth, ctx, onEvent, tools = true, signal }: BrainRequest): Promise<BrainResult> {
  const model = modelFor("codex", depth);
  const result: BrainResult = { text: "", toolCalls: [], provider: "codex", model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const headers = `{ "X-KayaFamily-Actor" = "shadow", "X-KayaFamily-Conversation" = ${JSON.stringify(ctx.conversationId ?? "")} }`;
  let failure: string | null = null;
  const disabled = ["shell_tool", "unified_exec", "apps", "plugins", "browser_use", "browser_use_external", "in_app_browser", "computer_use", "view_image"];

  const { code, stderr } = await runJsonl({
    bin: env("SHADOW_CODEX_BIN") ?? "codex",
    args: [
      "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules",
      "--sandbox", "read-only", "--cd", path.join(agentHome(), "work"),
      "--model", model,
      "-c", `model_reasoning_effort="${effortFor(depth)}"`,
      ...disabled.flatMap((f) => ["--disable", f]),
      ...(tools ? [
        "-c", `mcp_servers.kayafamily.url=${JSON.stringify(mcpUrl())}`,
        "-c", `mcp_servers.kayafamily.bearer_token_env_var="KAYAFAMILY_MCP_TOKEN"`,
        "-c", `mcp_servers.kayafamily.http_headers=${headers}`,
      ] : []),
      "-",
    ],
    env: childEnv({ CODEX_HOME: codexHome(), KAYAFAMILY_MCP_TOKEN: env("KAYAFAMILY_MCP_TOKEN") }),
    input: `${system}${tools ? TOOLS_NOTE : ""}\n\n## Conversation\n\n${transcript(history)}`,
    signal,
    onLine: (event) => {
      const item = event.item as { type?: string; text?: string; tool?: string; arguments?: unknown; status?: string; error?: { message?: string }; message?: string } | undefined;
      if (event.type === "item.completed" && item) {
        if (item.type === "agent_message" && item.text) {
          const delta = result.text ? `\n\n${item.text}` : item.text;
          result.text += delta;
          onEvent?.({ type: "text", delta });
        } else if (item.type === "mcp_tool_call" && item.tool) {
          const call = { name: item.tool, label: labelFor(item.tool, item.arguments), ok: item.status === "completed" && !item.error };
          result.toolCalls.push(call);
          onEvent?.({ type: "tool", ...call });
        } else if (item.type === "error" && item.message && !result.text) {
          failure = item.message;
        }
      } else if (event.type === "turn.completed") {
        const usage = event.usage as { input_tokens?: number; output_tokens?: number } | undefined;
        result.inputTokens += usage?.input_tokens ?? 0;
        result.outputTokens += usage?.output_tokens ?? 0;
      } else if (event.type === "turn.failed") {
        failure = (event.error as { message?: string } | undefined)?.message ?? "tour échoué";
      } else if (event.type === "error" && typeof event.message === "string") {
        failure = event.message;
      }
    },
  });
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (!failure && code !== 0 && !result.text) failure = stderr.trim().split("\n").pop() || `Codex s'est arrêté (code ${code})`;
  if (failure) throw new Error(`Codex (abonnement) : ${failure}`);
  return result;
}

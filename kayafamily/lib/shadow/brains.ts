import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { TOOLS, inputSchema, runTool, type ToolContext } from "./tools";

export type Provider = "claude" | "openai";
export type Depth = "fast" | "standard" | "deep";

/** Plain-text history in a provider-neutral form: what makes the brain switch lossless. */
export type NeutralMessage = { role: "user" | "assistant"; content: string };

export type BrainEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; label: string; ok: boolean };

export type BrainResult = {
  text: string;
  toolCalls: Array<{ name: string; label: string; ok: boolean }>;
  provider: Provider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type BrainRequest = {
  system: string;
  history: NeutralMessage[];
  depth: Depth;
  ctx: ToolContext;
  onEvent?: (event: BrainEvent) => void;
  /** Read-only mode (brief generation): no tools. */
  tools?: boolean;
  signal?: AbortSignal;
};

const MAX_STEPS = 12;

/** USD per million tokens (input, output). Cache reads are not discounted here, so costs are slight overestimates. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  "gpt-6.3-astra": [8, 40],
};

function cost(model: string, input: number, output: number) {
  const [i, o] = PRICES[model] ?? [0, 0];
  return (input * i + output * o) / 1e6;
}

export function availableProviders(): Provider[] {
  const list: Provider[] = [];
  if (process.env.ANTHROPIC_API_KEY) list.push("claude");
  if (process.env.OPENAI_API_KEY) list.push("openai");
  return list;
}

/** Claude Opus 5.5 at every depth by default; depth only changes the effort level. Env vars can override per depth. */
export function modelFor(provider: Provider, depth: Depth) {
  if (provider === "claude") {
    const base = process.env.SHADOW_CLAUDE_MODEL || "claude-opus-5-5";
    if (depth === "deep") return process.env.SHADOW_CLAUDE_DEEP_MODEL || base;
    if (depth === "fast") return process.env.SHADOW_CLAUDE_FAST_MODEL || base;
    return base;
  }
  if (depth === "fast") return process.env.SHADOW_OPENAI_FAST_MODEL || process.env.SHADOW_OPENAI_MODEL || "gpt-6.3-astra";
  return process.env.SHADOW_OPENAI_MODEL || "gpt-6.3-astra";
}

const LABELS: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "gpt-6.3-astra": "GPT-6.3 Astra",
};

export function modelLabel(model: string) {
  return LABELS[model] ?? model;
}

export async function think(provider: Provider, request: BrainRequest): Promise<BrainResult> {
  return provider === "claude" ? thinkClaude(request) : thinkOpenAI(request);
}

// ---------------- Claude (Anthropic Messages API, manual streaming loop) ----------------

async function thinkClaude({ system, history, depth, ctx, onEvent, tools = true, signal }: BrainRequest): Promise<BrainResult> {
  const client = new Anthropic();
  const model = modelFor("claude", depth);
  const toolDefs: Anthropic.Beta.BetaTool[] = tools
    ? TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: inputSchema(t.schema) as Anthropic.Beta.BetaTool.InputSchema,
        eager_input_streaming: true,
      }))
    : [];
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  const result: BrainResult = { text: "", toolCalls: [], provider: "claude", model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const effort = depth === "deep" ? "high" : depth === "fast" ? "low" : "medium";
  const supportsFallbacks = model === "claude-opus-5-5" || model === "claude-sonnet-5-5";

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 32000,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages,
        ...(toolDefs.length ? { tools: toolDefs } : {}),
        output_config: { effort },
        ...(supportsFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      },
      { signal },
    );
    stream.on("text", (delta) => {
      result.text += delta;
      onEvent?.({ type: "text", delta });
    });
    const message = await stream.finalMessage();
    result.model = message.model;
    result.inputTokens += message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0);
    result.outputTokens += message.usage.output_tokens;

    if (message.stop_reason === "refusal") {
      const note = "\n\n_(Claude a décliné cette demande.)_";
      result.text += note;
      onEvent?.({ type: "text", delta: note });
      break;
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    const calls = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || calls.length === 0) break;

    messages.push({ role: "assistant", content: message.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = calls.map((call) => {
      const outcome = runTool(call.name, call.input, ctx);
      result.toolCalls.push({ name: call.name, label: outcome.label, ok: outcome.ok });
      onEvent?.({ type: "tool", name: call.name, label: outcome.label, ok: outcome.ok });
      return { type: "tool_result", tool_use_id: call.id, content: outcome.result, ...(outcome.ok ? {} : { is_error: true }) };
    });
    messages.push({ role: "user", content: results });
    if (result.text && !result.text.endsWith("\n")) {
      result.text += "\n\n";
      onEvent?.({ type: "text", delta: "\n\n" });
    }
  }
  result.costUsd = cost(model, result.inputTokens, result.outputTokens);
  return result;
}

// ---------------- Codex / OpenAI (Responses API loop) ----------------

async function thinkOpenAI({ system, history, depth, ctx, onEvent, tools = true, signal }: BrainRequest): Promise<BrainResult> {
  const client = new OpenAI();
  const model = modelFor("openai", depth);
  const toolDefs: OpenAI.Responses.FunctionTool[] = tools
    ? TOOLS.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: inputSchema(t.schema), strict: false }))
    : [];
  const input: OpenAI.Responses.ResponseInput = history.map((m) => ({ role: m.role, content: m.content }));
  const result: BrainResult = { text: "", toolCalls: [], provider: "openai", model, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const effort = depth === "deep" ? "high" : depth === "fast" ? "low" : "medium";

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = client.responses.stream(
      {
        model,
        instructions: system,
        input,
        ...(toolDefs.length ? { tools: toolDefs } : {}),
        reasoning: { effort },
        store: false,
        include: ["reasoning.encrypted_content"],
      },
      { signal },
    );
    stream.on("response.output_text.delta", (event) => {
      result.text += event.delta;
      onEvent?.({ type: "text", delta: event.delta });
    });
    const response = await stream.finalResponse();
    result.inputTokens += response.usage?.input_tokens ?? 0;
    result.outputTokens += response.usage?.output_tokens ?? 0;

    const output = response.output as OpenAI.Responses.ResponseOutputItem[];
    const calls = output.filter((item): item is OpenAI.Responses.ResponseFunctionToolCall => item.type === "function_call");
    if (calls.length === 0) break;
    input.push(...(output as OpenAI.Responses.ResponseInputItem[]));
    for (const call of calls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.arguments || "{}");
      } catch {
        args = null;
      }
      const outcome = args === null
        ? { ok: false, label: call.name, result: JSON.stringify({ error: "INVALID_JSON" }) }
        : runTool(call.name, args, ctx);
      result.toolCalls.push({ name: call.name, label: outcome.label, ok: outcome.ok });
      onEvent?.({ type: "tool", name: call.name, label: outcome.label, ok: outcome.ok });
      input.push({ type: "function_call_output", call_id: call.call_id, output: outcome.result });
    }
    if (result.text && !result.text.endsWith("\n")) {
      result.text += "\n\n";
      onEvent?.({ type: "text", delta: "\n\n" });
    }
  }
  result.costUsd = cost(model, result.inputTokens, result.outputTokens);
  return result;
}

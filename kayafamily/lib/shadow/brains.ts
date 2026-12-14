import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { TOOLS, inputSchema, runTool, type ToolContext } from "./tools";
import { claudeCodeReady, codexReady, thinkClaudeCode, thinkCodex } from "./cli";
import { thinkCompatible } from "./compat";

export type Provider = "claude-code" | "codex" | "claude" | "openai" | "gemini" | "openrouter" | "custom";
export type Depth = "fast" | "standard" | "deep";

/** Plain-text history in a provider-neutral form: what makes the brain switch lossless. */
export type NeutralMessage = { role: "user" | "assistant"; content: string };

export type BrainEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; label: string; ok: boolean }
  /** The previous brain failed before acting: the UI drops its partial text. */
  | { type: "fallback"; from: Provider; to: Provider; reason: string };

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

export function cost(model: string, input: number, output: number) {
  const [i, o] = PRICES[model] ?? [0, 0];
  return (input * i + output * o) / 1e6;
}

export function effortFor(depth: Depth) {
  return depth === "deep" ? "high" : depth === "fast" ? "low" : "medium";
}

type ProviderDef = {
  id: Provider;
  label: string;
  kind: "subscription" | "api";
  available: () => boolean;
  model: (depth: Depth) => string;
  think: (request: BrainRequest) => Promise<BrainResult>;
};

const env = (key: string) => process.env[key]?.trim() || undefined;

const PROVIDERS: Record<Provider, ProviderDef> = {
  "claude-code": {
    id: "claude-code", label: "Claude (abonnement)", kind: "subscription",
    available: () => claudeCodeReady(),
    model: () => env("SHADOW_CLAUDE_CODE_MODEL") ?? "opus",
    think: (r) => thinkClaudeCode(r),
  },
  codex: {
    id: "codex", label: "Codex (abonnement)", kind: "subscription",
    available: () => codexReady(),
    model: () => env("SHADOW_CODEX_MODEL") ?? "gpt-6.3-astra",
    think: (r) => thinkCodex(r),
  },
  claude: {
    id: "claude", label: "Claude (clé API)", kind: "api",
    available: () => Boolean(env("ANTHROPIC_API_KEY")),
    model: (depth) => {
      const base = env("SHADOW_CLAUDE_MODEL") ?? "claude-opus-5-5";
      if (depth === "deep") return env("SHADOW_CLAUDE_DEEP_MODEL") ?? base;
      if (depth === "fast") return env("SHADOW_CLAUDE_FAST_MODEL") ?? base;
      return base;
    },
    think: (r) => thinkClaude(r),
  },
  openai: {
    id: "openai", label: "OpenAI (clé API)", kind: "api",
    available: () => Boolean(env("OPENAI_API_KEY")),
    model: (depth) => (depth === "fast" ? env("SHADOW_OPENAI_FAST_MODEL") : undefined) ?? env("SHADOW_OPENAI_MODEL") ?? "gpt-6.3-astra",
    think: (r) => thinkOpenAI(r),
  },
  gemini: {
    id: "gemini", label: "Gemini (clé API)", kind: "api",
    available: () => Boolean(env("GEMINI_API_KEY")),
    model: (depth) => depth === "fast" ? env("SHADOW_GEMINI_FAST_MODEL") ?? "gemini-3.8-flash" : env("SHADOW_GEMINI_MODEL") ?? "gemini-4-argon",
    think: (r) => thinkCompatible(r, { provider: "gemini", baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/", apiKey: env("GEMINI_API_KEY")! }),
  },
  openrouter: {
    id: "openrouter", label: "OpenRouter (clé API)", kind: "api",
    available: () => Boolean(env("OPENROUTER_API_KEY")),
    model: (depth) => depth === "fast" ? env("SHADOW_OPENROUTER_FAST_MODEL") ?? env("SHADOW_OPENROUTER_MODEL") ?? "openrouter/auto" : env("SHADOW_OPENROUTER_MODEL") ?? "openrouter/auto",
    think: (r) => thinkCompatible(r, {
      provider: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: env("OPENROUTER_API_KEY")!,
      headers: { "X-Title": "KayaFamily", "HTTP-Referer": env("KAYAFAMILY_URL") ?? "https://kayafamily.kayaxstudio.com" },
    }),
  },
  custom: {
    id: "custom", label: `${env("SHADOW_CUSTOM_LABEL") ?? "API gratuite"} (compatible OpenAI)`, kind: "api",
    available: () => Boolean(env("SHADOW_CUSTOM_BASE_URL") && env("SHADOW_CUSTOM_MODEL")),
    model: () => env("SHADOW_CUSTOM_MODEL") ?? "",
    think: (r) => thinkCompatible(r, { provider: "custom", baseURL: env("SHADOW_CUSTOM_BASE_URL")!, apiKey: env("SHADOW_CUSTOM_API_KEY") ?? "none" }),
  },
};

const DEFAULT_ORDER: Provider[] = ["claude-code", "codex", "claude", "openai", "gemini", "openrouter", "custom"];

export function isProvider(value: unknown): value is Provider {
  return typeof value === "string" && value in PROVIDERS;
}

/** Every brain in fallback order (SHADOW_BRAIN_ORDER), configured or not. */
export function providerOrder(): Provider[] {
  const listed = (env("SHADOW_BRAIN_ORDER") ?? "").split(",").map((s) => s.trim()).filter(isProvider);
  return [...new Set([...listed, ...DEFAULT_ORDER])];
}

export function availableProviders(): Provider[] {
  return providerOrder().filter((p) => PROVIDERS[p].available());
}

export function providerInfo(id: Provider) {
  const def = PROVIDERS[id] ?? PROVIDERS.custom;
  return { id, label: def.label, kind: def.kind, available: def.available() };
}

export function modelFor(provider: Provider, depth: Depth) {
  return PROVIDERS[provider].model(depth);
}

const LABELS: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "gpt-6.3-astra": "GPT-6.3 Astra",
  opus: "Claude Opus",
  sonnet: "Claude Sonnet",
  "gemini-4-argon": "Gemini 4 Argon",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "openrouter/auto": "OpenRouter Auto",
};

export function modelLabel(model: string) {
  return LABELS[model] ?? model;
}

export async function think(provider: Provider, request: BrainRequest): Promise<BrainResult> {
  return PROVIDERS[provider].think(request);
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
  const effort = effortFor(depth);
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
  const effort = effortFor(depth);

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

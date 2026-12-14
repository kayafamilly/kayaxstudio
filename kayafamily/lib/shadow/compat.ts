import OpenAI from "openai";
import type { BrainRequest, BrainResult, Provider } from "./brains";
import { cost, effortFor, modelFor } from "./brains";
import { TOOLS, inputSchema, runTool } from "./tools";

type Endpoint = { provider: Provider; baseURL: string; apiKey: string; headers?: Record<string, string> };

const MAX_STEPS = 12;

/**
 * Chat Completions loop for every OpenAI-compatible endpoint: Gemini, OpenRouter and any
 * free or self-hosted API. Tool calls are accumulated from the stream, run locally, then fed back.
 */
export async function thinkCompatible({ system, history, depth, ctx, onEvent, tools = true, signal }: BrainRequest, endpoint: Endpoint): Promise<BrainResult> {
  const client = new OpenAI({ baseURL: endpoint.baseURL, apiKey: endpoint.apiKey, defaultHeaders: endpoint.headers, maxRetries: 1 });
  const model = modelFor(endpoint.provider, depth);
  const toolDefs: OpenAI.Chat.Completions.ChatCompletionTool[] = tools
    ? TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: inputSchema(t.schema) } }))
    : [];
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    ...history.map((m) => ({ role: m.role, content: m.content }) as OpenAI.Chat.Completions.ChatCompletionMessageParam),
  ];
  const result: BrainResult = { text: "", toolCalls: [], provider: endpoint.provider, model, inputTokens: 0, outputTokens: 0, costUsd: 0 };

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await client.chat.completions.create({
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      ...(toolDefs.length ? { tools: toolDefs, tool_choice: "auto" as const } : {}),
      ...(endpoint.provider === "gemini" ? { reasoning_effort: effortFor(depth) } : {}),
    }, { signal });

    let content = "";
    const calls = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      if (chunk.usage) {
        result.inputTokens += chunk.usage.prompt_tokens ?? 0;
        result.outputTokens += chunk.usage.completion_tokens ?? 0;
      }
      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        content += delta.content;
        result.text += delta.content;
        onEvent?.({ type: "text", delta: delta.content });
      }
      for (const call of delta.tool_calls ?? []) {
        const current = calls.get(call.index) ?? { id: "", name: "", args: "" };
        if (call.id) current.id = call.id;
        if (call.function?.name) current.name += call.function.name;
        if (call.function?.arguments) current.args += call.function.arguments;
        calls.set(call.index, current);
      }
    }
    if (calls.size === 0) break;

    const list = [...calls.values()].map((c, i) => ({ ...c, id: c.id || `call_${step}_${i}` }));
    messages.push({
      role: "assistant",
      content: content || null,
      tool_calls: list.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" } })),
    });
    for (const call of list) {
      let args: unknown = null;
      try { args = JSON.parse(call.args || "{}"); } catch { args = null; }
      const outcome = args === null
        ? { ok: false, label: call.name, result: JSON.stringify({ error: "INVALID_JSON" }) }
        : runTool(call.name, args, ctx);
      result.toolCalls.push({ name: call.name, label: outcome.label, ok: outcome.ok });
      onEvent?.({ type: "tool", name: call.name, label: outcome.label, ok: outcome.ok });
      messages.push({ role: "tool", tool_call_id: call.id, content: outcome.result });
    }
    if (result.text && !result.text.endsWith("\n")) {
      result.text += "\n\n";
      onEvent?.({ type: "text", delta: "\n\n" });
    }
  }
  result.costUsd = cost(model, result.inputTokens, result.outputTokens);
  return result;
}

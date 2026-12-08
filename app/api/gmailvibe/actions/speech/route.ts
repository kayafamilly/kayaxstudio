import { withGmailRequest } from "@/app_store/gmailvibe/gmail-request";
import { GoogleGenAI } from "@google/genai";
import { NextRequest } from "next/server";
import { z } from "zod";
import { gmailActionSpeechText } from "@/app_store/gmailvibe/actions-server";
import { strictSameOrigin } from "@/app_store/gmailvibe/http";
import { boundedJson } from "@/app_store/vibetest/http";
import { keyForGmailVibeSpeech } from "@/app_store/gmailvibe/live-server";

export const runtime = "nodejs";

const schema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
  phase: z.enum(["readback", "prompt", "result"]),
  locale: z.enum(["fr", "en"]),
  chunkIndex: z.number().int().min(0).max(100).default(0),
});

function speechChunks(value: string): string[] {
  const chunks: string[] = [];
  let remaining = value.trim();
  while (remaining) {
    if (remaining.length <= 2_800) { chunks.push(remaining); break; }
    let end = remaining.lastIndexOf(" ", 2_800);
    if (end < 1_600) end = 2_800;
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  return chunks;
}

async function handlePOST(request: NextRequest) {
  if (!strictSameOrigin(request)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  let input: z.infer<typeof schema>;
  try { input = schema.parse(await boundedJson(request, 1_024)); }
  catch { return Response.json({ error: "INVALID_REQUEST" }, { status: 400 }); }

  let text: string;
  let chunkCount: number;
  try {
    const chunks = speechChunks(gmailActionSpeechText(request.cookies.get("gmailvibe_session")?.value, input.id, input.phase, input.locale));
    if (input.chunkIndex >= chunks.length || chunks.length > 100) throw new Error("INVALID_CHUNK");
    text = chunks[input.chunkIndex];
    chunkCount = chunks.length;
  }
  catch { return Response.json({ error: "ACTION_UNAVAILABLE" }, { status: 409 }); }

  let key: string;
  try { key = await keyForGmailVibeSpeech(request); }
  catch (error) {
    const code = error instanceof Error ? error.message : "SPEECH_UNAVAILABLE";
    return Response.json({ error: code }, { status: /ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED/.test(code) ? 403 : 503 });
  }
  const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1beta", timeout: 30_000 } });
  let lastError: unknown;
  for (const model of ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"]) {
    try {
      const interaction = await ai.interactions.create({
      model,
      input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: "calm, clear and precise" }] }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: "Kore" }] },
      });
      if (!interaction.output_audio?.data) throw new Error("EMPTY_AUDIO");
      const audio = Buffer.from(interaction.output_audio.data, "base64");
      if (audio.length < 44 || audio.length > 32_000_000 || audio.subarray(0, 4).toString("ascii") !== "RIFF") throw new Error("INVALID_AUDIO");
      return new Response(new Uint8Array(audio), {
        headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-GmailVibe-Chunk-Count": String(chunkCount) },
      });
    } catch (error) {
      lastError = error;
      const status = typeof error === "object" && error && "status" in error ? Number(error.status) : undefined;
      console.warn("gmailvibe_action_speech", { phase: input.phase, model, status: status || "unknown", code: error instanceof Error ? error.name : "unknown" });
      if (status && status < 500 && status !== 429) break;
    }
  }
  return Response.json({ error: "SPEECH_UNAVAILABLE", retryable: !(typeof lastError === "object" && lastError && "status" in lastError && Number(lastError.status) < 500) }, { status: 503 });
}

export const POST = withGmailRequest(handlePOST);

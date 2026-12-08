import type { NextRequest } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/app_store/vibetest/http";
import { auth } from "@/lib/auth";
import { getGeminiKey } from "@/lib/labs-account";

export const runtime = "nodejs";
const text = z.object({ text: z.string().min(1).max(160_000) }).strict();
const question = z.object({ type: z.literal("noul"), instructions: z.string().min(1).max(400) }).strict();
const media = z.object({
  data: z.string().min(4).max(660_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
const video = media.extend({ type: z.literal("video"), mime_type: z.literal("video/mp4") }).strict();
const audio = media.extend({ type: z.literal("audio"), mime_type: z.literal("audio/aac") }).strict();
const videoPart = z.object({
  inlineData: z.object({ mimeType: z.literal("video/mp4"), data: z.string().min(4).max(1_400_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict(),
  videoMetadata: z.object({ fps: z.number().positive().max(24) }).strict().optional(),
}).strict();
const route = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("generateContent"),
    model: z.enum(["gemini-3.8-flash", "gemini-3.5-flash-lite"]),
    body: z.object({
      systemInstruction: z.object({ parts: z.tuple([text]) }).strict(),
      contents: z.tuple([z.object({ parts: z.tuple([text]).rest(videoPart).refine(parts => parts.length <= 7) }).strict()]),
      generationConfig: z.object({ responseMimeType: z.literal("application/json"), maxOutputTokens: z.union([z.literal(2048), z.literal(8192)]) }).strict(),
    }).strict(),
  }).strict(),
  z.object({
    method: z.literal("embedContent"), model: z.literal("gemini-embedding-2"),
    body: z.object({
      model: z.literal("models/gemini-embedding-2"), outputDimensionality: z.literal(768),
      content: z.object({ parts: z.tuple([z.union([text, z.object({ inlineData: z.object({
        mimeType: z.enum(["image/jpeg", "audio/wav"]), data: z.string().min(4).max(350_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
      }).strict() }).strict()])]) }).strict(),
    }).strict(),
  }).strict(),
  z.object({
    method: z.literal("decisions"), model: z.literal("gemini-decision-1"),
    body: z.object({
      model: z.literal("gemini-decision-1"),
      input: z.union([z.tuple([video]), z.tuple([video, audio])]),
      questions: z.object({ relevance: question, intelligibility: question, legibility: question,
        speechPresent: question.optional(), titlePresent: question.optional() }).strict(),
    }).strict(),
  }).strict(),
]);

const response = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

async function readBody(request: NextRequest): Promise<unknown> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > 8_560_000) return null;
      chunks.push(chunk.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request) || !request.headers.get("content-type")?.startsWith("application/json")) return response({}, 403);
  const user = (await auth.api.getSession({ headers: request.headers }))?.user;
  if (!user) return response({ error: "VIDEO_ACCOUNT_REQUIRED" }, 401);
  if (!user.emailVerified) return response({ error: "EMAIL_NOT_VERIFIED" }, 403);
  const key = getGeminiKey(user.id, "oneforallvideo");
  if (!key) return response({ error: "API_KEY_REQUIRED" }, 403);
  const parsed = route.safeParse(await readBody(request).catch(() => null));
  if (!parsed.success) return response({}, 400);
  const { model, method, body } = parsed.data;
  try {
    const endpoint = method === "decisions" ? "decisions" : `models/${model}:${method}`;
    const reply = await fetch(`https://generativelanguage.googleapis.com/v1beta/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(85_000)]),
    });
    if (reply.ok) return response(await reply.json());
    if (reply.status === 429) {
      const data = await reply.json().catch(() => null);
      const details = z.array(z.object({retryDelay:z.string().optional(),violations:z.array(z.object({quotaId:z.string().optional()})).optional()})).safeParse(data?.error?.details);
      const items = details.success ? details.data : [];
      const daily = items.some(d=>d.violations?.some(v=>/perday/i.test(v.quotaId ?? '')));
      const delay = Number(reply.headers.get('retry-after')) || Number.parseFloat(items.find(d=>d.retryDelay)?.retryDelay ?? '');
      return response(!daily && delay > 0 && delay <= 120 ? {retryAfterSeconds:delay} : {},429);
    }
    await reply.body?.cancel().catch(() => {});
    return response({}, [401, 403, 404, 429, 500, 502, 503, 504].includes(reply.status) ? reply.status : 422);
  } catch { return response({}, 503); }
}

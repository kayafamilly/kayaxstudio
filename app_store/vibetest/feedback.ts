import { ApiError, ThinkingLevel, type Models } from "@google/genai";
import { z } from "zod";
import { FLASH_LITE_MODEL, FLASH_MODELS, isRedirectedFlashModel } from "./flash-models";
import { isGeminiQuota, KnownDailyGeminiQuota } from "./provider-quota";
import type { InterviewFeedback, TranscriptTurn } from "./types";

const FALLBACK_DELAY_MS = 4_000;
const REPORT_TIMEOUT_MS = 28_000;
// The pitch review is short and structured. Reach Flash-Lite before slower fallbacks can use its deadline.
const PITCH_MODELS = [FLASH_MODELS[0], FLASH_LITE_MODEL, ...FLASH_MODELS.slice(1).filter((model) => model !== FLASH_LITE_MODEL)];

const claimSchema = z.object({
  title: z.string().trim().min(1).max(120),
  evidence: z.string().trim().min(1).max(500),
});
const pointSchema = claimSchema.extend({ advice: z.string().trim().min(1).max(500) });

const reportSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  strengths: z.array(pointSchema).max(3),
  improvements: z.array(pointSchema).max(3),
  nextSteps: z.array(z.string().trim().min(1).max(350)).min(1).max(3),
});

const pitchReportSchema = reportSchema.extend({
  pitch: z.object({
    verdict: z.enum(["convinced", "not_convinced"]),
    rationale: z.string().trim().min(1).max(500),
    completed: z.array(claimSchema).max(3),
    planned: z.array(claimSchema).max(3),
  }),
});

function jsonSchema(schema: typeof reportSchema | typeof pitchReportSchema) {
  const result = z.toJSONSchema(schema, { target: "draft-7" });
  delete result.$schema;
  return result;
}

const reportJsonSchema = jsonSchema(reportSchema);
const pitchReportJsonSchema = jsonSchema(pitchReportSchema);

function quoteText(text: string): string {
  return text.normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

class InvalidReport extends Error {}

function parseReport(text: string, candidateAnswers: string[], businessPitch: boolean): InterviewFeedback {
  let content: unknown;
  try { content = JSON.parse(text); }
  catch { throw new InvalidReport(); }
  const schema = businessPitch ? pitchReportSchema : reportSchema;
  const parsed = schema.safeParse(content);
  if (!parsed.success) throw new InvalidReport();
  const report: InterviewFeedback = parsed.data;
  const { strengths, improvements, pitch } = report;
  for (const { evidence } of [...strengths, ...improvements, ...(pitch?.completed ?? []), ...(pitch?.planned ?? [])]) {
    const quote = quoteText(evidence).replace(/^"|"$/g, "").trim();
    if (!quote || !candidateAnswers.some((answer) => answer.includes(quote))) throw new InvalidReport();
  }
  return report;
}

function category(error: unknown) {
  if (error instanceof InvalidReport) return "invalid";
  if (isGeminiQuota(error)) return "quota";
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 408 || error.status >= 500) return "unavailable";
  }
  if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) return "unavailable";
  if (error instanceof TypeError && /fetch failed|network/i.test(error.message)) return "unavailable";
  return "other";
}

export async function generateInterviewFeedback(
  models: Pick<Models, "generateContent">,
  prompt: string,
  transcript: TranscriptTurn[],
  backupModels?: Pick<Models, "generateContent">,
  businessPitch = false,
) {
  const reportModels = businessPitch ? PITCH_MODELS : FLASH_MODELS;
  const candidateAnswers = transcript.filter((turn) => turn.speaker === "candidate").map((turn) => quoteText(turn.text));
  const controller = new AbortController();
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  let startFallback!: () => void;
  const fallbackReady = new Promise<void>((resolve) => {
    startFallback = resolve;
    fallbackTimer = setTimeout(resolve, FALLBACK_DELAY_MS);
  });
  const deadline = new Promise<never>((_, reject) => {
    deadlineTimer = setTimeout(() => reject(new Error("PROVIDER_BUSY")), REPORT_TIMEOUT_MS);
  });

  async function request(model: string, provider = models) {
    const started = performance.now();
    const signal = isRedirectedFlashModel(model)
      ? AbortSignal.any([controller.signal, AbortSignal.timeout(3_000)])
      : controller.signal;
    try {
      const result = await provider.generateContent({
        model, contents: prompt,
        config: {
          responseMimeType: "application/json", responseJsonSchema: businessPitch ? pitchReportJsonSchema : reportJsonSchema,
          maxOutputTokens: 3200, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: signal,
        },
      });
      const report = parseReport(result.text || "", candidateAnswers, businessPitch);
      if (!controller.signal.aborted) console.info(`TestMe report generated: model=${model} ms=${Math.round(performance.now() - started)}`);
      return report;
    } catch (error) {
      const failure = signal.aborted ? signal.reason : error;
      if (!controller.signal.aborted && !(failure instanceof KnownDailyGeminiQuota)) console.warn(`TestMe report attempt failed: model=${model} category=${category(failure)} ms=${Math.round(performance.now() - started)}`);
      throw failure;
    }
  }

  async function requestWithQuotaFallback(model: string) {
    try {
      return await request(model);
    } catch (error) {
      if (!backupModels || category(error) !== "quota") throw error;
      controller.signal.throwIfAborted();
      startFallback();
      return request(model, backupModels);
    }
  }

  const primary = requestWithQuotaFallback(reportModels[0]).catch((error: unknown) => {
    if (category(error) === "other") controller.abort(error);
    startFallback();
    throw error;
  });
  const firstFallback = fallbackReady.then(() => {
    controller.signal.throwIfAborted();
    return requestWithQuotaFallback(reportModels[1]);
  });
  const fallback = reportModels.slice(2).reduce((previous, model) => previous.catch((error: unknown) => {
    if (category(error) === "other") throw error;
    controller.signal.throwIfAborted();
    return requestWithQuotaFallback(model);
  }), firstFallback);

  try {
    return await Promise.race([Promise.any([primary, fallback]), deadline]);
  } catch (error) {
    if (!(error instanceof AggregateError)) throw error;
    const categories = error.errors.map(category);
    if (categories.includes("other")) throw new Error("SERVICE_UNAVAILABLE");
    if (categories.includes("unavailable")) throw new Error("PROVIDER_BUSY");
    if (categories.includes("invalid")) throw new Error("FEEDBACK_FAILED");
    throw new Error("PROVIDER_QUOTA");
  } finally {
    clearTimeout(fallbackTimer);
    clearTimeout(deadlineTimer);
    controller.abort();
    startFallback();
  }
}

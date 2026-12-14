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

const quote = z.string().trim().max(500);

/** TestMyLanguage: the observed level is indicative, never a certification. */
export const languageReportSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  observedLevel: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
  confidence: z.enum(["low", "medium", "high"]),
  strengths: z.array(pointSchema).max(3),
  corrections: z.array(z.object({
    said: quote.min(1),
    better: z.string().trim().min(1).max(300),
    explanation: z.string().trim().min(1).max(400),
  })).max(6),
  vocabulary: z.array(z.object({ term: z.string().trim().min(1).max(80), translation: z.string().trim().min(1).max(160) })).max(8),
  nextFocus: z.array(z.string().trim().min(1).max(300)).min(1).max(3),
});

/** TestOnMySubject: qualitative, without a grade. An empty evidence means « not addressed ». */
export const subjectReportSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  mastered: z.array(z.object({ notion: z.string().trim().min(1).max(160), evidence: quote.min(1) })).max(6),
  toReview: z.array(z.object({
    notion: z.string().trim().min(1).max(160),
    evidence: quote,
    missing: z.string().trim().min(1).max(400),
    reread: z.string().trim().min(1).max(300),
  })).max(6),
  questions: z.array(z.object({
    question: z.string().trim().min(1).max(400),
    assessment: z.enum(["solid", "partial", "incorrect", "unanswered"]),
    evidence: quote,
  })).max(15),
  revisionPlan: z.array(z.string().trim().min(1).max(350)).min(1).max(3),
});

export type ReportKind = "interview" | "pitch" | "language" | "subject";
const schemas = { interview: reportSchema, pitch: pitchReportSchema, language: languageReportSchema, subject: subjectReportSchema } as const;

function jsonSchema(schema: z.ZodType) {
  const result = z.toJSONSchema(schema, { target: "draft-7" });
  delete result.$schema;
  return result;
}

const reportJsonSchemas = Object.fromEntries(Object.entries(schemas).map(([kind, schema]) => [kind, jsonSchema(schema)])) as Record<ReportKind, object>;

function quoteText(text: string): string {
  return text.normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

class InvalidReport extends Error {}

function toFeedback(kind: ReportKind, data: unknown): { report: InterviewFeedback; quotes: string[]; optional: string[] } {
  if (kind === "language") {
    const { summary, observedLevel, confidence, strengths, corrections, vocabulary, nextFocus } = data as z.infer<typeof languageReportSchema>;
    return {
      report: { summary, strengths, improvements: [], nextSteps: nextFocus, language: { observedLevel, confidence, corrections, vocabulary } },
      quotes: [...strengths.map((point) => point.evidence), ...corrections.map((item) => item.said)], optional: [],
    };
  }
  if (kind === "subject") {
    const { summary, mastered, toReview, questions, revisionPlan } = data as z.infer<typeof subjectReportSchema>;
    return {
      report: { summary, strengths: [], improvements: [], nextSteps: revisionPlan, subject: { mastered, toReview, questions } },
      quotes: mastered.map((item) => item.evidence),
      optional: [...toReview.map((item) => item.evidence), ...questions.map((item) => item.evidence)],
    };
  }
  const report = data as InterviewFeedback;
  const { strengths, improvements, pitch } = report;
  return { report, quotes: [...strengths, ...improvements, ...(pitch?.completed ?? []), ...(pitch?.planned ?? [])].map((point) => point.evidence), optional: [] };
}

function parseReport(text: string, candidateAnswers: string[], kind: ReportKind): InterviewFeedback {
  let content: unknown;
  try { content = JSON.parse(text); }
  catch { throw new InvalidReport(); }
  const parsed = schemas[kind].safeParse(content);
  if (!parsed.success) throw new InvalidReport();
  const { report, quotes, optional } = toFeedback(kind, parsed.data);
  const found = (evidence: string) => {
    const quote = quoteText(evidence).replace(/^"|"$/g, "").trim();
    return Boolean(quote) && candidateAnswers.some((answer) => answer.includes(quote));
  };
  // Every quote must come from the learner's own answers; optional quotes may be empty (« not addressed »).
  if (!quotes.every(found) || !optional.every((evidence) => !evidence.trim() || found(evidence))) throw new InvalidReport();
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
  kindOrPitch: ReportKind | boolean = "interview",
) {
  const kind: ReportKind = kindOrPitch === true ? "pitch" : kindOrPitch === false ? "interview" : kindOrPitch;
  const reportModels = kind === "pitch" ? PITCH_MODELS : FLASH_MODELS;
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
          responseMimeType: "application/json", responseJsonSchema: reportJsonSchemas[kind],
          maxOutputTokens: 3200, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: signal,
        },
      });
      const report = parseReport(result.text || "", candidateAnswers, kind);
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

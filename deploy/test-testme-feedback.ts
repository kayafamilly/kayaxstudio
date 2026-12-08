import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { ApiError, GenerateContentResponse, type GenerateContentParameters } from "@google/genai";
import { generateInterviewFeedback } from "../app_store/vibetest/feedback";
import { MAX_FEEDBACK_TURNS, MAX_FEEDBACK_TURN_LENGTH, prepareFeedbackTranscript } from "../app_store/vibetest/feedback-transcript";
import { errorResponse } from "../app_store/vibetest/http";
import { KnownDailyGeminiQuota, tryGeminiKeys, withGeminiQuota } from "../app_store/vibetest/provider-quota";
import type { TranscriptTurn } from "../app_store/vibetest/types";

const transcript: TranscriptTurn[] = [
  { speaker: "candidate", text: "J’ai suivi le taux d’erreur chaque heure." },
  { speaker: "recruiter", text: "Comment avez-vous géré le budget ?" },
];
const feedback = {
  summary: "Le déploiement s’appuyait sur un suivi régulier.",
  strengths: [{
    title: "Suivi des risques",
    evidence: "J'ai suivi le taux d'erreur chaque heure.",
    advice: "Reliez cette mesure à une décision de déploiement.",
  }],
  improvements: [],
  nextSteps: ["Préparez un exemple de décision prise à partir d’un indicateur."],
};
const primaryModel = "gemini-3.8-flash";
const standbyModel = "gemini-3.7-flash";
const stableModel = "gemini-3.6-flash";
const olderModel = "gemini-3.5-flash";
const liteModel = "gemini-3.5-flash-lite";
const expectedModelOrder = [primaryModel, standbyModel, stableModel, olderModel, liteModel];

test("fits long conversations to the feedback request limits", () => {
  const previousTurns = Array.from({ length: MAX_FEEDBACK_TURNS }, (_, index): TranscriptTurn =>
    ({ speaker: "recruiter", text: `Question ${index}` }));
  const answer: TranscriptTurn = { speaker: "candidate", text: `  ${"a".repeat(MAX_FEEDBACK_TURN_LENGTH + 1)}  ` };
  const turns = prepareFeedbackTranscript([...previousTurns, answer, { speaker: "candidate", text: "  " }]);
  assert.equal(turns.length, MAX_FEEDBACK_TURNS);
  assert.deepEqual(turns[0], previousTurns[1]);
  assert.deepEqual(turns.at(-1), { speaker: "candidate", text: "a".repeat(MAX_FEEDBACK_TURN_LENGTH) });
});

function response(body: unknown) {
  const result = new GenerateContentResponse();
  result.candidates = [{ content: { parts: [{ text: JSON.stringify(body) }] } }];
  return result;
}

test("returns a grounded result from the primary without a standby request", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const generateContent = context.mock.fn(async () => response(feedback));
  assert.deepEqual(await generateInterviewFeedback({ generateContent }, "prompt", transcript), feedback);
  context.mock.timers.tick(30_000);
  assert.equal(generateContent.mock.callCount(), 1);
});

test("Business Pitch requires a verdict and candidate evidence for completed work and plans", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const rideShare: TranscriptTurn[] = [
    { speaker: "candidate", text: "Nous avons publié un prototype sur un trajet. Nous prévoyons de tester les QR codes dans les auberges." },
    { speaker: "recruiter", text: "Combien de voyageurs ont effectivement partagé un véhicule ?" },
    { speaker: "candidate", text: "Nous n’avons pas encore mesuré les trajets partagés." },
  ];
  const report = {
    summary: "RideShare a publié un prototype. Le test en auberge reste à faire.",
    strengths: [],
    improvements: [],
    nextSteps: ["Mesurez les trajets réellement partagés sur le trajet couvert."],
    pitch: {
      verdict: "not_convinced",
      rationale: "Le jury attend un premier résultat sur les trajets effectivement partagés.",
      completed: [{ title: "Prototype publié", evidence: "Nous avons publié un prototype sur un trajet." }],
      planned: [{ title: "Test des QR codes", evidence: "Nous prévoyons de tester les QR codes dans les auberges." }],
    },
  };
  const generateContent = context.mock.fn(async ({ model, config }: GenerateContentParameters) => {
    const schema = config?.responseJsonSchema as { required?: string[] } | undefined;
    assert.ok(schema?.required?.includes("pitch"));
    if (model === primaryModel) return response(feedback);
    if (model === liteModel) return response({
      ...report,
      pitch: { ...report.pitch, completed: [{ title: "Trajets", evidence: rideShare[1].text }] },
    });
    return response(report);
  });
  assert.deepEqual(await generateInterviewFeedback({ generateContent }, "pitch", rideShare, undefined, true), report);
  assert.deepEqual(generateContent.mock.calls.map(({ arguments: [input] }) => input.model), [primaryModel, liteModel, standbyModel]);
});

test("starts the standby after four seconds and cancels the stalled primary", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: GenerateContentParameters[] = [];
  const result = generateInterviewFeedback({
    generateContent: async (params) => {
      calls.push(params);
      if (params.model === standbyModel) return response(feedback);
      return new Promise((_, reject) => params.config?.abortSignal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
    },
  }, "prompt", transcript);
  context.mock.timers.tick(3_999);
  assert.deepEqual(calls.map(({ model }) => model), [primaryModel]);
  context.mock.timers.tick(1);
  assert.deepEqual(await result, feedback);
  assert.deepEqual(calls.map(({ model }) => model), [primaryModel, standbyModel]);
  assert.equal(calls[0].config?.abortSignal?.aborted, true);
});

test("discards an observation that quotes the recruiter and tries the standby immediately", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const generateContent = context.mock.fn(async ({ model }: GenerateContentParameters) => {
    if (model === standbyModel) return response(feedback);
    return response({ ...feedback, strengths: [{ ...feedback.strengths[0], evidence: transcript[1].text }] });
  });
  assert.deepEqual(await generateInterviewFeedback({ generateContent }, "prompt", transcript), feedback);
  assert.deepEqual(generateContent.mock.calls.map(({ arguments: [input] }) => input.model), [primaryModel, standbyModel]);
});

test("maps a provider outage and stops waiting at the shared deadline", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: GenerateContentParameters[] = [];
  const result = generateInterviewFeedback({
    generateContent: async (params) => {
      calls.push(params);
      if (params.model === primaryModel) throw new ApiError({ status: 503, message: "Service unavailable" });
      return new Promise(() => {});
    },
  }, "prompt", transcript);
  const failed = assert.rejects(result, (error) => {
    assert.equal((error as Error).message, "PROVIDER_BUSY");
    assert.equal(errorResponse(error).status, 503);
    return true;
  });
  await setImmediate();
  assert.deepEqual(calls.map(({ model }) => model), [primaryModel, standbyModel]);
  context.mock.timers.tick(28_000);
  await failed;
  assert.ok(calls.every(({ config }) => config?.abortSignal?.aborted));
});

test("keeps quota failures distinct and avoids a duplicate request for rejected credentials", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const attempts = context.mock.fn(async (_params: GenerateContentParameters) => { throw new ApiError({ status: 429, message: "Quota exhausted" }); });
  await assert.rejects(generateInterviewFeedback({ generateContent: attempts }, "prompt", transcript), { message: "PROVIDER_QUOTA" });
  assert.deepEqual(attempts.mock.calls.map(({ arguments: [input] }) => input.model), expectedModelOrder);
  const rejected = context.mock.fn(async () => { throw new ApiError({ status: 401, message: "Invalid credentials" }); });
  await assert.rejects(generateInterviewFeedback({ generateContent: rejected }, "prompt", transcript), { message: "SERVICE_UNAVAILABLE" });
  assert.equal(rejected.mock.callCount(), 1);
});

test("reaches Flash-Lite in the configured order when the preceding models hit quota", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const generateContent = context.mock.fn(async ({ model }: GenerateContentParameters) => {
    if (model === liteModel) return response(feedback);
    throw new ApiError({ status: 429, message: "Quota exhausted" });
  });
  assert.deepEqual(await generateInterviewFeedback({ generateContent }, "prompt", transcript), feedback);
  assert.deepEqual(generateContent.mock.calls.map(({ arguments: [input] }) => input.model), expectedModelOrder);
});

test("retries the same report models with a backup credential after a quota error", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const attempts = context.mock.fn(async (_params: GenerateContentParameters) => {
    throw new ApiError({ status: 429, message: "Quota exhausted" });
  });
  const backup = context.mock.fn(async ({ model }: GenerateContentParameters) => {
    if (model !== stableModel) throw new ApiError({ status: 429, message: "Quota exhausted" });
    return response(feedback);
  });
  assert.deepEqual(await generateInterviewFeedback({ generateContent: attempts }, "prompt", transcript, { generateContent: backup }), feedback);
  assert.deepEqual(attempts.mock.calls.map(({ arguments: [input] }) => input.model), [primaryModel, standbyModel, stableModel]);
  assert.deepEqual(backup.mock.calls.map(({ arguments: [input] }) => input.model), [primaryModel, standbyModel, stableModel]);
  assert.ok(backup.mock.calls.every(({ arguments: [input] }) => input.config?.abortSignal?.aborted));
});

test("remembers a confirmed daily quota for the provider model until its retry time", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: 0 });
  const daily = new ApiError({ status: 429, message: JSON.stringify({ error: { details: [
    { violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
    { retryDelay: "60s" },
  ] } }) });
  const call = context.mock.fn(async () => "available");
  await assert.rejects(withGeminiQuota("first-test-key", primaryModel, async () => { throw daily; }), daily);
  await assert.rejects(withGeminiQuota("first-test-key", standbyModel, call), KnownDailyGeminiQuota);
  assert.equal(call.mock.callCount(), 0);
  assert.equal(await withGeminiQuota("second-test-key", standbyModel, call), "available");
  assert.equal(await withGeminiQuota("first-test-key", liteModel, call), "available");
  context.mock.timers.tick(60_000);
  assert.equal(await withGeminiQuota("first-test-key", primaryModel, call), "available");
});

test("checks the other key on quota without caching unclassified throttling", async (context) => {
  const busy = new ApiError({ status: 429, message: "Rate limit" });
  const issue = context.mock.fn(async (key: string) => {
    if (key === "primary-test-key") throw busy;
    return "available";
  });
  const request = (key: string) => withGeminiQuota(key, primaryModel, () => issue(key));
  await assert.rejects(tryGeminiKeys("primary-test-key", undefined, request), busy);
  assert.equal(await tryGeminiKeys("primary-test-key", "backup-test-key", request), "available");
  assert.deepEqual(issue.mock.calls.map(({ arguments: [key] }) => key), ["primary-test-key", "primary-test-key", "backup-test-key"]);
});

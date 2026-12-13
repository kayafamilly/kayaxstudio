import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { InteractionStatus, LiveServerMessage, type Session } from "@google/genai";
import { VibeTestLive } from "../app_store/vibetest/live";
import { GEMINI_4_LIVE } from "../app_store/vibetest/live-models";
import { drawTopics, languagePrompt, languageSilenceMs } from "../app_store/vibetest/language-server";
import { clearLanguageProgress, closeLanguageProgress, languageMemory, languageProgressSummary, recordLanguageSession } from "../app_store/vibetest/language-progress";
import { practiceSchema } from "../app_store/vibetest/practice-server";
import { getPrepared, issueInitialLiveToken, liveChain, liveDescriptor, makeFeedback, preparePractice, recoverPrepared, sealPrepared } from "../app_store/vibetest/server";
import { languageTopics } from "../app_store/vibetest/topics";
import { practiceLanguageCodes } from "../app_store/vibetest/languages";
import type { Practice } from "../app_store/vibetest/practice";

const folder = mkdtempSync(path.join(tmpdir(), "testme-language-"));
process.env.VIBETEST_DB_PATH = path.join(folder, "vibetest.sqlite");
process.env.VIBETEST_SIGNING_SECRET ||= "test-secret-for-testme-language-0123456789";
test.after(() => {
  closeLanguageProgress();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

type LanguagePractice = Extract<Practice, { category: "test-my-language" }>;
const spanish = (overrides: Partial<LanguagePractice> = {}): LanguagePractice => ({
  category: "test-my-language", targetLanguage: "es", level: "B1", supportLanguage: "fr", topics: ["food", "holidays", "work-studies"], ...overrides,
});

test("validates languages, levels and correction languages", () => {
  assert.equal(practiceLanguageCodes.length, 20);
  assert.ok(practiceSchema.safeParse({ category: "test-my-language", targetLanguage: "zh-Hans", level: "unknown", supportLanguage: "en" }).success);
  for (const invalid of [{ targetLanguage: "xx" }, { level: "B3" }, { supportLanguage: "es" }]) {
    assert.equal(practiceSchema.safeParse({ category: "test-my-language", targetLanguage: "es", level: "A2", supportLanguage: "fr", ...invalid }).success, false);
  }
  assert.equal(practiceSchema.safeParse({ ...spanish(), topics: ["not-a-topic"] }).success, false);
});

test("draws three distinct topics accessible at the level and avoids recent ones", () => {
  assert.ok(languageTopics.length >= 60);
  for (let round = 0; round < 50; round++) {
    const topics = drawTopics("A1");
    assert.equal(new Set(topics).size, 3);
    assert.ok(topics.every((id) => languageTopics.find((topic) => topic.id === id)?.min === "A1"));
  }
  const unknown = drawTopics("unknown");
  assert.ok(unknown.every((id) => ["A1", "A2"].includes(languageTopics.find((topic) => topic.id === id)!.min)));
  const recent = new Set(languageTopics.filter((topic) => topic.min === "A1").slice(0, 7).map((topic) => topic.id));
  for (let round = 0; round < 30; round++) assert.ok(drawTopics("A1", recent).every((id) => !recent.has(id)));
  assert.equal(languageSilenceMs("A2"), 1500);
  assert.equal(languageSilenceMs("B2"), 1200);
  assert.equal(languageSilenceMs("C1"), 900);
  assert.equal(languageSilenceMs("unknown"), 1500);
});

test("the teacher prompt speaks the target language and corrects in the chosen one", () => {
  const prompt = languagePrompt(spanish({ memory: { sessions: 2, observedLevel: "A2", focus: ["ser et estar"], recurring: [] } }), [], false);
  assert.match(prompt, /Spanish teacher/);
  assert.match(prompt, /which are in French/);
  assert.match(prompt, /Food|Meals and cooking/);
  assert.match(prompt, /ser et estar/);
  assert.doesNotMatch(prompt, /record_mistake/);
  assert.match(languagePrompt(spanish({ targetLanguage: "fr" }), [], true), /which are in French[\s\S]*record_mistake/);
});

test("Gemini 4 Live token for TestMyLanguage: LOW thinking, level silence, 5-minute session, optional record_mistake", async (context) => {
  const setups: Array<{ generationConfig: { thinkingConfig?: { thinkingLevel: string } }; realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: number } }; tools: Array<{ functionDeclarations: Array<{ name: string; behavior: string }> }> }> = [];
  const bodies: Array<{ expireTime?: string }> = [];
  context.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    setups.push(body.bidiGenerateContentSetup);
    return Response.json({ name: "auth_tokens/test" });
  });
  const { id } = preparePractice("language-visitor", "fr", spanish({ level: "C1" }));
  const prepared = getPrepared(id, "language-visitor");
  assert.ok(prepared);
  delete process.env.TESTME_RECORD_MISTAKE_ENABLED;
  assert.equal((await issueInitialLiveToken(prepared, "test-key", undefined, liveChain(true))).model, GEMINI_4_LIVE);
  assert.equal(setups[0].generationConfig.thinkingConfig?.thinkingLevel, "LOW");
  assert.equal(setups[0].realtimeInputConfig.automaticActivityDetection.silenceDurationMs, 900);
  assert.deepEqual(setups[0].tools[0].functionDeclarations.map((tool) => tool.name), ["finish_interview"]);
  process.env.TESTME_RECORD_MISTAKE_ENABLED = "1";
  try {
    await issueInitialLiveToken(prepared, "test-key", undefined, liveChain(true));
  } finally { delete process.env.TESTME_RECORD_MISTAKE_ENABLED; }
  assert.deepEqual(setups[1].tools[0].functionDeclarations.map(({ name, behavior }) => ({ name, behavior })),
    [{ name: "finish_interview", behavior: "NON_BLOCKING" }, { name: "record_mistake", behavior: "NON_BLOCKING" }]);
  const descriptor = liveDescriptor(prepared, GEMINI_4_LIVE);
  assert.equal(descriptor.maxSeconds, 320);
  assert.equal(descriptor.notice?.atSeconds, 240);
  assert.match(descriptor.notice?.text || "", /60 seconds/);
  assert.match(descriptor.opening, /Spanish/);
});

test("recovery tokens carry TestMyLanguage and refuse SocialMe", () => {
  const { id } = preparePractice("language-recovery", "en", spanish());
  const prepared = getPrepared(id, "language-recovery");
  assert.ok(prepared);
  const token = sealPrepared({ ...prepared, startedAt: Date.now() }, id);
  const other = "00000000-0000-4000-8000-000000000001";
  const social = sealPrepared({ ...prepared, startedAt: Date.now(), practice: { category: "social-me", situation: "Une situation de test.", difficulty: "calm", goal: "" } as unknown as Practice }, other);
  const recovered = recoverPrepared(id, "language-recovery", token);
  assert.deepEqual(recovered?.practice, prepared.practice);
  assert.equal(recoverPrepared(other, "language-recovery", social), null);
});

test("progress: write, read, 20 sessions per language, clear", () => {
  for (let index = 0; index < 25; index++) {
    recordLanguageSession("user-progress", "es", { declaredLevel: "B1", observedLevel: index === 24 ? "B2" : "B1", focus: [`point ${index}`], recurring: ["ser → estar"], topics: [`topic-${index}`] }, 1_000 + index);
  }
  recordLanguageSession("user-progress", "de", { declaredLevel: "A2", observedLevel: null, focus: [], recurring: [], topics: [] }, 5_000);
  const { memory, recentTopics } = languageMemory("user-progress", "es");
  assert.equal(memory?.sessions, 20);
  assert.equal(memory?.observedLevel, "B2");
  assert.deepEqual(memory?.focus, ["point 24"]);
  assert.deepEqual([...recentTopics], ["topic-24", "topic-23", "topic-22"]);
  assert.deepEqual(languageProgressSummary("user-progress").map(({ language, sessions, observedLevel }) => ({ language, sessions, observedLevel })),
    [{ language: "de", sessions: 1, observedLevel: null }, { language: "es", sessions: 20, observedLevel: "B2" }]);
  assert.equal(clearLanguageProgress("user-progress", "es"), 20);
  assert.equal(languageMemory("user-progress", "es").memory, undefined);
  assert.equal(clearLanguageProgress("user-progress"), 1);
});

function languageReport(said: string) {
  return {
    summary: "Bonne conversation.", observedLevel: "B1", confidence: "medium",
    strengths: [{ title: "Vocabulaire", evidence: "me gusta cocinar", advice: "Continuez." }],
    corrections: [{ said, better: "fui a la playa", explanation: "Passé simple." }],
    vocabulary: [{ term: "la playa", translation: "la plage" }], nextFocus: ["Le passé simple."],
  };
}

test("the review quotes the learner, then saves progress for accounts only", async (context) => {
  const transcript = [{ speaker: "recruiter" as const, text: "¿Qué hiciste el verano pasado?" }, { speaker: "candidate" as const, text: "Me gusta cocinar y yo va a la playa." }];
  let said = "yo va a la playa";
  context.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(languageReport(said)) }] } }] }));
  for (const [visitor, account] of [["guest-language", undefined], ["account-language", "user-review"]] as const) {
    const { id } = preparePractice(visitor, "fr", spanish(), account);
    const prepared = getPrepared(id, visitor)!;
    prepared.startedAt = Date.now();
    const review = await makeFeedback(prepared, "test-key", transcript, undefined, [{ said: "yo va", better: "yo fui", type: "grammar" }]);
    assert.equal(review.language?.observedLevel, "B1");
    assert.deepEqual(review.nextSteps, ["Le passé simple."]);
  }
  assert.equal(languageMemory("user-review", "es").memory?.sessions, 1);
  assert.equal(languageProgressSummary("guest-language").length, 0);

  said = "una frase que nunca dijo";
  const { id } = preparePractice("invented-quote", "fr", spanish());
  const prepared = getPrepared(id, "invented-quote")!;
  prepared.startedAt = Date.now();
  await assert.rejects(makeFeedback(prepared, "test-key", transcript), /FEEDBACK_FAILED/);
});

function client(context: test.TestContext, lifecycle: "async" | "sync") {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout, clearTimeout } });
  context.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const live = new VibeTestLive("token", GEMINI_4_LIVE, "session", "", {} as MediaStream, {
    onComplete: () => {}, onStatus: () => {}, onFailure: () => {}, onTurn: () => {}, onLevel: () => {},
  }, true, { lifecycle, notice: { atSeconds: 240, text: "[Time notice]" } });
  const sent: unknown[] = [];
  const responses: unknown[] = [];
  const internal = live as unknown as {
    session: Pick<Session, "sendClientContent" | "sendToolResponse">; connected: boolean; modelIdle: boolean;
    noticePending: boolean; onMessage(message: LiveServerMessage): void; sendNoticeWhenIdle(): void;
  };
  internal.session = { sendClientContent: (value) => { sent.push(value); }, sendToolResponse: (value) => { responses.push(value); } };
  internal.connected = true;
  const receive = (message: Partial<LiveServerMessage>) => internal.onMessage(Object.assign(new LiveServerMessage(), message));
  return { live, internal, receive, sent, responses };
}

test("the time notice waits until the teacher is idle and is sent once", (context) => {
  const { internal, receive, sent } = client(context, "async");
  receive({ serverContent: { interactionStatus: InteractionStatus.IN_PROGRESS } });
  internal.noticePending = true;
  internal.sendNoticeWhenIdle();
  assert.equal(sent.length, 0);
  receive({ serverContent: { interactionStatus: InteractionStatus.IDLE } });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { turns: [{ role: "user", parts: [{ text: "[Time notice]" }] }], turnComplete: false });
  receive({ serverContent: { interactionStatus: InteractionStatus.IDLE } });
  assert.equal(sent.length, 1);
});

test("on 3.8 Live the notice waits for turnComplete", (context) => {
  const { internal, receive, sent } = client(context, "sync");
  receive({ serverContent: { modelTurn: { parts: [] } } });
  internal.noticePending = true;
  internal.sendNoticeWhenIdle();
  assert.equal(sent.length, 0);
  receive({ serverContent: { turnComplete: true } });
  assert.equal(sent.length, 1);
});

test("record_mistake calls are answered and kept for the review", (context) => {
  const { live, receive, responses } = client(context, "async");
  receive({ toolCall: { functionCalls: [
    { name: "record_mistake", id: "m1", args: { said: "yo va", better: "yo voy", type: "grammar", note: "ir au présent" } },
    { name: "record_mistake", id: "m2", args: { said: "", better: "x", type: "grammar" } },
  ] } });
  assert.equal(responses.length, 2);
  assert.deepEqual(live.getMistakes(), [{ said: "yo va", better: "yo voy", type: "grammar", note: "ir au présent" }]);
});

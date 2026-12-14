import assert from "node:assert/strict";
import test from "node:test";
import { InteractionStatus, LiveServerMessage, type Session } from "@google/genai";
import { VibeTestLive } from "../app_store/vibetest/live";
import { EXTENDED_LIVE_MODEL, GEMINI_4_LIVE, LIVE_MODELS, STANDARD_LIVE_MODEL, liveLifecycle } from "../app_store/vibetest/live-models";
import { getPrepared, issueInitialLiveToken, liveChain, liveDescriptor, prepareInterview, preparePractice } from "../app_store/vibetest/server";
import { usesGemini4 } from "../app_store/vibetest/flags";

type Setup = {
  model: string;
  generationConfig: { thinkingConfig?: { thinkingLevel: string } };
  realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: number } };
  tools: Array<{ functionDeclarations: Array<{ name: string; behavior: string; parameters?: { required: string[] } }> }>;
};

function captureSetups(context: test.TestContext, reject: (model: string) => number | "timeout" | "quota" | null = () => null) {
  const setups: Setup[] = [];
  context.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const { bidiGenerateContentSetup: setup } = JSON.parse(String(init.body)) as { bidiGenerateContentSetup: Setup };
    setups.push(setup);
    const outcome = reject(setup.model.replace(/^models\//, ""));
    if (outcome === "timeout") throw Object.assign(new Error("The operation timed out"), { name: "TimeoutError" });
    if (outcome === "quota") return Response.json({ error: { code: 429, message: "RESOURCE_EXHAUSTED quota" } }, { status: 429 });
    if (outcome) return Response.json({ error: { code: outcome, message: "Refused for this test" } }, { status: outcome });
    return Response.json({ name: "auth_tokens/test" });
  });
  return setups;
}

async function interview() {
  const { id } = await prepareInterview("gemini4-job", "Chef de projet", "fr", null);
  const prepared = getPrepared(id, "gemini4-job");
  assert.ok(prepared);
  return prepared;
}

function pitch() {
  const { id } = preparePractice("gemini4-pitch", "fr", { category: "business-pitch", projectName: "Atelier solaire", projectStage: "prototype", projectSummary: "Un atelier solaire pour les copropriétés." });
  const prepared = getPrepared(id, "gemini4-pitch");
  assert.ok(prepared);
  return prepared;
}

test("Gemini 4 Live is configured in thinking mode with non-blocking tools for each category", async (context) => {
  const setups = captureSetups(context);
  for (const [prepared, silence] of [[await interview(), 900], [pitch(), 1500]] as const) {
    const result = await issueInitialLiveToken(prepared, "test-key", undefined, liveChain(true));
    assert.equal(result.model, GEMINI_4_LIVE);
    const setup = setups.at(-1)!;
    assert.equal(setup.model, `models/${GEMINI_4_LIVE}`);
    assert.equal(setup.generationConfig.thinkingConfig?.thinkingLevel, "LOW");
    assert.equal(setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs, silence);
    assert.deepEqual(setup.tools[0].functionDeclarations.map(({ name, behavior }) => ({ name, behavior })), [{ name: "finish_interview", behavior: "NON_BLOCKING" }]);
    assert.deepEqual(setup.tools[0].functionDeclarations[0].parameters?.required, ["completed"]);
  }
});

test("every refusal of Gemini 4 Live falls back to 3.8 Extended Thinking, then 3.8 Live", async (context) => {
  const prepared = pitch();
  for (const failure of [400, 403, 404, 503, "timeout", "quota"] as const) {
    const setups = captureSetups(context, (model) => model === GEMINI_4_LIVE ? failure : null);
    const result = await issueInitialLiveToken(prepared, "test-key", undefined, liveChain(true));
    assert.equal(result.model, EXTENDED_LIVE_MODEL, `failure ${failure}`);
    assert.equal(setups.at(-1)!.generationConfig.thinkingConfig?.thinkingLevel, "LOW");
    context.mock.restoreAll();
  }
  const setups = captureSetups(context, (model) => model === STANDARD_LIVE_MODEL ? null : 503);
  assert.equal((await issueInitialLiveToken(prepared, "test-key", undefined, liveChain(true))).model, STANDARD_LIVE_MODEL);
  assert.deepEqual(setups.map(({ model }) => model.replace("models/", "")), [...LIVE_MODELS]);
  const last = setups.at(-1)!;
  assert.equal(last.generationConfig.thinkingConfig, undefined);
  assert.equal(last.tools[0].functionDeclarations[0].behavior, "BLOCKING");
  assert.equal(last.tools[0].functionDeclarations[0].parameters, undefined);
});

test("nobody receives Gemini 4 Live unless the rollout selects them", () => {
  assert.deepEqual(liveChain(false), [EXTENDED_LIVE_MODEL, STANDARD_LIVE_MODEL]);
  assert.deepEqual(liveChain(true), [GEMINI_4_LIVE, EXTENDED_LIVE_MODEL, STANDARD_LIVE_MODEL]);
  const saved = { primary: process.env.TESTME_LIVE_PRIMARY, percent: process.env.TESTME_LIVE_GEMINI4_PERCENT };
  try {
    process.env.TESTME_LIVE_PRIMARY = "gemini-3.8-live-extended-thinking";
    process.env.TESTME_LIVE_GEMINI4_PERCENT = "100";
    assert.equal(usesGemini4("visitor"), false);
    process.env.TESTME_LIVE_PRIMARY = GEMINI_4_LIVE;
    process.env.TESTME_LIVE_GEMINI4_PERCENT = "50";
    const selected = Array.from({ length: 200 }, (_, index) => usesGemini4(`visitor-${index}`));
    assert.ok(selected.some(Boolean) && selected.some((value) => !value));
    assert.deepEqual(selected, Array.from({ length: 200 }, (_, index) => usesGemini4(`visitor-${index}`)));
  } finally {
    for (const [name, value] of [["TESTME_LIVE_PRIMARY", saved.primary], ["TESTME_LIVE_GEMINI4_PERCENT", saved.percent]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("the session descriptor carries the lifecycle, fallbacks, length and prompts", async () => {
  const job = liveDescriptor(await interview(), GEMINI_4_LIVE);
  assert.equal(job.lifecycle, "async");
  assert.deepEqual(job.fallbacks, [{ model: EXTENDED_LIVE_MODEL, lifecycle: "async" }, { model: STANDARD_LIVE_MODEL, lifecycle: "sync" }]);
  assert.equal(job.maxSeconds, 29 * 60);
  assert.match(job.opening, /welcome the candidate/);
  assert.match(job.resumePrompt, /without repeating a question/);
  const standard = liveDescriptor(pitch(), STANDARD_LIVE_MODEL);
  assert.equal(standard.lifecycle, "sync");
  assert.deepEqual(standard.fallbacks, []);
  assert.match(standard.opening, /voice exercise/);
  assert.equal(liveLifecycle(STANDARD_LIVE_MODEL), "sync");
});

function client(context: test.TestContext, model: string, options?: ConstructorParameters<typeof VibeTestLive>[7]) {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout, clearTimeout } });
  context.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const onComplete = context.mock.fn();
  const live = new VibeTestLive("test-token", model, "session", "", {} as MediaStream, {
    onComplete, onStatus: () => {}, onFailure: () => {}, onTurn: () => {}, onLevel: () => {},
  }, false, options);
  const internal = live as unknown as { session: Pick<Session, "sendToolResponse">; onMessage(message: LiveServerMessage): void };
  internal.session = { sendToolResponse: context.mock.fn() };
  const receive = (message: Partial<LiveServerMessage>) => internal.onMessage(Object.assign(new LiveServerMessage(), message));
  receive({ serverContent: { inputTranscription: { text: "Voici ma réponse.", finished: true } } });
  receive({ toolCall: { functionCalls: [{ name: "finish_interview", id: "end" }] } });
  return { live, receive, onComplete };
}

test("the client follows the asynchronous lifecycle sent by the server for Gemini 4 Live", (context) => {
  const { receive, onComplete } = client(context, GEMINI_4_LIVE, { lifecycle: "async", fallbacks: [] });
  receive({ serverContent: { turnComplete: true, interactionStatus: InteractionStatus.IN_PROGRESS } });
  context.mock.timers.tick(5_000);
  assert.equal(onComplete.mock.callCount(), 0);
  receive({ serverContent: { interactionStatus: InteractionStatus.IDLE } });
  context.mock.timers.tick(301);
  assert.equal(onComplete.mock.callCount(), 1);
});

test("the client ends on turnComplete when the server announces a synchronous lifecycle", (context) => {
  const { receive, onComplete } = client(context, "a-future-live-model", { lifecycle: "sync" });
  receive({ serverContent: { turnComplete: true } });
  context.mock.timers.tick(301);
  assert.equal(onComplete.mock.callCount(), 1);
});

test("without server information the client falls back to the 3.8 Extended Thinking lifecycle", (context) => {
  const { receive, onComplete } = client(context, GEMINI_4_LIVE);
  receive({ serverContent: { turnComplete: true } });
  context.mock.timers.tick(301);
  assert.equal(onComplete.mock.callCount(), 0);
  receive({ serverContent: { interactionStatus: InteractionStatus.IDLE } });
  context.mock.timers.tick(301);
  assert.equal(onComplete.mock.callCount(), 1);
});

test("the client walks the fallback chain sent by the server", async (context) => {
  const requested: string[] = [];
  context.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body)) as { model: string };
    requested.push(model);
    return Response.json({ error: "PROVIDER_BUSY" }, { status: 503 });
  });
  const live = new VibeTestLive("test-token", GEMINI_4_LIVE, "session", "", {} as MediaStream, {
    onComplete: () => {}, onStatus: () => {}, onFailure: () => {}, onTurn: () => {}, onLevel: () => {},
  }, false, { lifecycle: "async", fallbacks: [{ model: "fallback-a", lifecycle: "async" }, { model: "fallback-b", lifecycle: "sync" }] });
  await assert.rejects((live as unknown as { connectFallback(error: unknown): Promise<void> }).connectFallback(new Error("first")));
  assert.deepEqual(requested, ["fallback-a", "fallback-b"]);
});

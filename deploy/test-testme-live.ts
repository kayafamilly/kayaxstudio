import assert from "node:assert/strict";
import test from "node:test";
import { InteractionStatus, LiveServerMessage, type Session } from "@google/genai";
import { VibeTestLive } from "../app_store/vibetest/live";
import { EXTENDED_LIVE_MODEL, FLASH_LIVE_MODEL, STANDARD_LIVE_MODEL } from "../app_store/vibetest/live-models";
import { getPrepared, issueInitialLiveToken, preparePractice, prepareSocialBrief } from "../app_store/vibetest/server";
import { practiceSchema } from "../app_store/vibetest/practice-server";

test("configures Extended Thinking, falls back in order and accepts older clients", async (context) => {
  const visitor = "testme-live-fixture";
  const { id } = preparePractice(visitor, "fr", { category: "social-me", scenario: "introduction", difficulty: "realistic", context: "" });
  const prepared = getPrepared(id, visitor);
  assert.ok(prepared);
  const setups: Array<{
    model: string;
    generationConfig: { thinkingConfig?: { thinkingLevel: string } };
    tools: Array<{ functionDeclarations: Array<{ name: string; behavior: string; parameters?: { required: string[] } }> }>;
  }> = [];
  let rejectExtended = false;
  context.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const { bidiGenerateContentSetup: setup } = JSON.parse(String(init.body));
    setups.push(setup);
    if (rejectExtended && setup.model !== `models/${FLASH_LIVE_MODEL}`) {
      const status = setup.model.endsWith(EXTENDED_LIVE_MODEL) ? 403 : 503;
      return Response.json({ error: { code: status, message: "Unavailable for this test" } }, { status });
    }
    return Response.json({ name: "auth_tokens/test" });
  });

  assert.equal((await issueInitialLiveToken(prepared, "test-key", undefined, true)).model, EXTENDED_LIVE_MODEL);
  assert.equal(setups[0].generationConfig.thinkingConfig?.thinkingLevel, "MEDIUM");
  assert.deepEqual(setups[0].tools[0].functionDeclarations.map(({ name, behavior }) => ({ name, behavior })),
    [{ name: "finish_interview", behavior: "NON_BLOCKING" }]);
  assert.deepEqual(setups[0].tools[0].functionDeclarations[0].parameters?.required, ["completed"]);

  assert.equal((await issueInitialLiveToken(prepared, "test-key")).model, STANDARD_LIVE_MODEL);
  assert.equal(setups[1].generationConfig.thinkingConfig, undefined);
  assert.equal(setups[1].tools[0].functionDeclarations[0].behavior, "BLOCKING");

  rejectExtended = true;
  assert.equal((await issueInitialLiveToken(prepared, "test-key", undefined, true)).model, FLASH_LIVE_MODEL);
  assert.deepEqual(setups.slice(2).map(({ model }) => model),
    [EXTENDED_LIVE_MODEL, STANDARD_LIVE_MODEL, FLASH_LIVE_MODEL].map((model) => `models/${model}`));
});

test("prepares a free-form SocialMe scene with high reasoning and passes it into Live", async (context) => {
  const situation = "Je demande à mon colocataire de prévenir avant d’inviter du monde.";
  const notes = { interlocutor: "Le colocataire", opening: "Tu voulais me parler ?", dynamics: "Il tient à recevoir ses amis." };
  const input = practiceSchema.parse({ category: "social-me", situation, difficulty: "realistic" });
  assert.ok("situation" in input);
  assert.equal(input.goal, "");
  assert.equal(practiceSchema.safeParse({ ...input, situation: "  " }).success, false);
  const payloads: {
    generationConfig?: { thinkingConfig: { thinkingLevel: string }; responseJsonSchema?: { required: string[] } };
    bidiGenerateContentSetup?: { systemInstruction: unknown };
  }[] = [];
  context.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    payloads.push(payload);
    if (payload.bidiGenerateContentSetup) return Response.json({ name: "auth_tokens/test" });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(notes) }] } }] });
  });
  const brief = await prepareSocialBrief(input, "fr", "test-key");
  assert.deepEqual(brief, notes);
  assert.equal(payloads[0].generationConfig?.thinkingConfig.thinkingLevel, "HIGH");
  assert.deepEqual(payloads[0].generationConfig?.responseJsonSchema?.required, ["interlocutor", "opening", "dynamics"]);
  const { id } = preparePractice("custom-test", "fr", input, undefined, brief);
  const prepared = getPrepared(id, "custom-test");
  assert.ok(prepared);
  await issueInitialLiveToken(prepared, "test-key", undefined, true);
  const instruction = JSON.stringify(payloads[1].bidiGenerateContentSetup?.systemInstruction);
  assert.ok(instruction.includes(situation) && instruction.includes(notes.opening));
});

test("waits for the final idle signal after an asynchronous closing tool call", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout, clearTimeout } });
  context.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const onComplete = context.mock.fn();
  const session = new VibeTestLive("test-token", EXTENDED_LIVE_MODEL, "session", "", {} as MediaStream, {
    onComplete, onStatus: () => {}, onFailure: () => {}, onTurn: () => {}, onLevel: () => {},
  });
  const client = session as unknown as {
    session: Pick<Session, "sendToolResponse">;
    onMessage(message: LiveServerMessage): void;
  };
  const sendToolResponse = context.mock.fn();
  client.session = { sendToolResponse };
  const receive = (message: Partial<LiveServerMessage>) => client.onMessage(Object.assign(new LiveServerMessage(), message));
  receive({ serverContent: { inputTranscription: { text: "Voici mon dernier point.", finished: true } } });
  receive({ toolCall: { functionCalls: [{ name: "finish_interview", id: "end" }] } });
  receive({ serverContent: { turnComplete: true, interactionStatus: InteractionStatus.IN_PROGRESS } });
  context.mock.timers.tick(13_000);
  assert.equal(sendToolResponse.mock.callCount(), 1);
  assert.equal(onComplete.mock.callCount(), 0);

  receive({ serverContent: {
    outputTranscription: { text: "Notre décision est prise.", finished: true }, interactionStatus: InteractionStatus.IDLE,
  } });
  context.mock.timers.tick(301);
  assert.equal(onComplete.mock.callCount(), 1);
  assert.deepEqual(session.getTranscript().at(-1), { speaker: "recruiter", text: "Notre décision est prise." });
});

test("stops recovery immediately when the account is no longer verified", async (context) => {
  const onFailure = context.mock.fn();
  const live = new VibeTestLive("test-token", EXTENDED_LIVE_MODEL, "session", "", {} as MediaStream, {
    onFailure, onStatus: () => {}, onComplete: () => {}, onTurn: () => {}, onLevel: () => {},
  });
  const client = live as unknown as { handle: string; recover(): Promise<void> };
  client.handle = "resume-handle";
  const request = context.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 403 }));
  await client.recover();
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(onFailure.mock.calls[0].arguments, ["EMAIL_NOT_VERIFIED"]);
});

test("plays adjacent PCM packets without gaps and fades interrupted audio", (context) => {
  const starts = context.mock.fn<(when: number) => void>();
  const stops = context.mock.fn<(when?: number) => void>();
  const ramp = context.mock.fn<(gain: number, when: number) => void>();
  const output = {
    currentTime: 1,
    destination: {},
    createBuffer: (_channels: number, samples: number, rate: number) => ({
      duration: samples / rate, getChannelData: () => new Float32Array(samples),
    }),
    createBufferSource: () => ({ start: starts, stop: stops, connect: (node: unknown) => node }),
    createGain: () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime: ramp }, connect() {} }),
  };
  const live = new VibeTestLive("test-token", EXTENDED_LIVE_MODEL, "session", "", {} as MediaStream, {
    onFailure: () => {}, onStatus: () => {}, onComplete: () => {}, onTurn: () => {}, onLevel: () => {},
  });
  const client = live as unknown as {
    audioContext: typeof output;
    playAudio(data: string, mime: string): void;
    stopPlayback(): void;
  };
  client.audioContext = output;
  const pcm = Buffer.alloc(4800).toString("base64");
  client.playAudio(pcm, "audio/wav");
  client.playAudio("invalid@base64", "audio/pcm");
  assert.equal(starts.mock.callCount(), 0);

  client.playAudio(pcm, "audio/pcm;rate=24000");
  output.currentTime = 1.15;
  client.playAudio(pcm, "audio/pcm;rate=24000");
  assert.ok(Math.abs(starts.mock.calls[0].arguments[0] - 1.06) < 1e-9);
  assert.ok(Math.abs(starts.mock.calls[1].arguments[0] - 1.16) < 1e-9);
  client.stopPlayback();
  assert.equal(ramp.mock.callCount(), 1);
  assert.equal(ramp.mock.calls[0].arguments[0], 0);
  assert.ok(Math.abs(stops.mock.calls[0].arguments[0]! - 1.158) < 1e-9);
  assert.deepEqual(stops.mock.calls[1].arguments, []);
});

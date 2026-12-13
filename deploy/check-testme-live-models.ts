// Go/no-go check for the TestMe Live models (phase 0 of the Gemini 4 Live plan).
// Run: node --env-file=.env.local --import tsx deploy/check-testme-live-models.ts [path/to/speech.wav]
// It spends a few short real Live sessions on GEMINI_API_KEY. Nothing is printed about the key.
import { readFile } from "node:fs/promises";
import {
  Behavior, GoogleGenAI, InteractionStatus, Modality, ThinkingLevel, Type,
  type LiveServerMessage, type Session,
} from "@google/genai";

const MODEL = "gemini-4-live";
const FALLBACKS = ["gemini-3.8-live-extended-thinking", "gemini-3.8-live"];
const key = process.env.GEMINI_API_KEY?.trim();
if (!key) throw new Error("GEMINI_API_KEY is not configured");
const wavPath = process.argv[2] || "desktop/.local/candidate.wav";
const results: Record<string, unknown> = {};
const admin = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1beta" } });

function pcmFromWav(bytes: Buffer, seconds: number) {
  let offset = 12;
  let rate = 16000;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (id === "fmt ") rate = bytes.readUInt32LE(offset + 12);
    if (id === "data") {
      // Skip the leading silence so the model hears speech within the measured window.
      const data = bytes.subarray(offset + 8, offset + 8 + size);
      let start = 0;
      while (start + 1 < data.length && Math.abs(data.readInt16LE(start)) < 1000) start += 2;
      start = Math.max(0, start - Math.floor(rate * 0.3) * 2);
      return { rate, data: data.subarray(start, Math.min(data.length, start + rate * 2 * seconds)) };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("No PCM data in the WAV file");
}

async function listModels() {
  const found: Record<string, string[]> = {};
  const pager = await admin.models.list({ config: { pageSize: 200 } });
  for await (const model of pager) {
    const name = model.name?.replace(/^models\//, "") || "";
    if ([MODEL, ...FALLBACKS].includes(name)) found[name] = model.supportedActions || [];
  }
  return found;
}

const finishTool = {
  name: "finish_interview",
  description: "Call after saying goodbye.",
  behavior: Behavior.NON_BLOCKING,
  parameters: { type: Type.OBJECT, properties: { completed: { type: Type.BOOLEAN } }, required: ["completed"] },
};

async function token(thinkingLevel?: ThinkingLevel) {
  const now = Date.now();
  const created = await admin.authTokens.create({ config: {
    uses: 1, newSessionExpireTime: new Date(now + 60_000).toISOString(), expireTime: new Date(now + 5 * 60_000).toISOString(),
    liveConnectConstraints: { model: MODEL, config: {
      responseModalities: [Modality.AUDIO],
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
      inputAudioTranscription: {}, outputAudioTranscription: {},
      tools: [{ functionDeclarations: [thinkingLevel ? finishTool : { ...finishTool, behavior: Behavior.BLOCKING }] }],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
      sessionResumption: {}, contextWindowCompression: { slidingWindow: {} },
      systemInstruction: "You are a friendly English teacher. Keep every reply under two short sentences.",
    } },
  } });
  if (!created.name) throw new Error("No token name");
  return created.name;
}

async function session(label: string, thinkingLevel: ThinkingLevel | undefined, audio: { rate: number; data: Buffer }, tryContextUpdate: boolean) {
  const observed = {
    setupComplete: false, interactionStatus: [] as string[], toolCall: null as null | string, toolCallId: null as null | string,
    inputTranscription: "", outputTranscription: "", resumptionHandle: false, goAway: null as null | string,
    turnComplete: 0, audioChunks: 0, contextUpdate: "not tried", afterContextUpdate: "", closed: "", firstAudioMs: 0, error: "",
  };
  const started = Date.now();
  const client = new GoogleGenAI({ apiKey: await token(thinkingLevel), httpOptions: { apiVersion: "v1beta" } });
  let live: Session | undefined;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  let phase = "initial";
  const until = async (check: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (!check() && Date.now() < end) await wait(100);
    return check();
  };
  try {
    live = await client.live.connect({ model: MODEL, config: {}, callbacks: {
      onmessage: (message: LiveServerMessage) => {
        if (message.setupComplete) observed.setupComplete = true;
        const content = message.serverContent;
        if (content?.interactionStatus) observed.interactionStatus.push(content.interactionStatus);
        if (content?.inputTranscription?.text) observed.inputTranscription += content.inputTranscription.text;
        if (content?.outputTranscription?.text) {
          if (phase === "after-update") observed.afterContextUpdate += content.outputTranscription.text;
          else observed.outputTranscription += content.outputTranscription.text;
        }
        if (content?.turnComplete) observed.turnComplete += 1;
        for (const part of content?.modelTurn?.parts || []) {
          if (part.inlineData?.data && !part.thought) {
            observed.audioChunks += 1;
            if (!observed.firstAudioMs) observed.firstAudioMs = Date.now() - started;
          }
        }
        const call = message.toolCall?.functionCalls?.[0];
        if (call) {
          observed.toolCall = call.name || "";
          observed.toolCallId = call.id || "";
          live?.sendToolResponse({ functionResponses: [{ id: call.id, name: call.name, response: { completed: true } }] });
        }
        if (message.sessionResumptionUpdate?.newHandle) observed.resumptionHandle = true;
        if (message.goAway) observed.goAway = message.goAway.timeLeft || "received";
      },
      onerror: (event) => { observed.error = String((event as { message?: string }).message || "error"); },
      onclose: (event) => { observed.closed = `${event.code} ${event.reason || ""}`.trim(); },
    } });
    await until(() => observed.setupComplete || Boolean(observed.closed), 12_000);
    if (!observed.setupComplete) throw new Error(`setup failed: ${observed.closed || observed.error}`);
    // Spoken input to check the input transcription, streamed in 100 ms chunks like the app.
    const chunk = audio.rate * 2 / 10;
    for (let offset = 0; offset < audio.data.length; offset += chunk) {
      live.sendRealtimeInput({ audio: { data: audio.data.subarray(offset, offset + chunk).toString("base64"), mimeType: `audio/pcm;rate=${audio.rate}` } });
      await wait(100);
    }
    live.sendRealtimeInput({ audioStreamEnd: true });
    await until(() => observed.turnComplete > 0 || Boolean(observed.closed), 25_000);
    if (tryContextUpdate && !observed.closed) {
      phase = "after-update";
      try {
        live.sendContextUpdate({ systemInstruction: "From now on, answer only in Spanish, in one short sentence." });
        live.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Say good morning." }] }], turnComplete: true });
        const before = observed.turnComplete;
        await until(() => observed.turnComplete > before || Boolean(observed.closed), 20_000);
        observed.contextUpdate = observed.closed ? `connection closed: ${observed.closed}` : "accepted";
      } catch (error) {
        observed.contextUpdate = `client error: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    if (!observed.closed) {
      phase = "finish";
      live.sendClientContent({ turns: [{ role: "user", parts: [{ text: "Thank you, goodbye. Please say goodbye and call finish_interview now." }] }], turnComplete: true });
      await until(() => Boolean(observed.toolCall) || Boolean(observed.closed), 20_000);
      await until(() => observed.interactionStatus.at(-1) === InteractionStatus.IDLE || !thinkingLevel || Boolean(observed.closed), 10_000);
    }
  } catch (error) {
    observed.error = error instanceof Error ? error.message : String(error);
  } finally {
    live?.close();
  }
  results[label] = { ...observed, interactionStatus: [...new Set(observed.interactionStatus)],
    inputTranscription: observed.inputTranscription.slice(0, 160), outputTranscription: observed.outputTranscription.slice(0, 160),
    afterContextUpdate: observed.afterContextUpdate.slice(0, 160) };
}

async function main() {
  const audio = pcmFromWav(await readFile(wavPath), 6);
  try {
    results.models = await listModels();
  } catch (error) {
    results.models = `models.list failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
  }
  // SPIKE_ONLY=low,medium,none limits the run to some sessions; SPIKE_CONTEXT_UPDATE=0 skips the context update.
  const only = (process.env.SPIKE_ONLY || "low,medium,none").split(",");
  const contextUpdate = process.env.SPIKE_CONTEXT_UPDATE !== "0";
  if (only.includes("low")) await session("gemini-4-live LOW", ThinkingLevel.LOW, audio, contextUpdate);
  if (only.includes("medium")) await session("gemini-4-live MEDIUM", ThinkingLevel.MEDIUM, audio, false);
  if (only.includes("none")) await session("gemini-4-live no thinking level", undefined, audio, false);
  console.log(JSON.stringify(results, null, 2));
}

void main();

import { GoogleGenAI, InteractionStatus, type LiveServerMessage, type Session } from "@google/genai";
import { LIVE_MODELS, liveFallbacks, liveLifecycle, type LiveLifecycle, type LiveModel } from "./live-models";
import type { TranscriptTurn } from "./types";

export type { LiveLifecycle, LiveModel } from "./live-models";

/** Session settings sent by the server with each token (`liveProtocol: 2`). */
export type LiveOptions = {
  lifecycle?: LiveLifecycle;
  fallbacks?: Array<{ model: string; lifecycle: LiveLifecycle }>;
  opening?: string;
  resumePrompt?: string;
  /** TestMyLanguage: a time notice sent once, when the model is not speaking. */
  notice?: { atSeconds: number; text: string };
};

export type RecordedMistake = { said: string; better: string; type: "grammar" | "vocabulary" | "pronunciation" | "register"; note?: string };
const mistakeTypes = new Set(["grammar", "vocabulary", "pronunciation", "register"]);

function knownLifecycle(model: string): LiveLifecycle {
  // Without server information, behave like 3.8 Extended Thinking, except for 3.8 Live.
  return (LIVE_MODELS as readonly string[]).includes(model) ? liveLifecycle(model as LiveModel) : "async";
}

export const liveMicrophoneConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: false };
const PLAYBACK_BUFFER_SECONDS = 0.06;
const INTERRUPTION_FADE_SECONDS = 0.008;

type LiveEvents = {
  onStatus: (status: "connecting" | "connected" | "reconnecting" | "failed") => void;
  onTurn: (turn: TranscriptTurn) => void;
  onLevel: (level: number) => void;
  onFailure: (reason?: string) => void;
  onComplete: () => void;
};

function isQuotaError(value: unknown): boolean {
  const message = value instanceof Error ? value.message : String(value || "");
  return /429|RESOURCE_EXHAUSTED|quota|rate.limit/i.test(message);
}

type AccessError = "ACCOUNT_REQUIRED" | "API_KEY_REQUIRED" | "EMAIL_NOT_VERIFIED" | "SIGN_IN_REQUIRED";

function accessError(value: unknown): AccessError | null {
  const message = value instanceof Error ? value.message : String(value || "");
  return message === "API_KEY_REQUIRED" || message === "SIGN_IN_REQUIRED" ||
    message === "ACCOUNT_REQUIRED" || message === "EMAIL_NOT_VERIFIED" ? message : null;
}

function pcmBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function mergeChunk(previous: string, incoming: string): string {
  if (!previous) return incoming;
  if (incoming === previous || previous.endsWith(incoming)) return previous;
  if (incoming.startsWith(previous)) return incoming;
  return `${previous}${incoming}`;
}

export class VibeTestLive {
  private readonly lifetime = new AbortController();
  private session: Session | null = null;
  private audioContext: AudioContext | null = null;
  private inputNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private playback = new Map<AudioBufferSourceNode, { gain: GainNode; startsAt: number }>();
  private nextPlaybackTime = 0;
  private handle: string | null = null;
  private generation = 0;
  private connected = false;
  private reconnecting = false;
  private quotaFailure = false;
  private closed = false;
  private goAwayTimer: number | null = null;
  private goAwayDeadline = 0;
  private transcript: TranscriptTurn[] = [];
  private candidateChunk = "";
  private recruiterChunk = "";
  private finishRequested = false;
  private finishReady = false;
  private finishProcessing = false;
  private finishCallId: string | null = null;
  private finishTimer: number | null = null;
  private finishFallbackTimer: number | null = null;
  private lifecycle: LiveLifecycle;
  private readonly lifecycles = new Map<string, LiveLifecycle>();
  private readonly chain: string[];
  private readonly opening: string;
  private readonly resumePrompt: string;
  private readonly notice?: { atSeconds: number; text: string };
  private noticeTimer: number | null = null;
  private noticePending = false;
  private modelIdle = true;
  private readonly mistakes: RecordedMistake[] = [];

  constructor(
    private token: string,
    private model: string,
    private readonly id: string,
    private readonly recovery: string,
    private readonly stream: MediaStream,
    private readonly events: LiveEvents,
    rolePlay = false,
    options: LiveOptions = {},
  ) {
    this.lifecycle = options.lifecycle ?? knownLifecycle(model);
    this.lifecycles.set(model, this.lifecycle);
    const fallbacks = options.fallbacks ?? ((LIVE_MODELS as readonly string[]).includes(model)
      ? liveFallbacks(model as LiveModel).map((fallback) => ({ model: fallback, lifecycle: liveLifecycle(fallback) })) : []);
    for (const fallback of fallbacks) this.lifecycles.set(fallback.model, fallback.lifecycle);
    this.chain = [model, ...fallbacks.map((fallback) => fallback.model)];
    this.opening = options.opening || (rolePlay ? "Begin the selected voice exercise now, in the assigned role and language."
      : "Please welcome the candidate and ask one opening question now, using the CV-to-role comparison in your instructions when the evidence supports it.");
    this.notice = options.notice && options.notice.atSeconds > 0 && options.notice.text ? options.notice : undefined;
    this.resumePrompt = options.resumePrompt || (rolePlay ? "Continue the exercise in the assigned role from the previous conversation."
      : "Please continue the interview from the previous conversation without repeating a question.");
  }

  /** Corrections noted by the teacher with record_mistake, sent with the review request. */
  getMistakes(): RecordedMistake[] {
    return [...this.mistakes];
  }

  /** The model of the current connection, after any fallback. */
  getModel(): string {
    return this.model;
  }

  getTranscript(): TranscriptTurn[] {
    const current = [...this.transcript];
    if (this.candidateChunk.trim()) current.push({ speaker: "candidate", text: this.candidateChunk.trim() });
    if (this.recruiterChunk.trim()) current.push({ speaker: "recruiter", text: this.recruiterChunk.trim() });
    return current;
  }

  async start(): Promise<void> {
    if (this.closed) return;
    this.events.onStatus("connecting");
    const context = this.audioContext = new AudioContext();
    await context.resume();
    if (this.closed) return;
    await context.audioWorklet.addModule("/vibetest-mic-worklet.js");
    if (this.closed) return;
    this.sourceNode = context.createMediaStreamSource(this.stream);
    this.inputNode = new AudioWorkletNode(context, "vibetest-mic");
    this.gainNode = context.createGain();
    this.gainNode.gain.value = 0;
    this.sourceNode.connect(this.inputNode).connect(this.gainNode).connect(this.audioContext.destination);
    this.inputNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!this.connected || !this.session || !this.audioContext) return;
      const samples = event.data;
      let power = 0;
      for (let i = 0; i < samples.length; i += 8) power += samples[i] * samples[i];
      this.events.onLevel(Math.min(1, Math.sqrt(power / (samples.length / 8)) * 5));
      try {
        this.session.sendRealtimeInput({ audio: { data: pcmBase64(samples), mimeType: `audio/pcm;rate=${context.sampleRate}` } });
      } catch {
        // A socket can close between the connection check and this audio chunk.
      }
    };
    try {
      await this.connect(this.token, this.model);
    } catch (error) {
      if (this.closed) return;
      try {
        await this.connectFallback(error);
      } catch (fallbackError) {
        if (this.closed) return;
        if (accessError(fallbackError)) throw fallbackError;
        if (this.quotaFailure || isQuotaError(error) || isQuotaError(fallbackError)) throw new Error("PROVIDER_QUOTA");
        throw fallbackError;
      }
    }
    if (this.closed) return;
    this.sendPrompt(this.opening);
    this.modelIdle = false;
    if (this.notice) {
      this.noticeTimer = window.setTimeout(() => {
        this.noticeTimer = null;
        this.noticePending = true;
        this.sendNoticeWhenIdle();
      }, this.notice.atSeconds * 1000);
    }
  }

  /** Never interrupts the model: the notice waits for IDLE (async) or turnComplete (sync). */
  private sendNoticeWhenIdle(): void {
    if (!this.noticePending || !this.modelIdle || !this.connected || !this.session || !this.notice || this.closed) return;
    try {
      this.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: this.notice.text }] }], turnComplete: false });
      this.noticePending = false;
    } catch {
      // Sent again at the next idle moment, possibly after a reconnection.
    }
  }

  private sendPrompt(text: string): void {
    this.session?.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
  }

  private async connect(token: string, model: string, handle?: string): Promise<void> {
    if (this.closed) return;
    const generation = ++this.generation;
    const client = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1beta" } });
    let setupResolve: (() => void) | null = null;
    let setupReject: ((error: Error) => void) | null = null;
    const setup = new Promise<void>((resolve, reject) => { setupResolve = resolve; setupReject = reject; });
    // WebSocket setup may fail before live.connect resolves and starts awaiting setup.
    void setup.catch(() => {});
    let rejectDeadline: ((error: Error) => void) | null = null;
    const deadline = new Promise<never>((_, reject) => { rejectDeadline = reject; });
    void deadline.catch(() => {});
    const timeout = window.setTimeout(() => rejectDeadline?.(new Error("Live setup timed out")), 12_000);
    let session: Session | null = null;
    let abandoned = false;
    let connectionError: Error | undefined;
    try {
      const pending = client.live.connect({
        model,
        config: handle ? { sessionResumption: { handle } } : {},
        callbacks: {
          onmessage: (message) => {
            if (generation !== this.generation || this.closed) return;
            if (message.setupComplete) setupResolve?.();
            this.onMessage(message);
          },
          onerror: (event) => {
            if (generation !== this.generation || this.closed) return;
            if (isQuotaError(event?.message || event)) this.quotaFailure = true;
            connectionError = new Error("Live connection failed");
            setupReject?.(connectionError);
            if (this.connected) void this.recover();
          },
          onclose: (event) => {
            if (generation !== this.generation || this.closed) return;
            if (isQuotaError(event?.reason)) this.quotaFailure = true;
            const wasConnected = this.connected;
            this.connected = false;
            connectionError = new Error("Live connection closed");
            setupReject?.(connectionError);
            if (wasConnected && this.finishRequested) this.finishAfterPlayback();
            else if (wasConnected) void this.recover();
          },
        },
      });
      void pending.then((lateSession) => {
        if (abandoned || generation !== this.generation || this.closed) lateSession.close();
      }).catch(() => {});
      session = await Promise.race([pending, deadline, setup.then(() => pending)]);
      await Promise.race([setup, deadline]);
      if (generation !== this.generation || this.closed) { session.close(); return; }
      if (connectionError) throw connectionError;
      this.session = session;
      this.model = model;
      this.lifecycle = this.lifecycles.get(model) ?? knownLifecycle(model);
      this.connected = true;
      this.quotaFailure = false;
      this.events.onStatus("connected");
    } catch (error) {
      abandoned = true;
      session?.close();
      if (generation === this.generation) this.connected = false;
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  private onMessage(message: LiveServerMessage): void {
    if (this.finishCallId && message.toolCallCancellation?.ids?.includes(this.finishCallId)) this.cancelNaturalFinish();
    for (const call of message.toolCall?.functionCalls ?? []) {
      if (call.name !== "record_mistake" || !this.session) continue;
      const args = (call.args ?? {}) as Record<string, unknown>;
      const text = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 300) : "";
      if (text(args.said) && text(args.better) && mistakeTypes.has(String(args.type)) && this.mistakes.length < 30) {
        this.mistakes.push({ said: text(args.said), better: text(args.better), type: args.type as RecordedMistake["type"], ...(text(args.note) ? { note: text(args.note) } : {}) });
      }
      try { this.session.sendToolResponse({ functionResponses: [{ id: call.id, name: "record_mistake", response: { ok: true } }] }); }
      catch { /* The socket can close between two messages. */ }
    }
    const finishCall = message.toolCall?.functionCalls?.find((call) => call.name === "finish_interview");
    if (finishCall && this.session) {
      const hasAnswer = this.getTranscript().some((turn) => turn.speaker === "candidate");
      try {
        this.session.sendToolResponse({ functionResponses: [{
          id: finishCall.id, name: "finish_interview",
          response: hasAnswer ? { completed: true } : { error: "The candidate has not answered yet. Continue the interview." },
        }] });
      } catch { return; }
      if (hasAnswer && !this.finishRequested) {
        this.finishRequested = true;
        this.finishCallId = finishCall.id || null;
        this.finishFallbackTimer = window.setTimeout(() => {
          this.finishFallbackTimer = null;
          if (!this.finishProcessing) this.finishAfterPlayback();
        }, 12_000);
      }
    }
    const update = message.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) this.handle = update.newHandle;
    if (message.goAway) {
      const seconds = Number.parseFloat(message.goAway.timeLeft || "");
      const remaining = Number.isFinite(seconds) ? seconds * 1000 : 5_000;
      this.goAwayDeadline = Date.now() + Math.max(1_000, remaining - 1_000);
      if (this.goAwayTimer !== null) window.clearTimeout(this.goAwayTimer);
      this.goAwayTimer = window.setTimeout(() => { this.goAwayTimer = null; void this.recover(); }, Math.max(1_000, remaining - 1_000));
    }
    const content = message.serverContent;
    if (!content) return;
    if (this.lifecycle === "async") {
      if (content.interactionStatus === InteractionStatus.IN_PROGRESS) this.modelIdle = false;
      if (content.interactionStatus === InteractionStatus.IDLE) this.modelIdle = true;
    } else {
      if (content.modelTurn) this.modelIdle = false;
      if (content.turnComplete) this.modelIdle = true;
    }
    if (this.modelIdle) this.sendNoticeWhenIdle();
    if (this.finishRequested && (content.interrupted || content.inputTranscription?.text)) this.cancelNaturalFinish();
    if (content.inputTranscription?.text) this.candidateChunk = mergeChunk(this.candidateChunk, content.inputTranscription.text);
    if (content.interrupted) {
      // Gemini can attach the interrupted model's last audio/transcription to
      // this very message. None of it should be played or carried into the
      // next recruiter turn.
      this.stopPlayback();
      this.recruiterChunk = "";
      if (content.inputTranscription?.finished && this.candidateChunk.trim()) {
        this.addTurn("candidate", this.candidateChunk.trim());
        this.candidateChunk = "";
      }
      if (this.goAwayTimer !== null) void this.recoverAfterPlayback();
      return;
    }
    if (content.outputTranscription?.text) this.recruiterChunk = mergeChunk(this.recruiterChunk, content.outputTranscription.text);
    if (content.inputTranscription?.finished && this.candidateChunk.trim()) {
      this.addTurn("candidate", this.candidateChunk.trim());
      this.candidateChunk = "";
    }
    if (content.outputTranscription?.finished && this.recruiterChunk.trim()) {
      this.addTurn("recruiter", this.recruiterChunk.trim());
      this.recruiterChunk = "";
    }
    for (const part of content.modelTurn?.parts || []) {
      if (!part.thought && part.inlineData?.data) this.playAudio(part.inlineData.data, part.inlineData.mimeType || "audio/pcm;rate=24000");
    }
    if (content.turnComplete) {
      this.flushTranscript();
      if (this.goAwayTimer !== null) void this.recoverAfterPlayback();
    }
    if (this.finishRequested) {
      if (this.lifecycle === "async") {
        if (content.interactionStatus === InteractionStatus.IN_PROGRESS) {
          this.finishProcessing = true;
          this.finishReady = false;
          if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
          this.finishTimer = null;
        }
        if (content.interactionStatus === InteractionStatus.IDLE) this.finishAfterPlayback();
      } else if (content.turnComplete) this.finishAfterPlayback();
    }
  }

  private finishAfterPlayback(): void {
    this.finishProcessing = false;
    this.finishReady = true;
    if (this.finishFallbackTimer !== null) window.clearTimeout(this.finishFallbackTimer);
    this.finishFallbackTimer = null;
    this.scheduleNaturalFinish();
  }

  private cancelNaturalFinish(): void {
    this.finishRequested = false;
    this.finishReady = false;
    this.finishProcessing = false;
    this.finishCallId = null;
    if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
    if (this.finishFallbackTimer !== null) window.clearTimeout(this.finishFallbackTimer);
    this.finishTimer = null;
    this.finishFallbackTimer = null;
  }

  private scheduleNaturalFinish(): void {
    if (!this.finishReady || this.closed) return;
    if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
    const audioRemaining = this.audioContext ? Math.max(0, (this.nextPlaybackTime - this.audioContext.currentTime) * 1000) : 0;
    this.finishTimer = window.setTimeout(() => {
      this.finishTimer = null;
      if (!this.finishReady || this.closed) return;
      if (this.playback.size) { this.scheduleNaturalFinish(); return; }
      this.cancelNaturalFinish();
      this.events.onComplete();
    }, audioRemaining + 300);
  }

  private async recoverAfterPlayback(): Promise<void> {
    if (this.goAwayTimer === null || this.closed) return;
    const queuedMs = this.audioContext ? Math.max(0, (this.nextPlaybackTime - this.audioContext.currentTime) * 1000) : 0;
    const waitMs = Math.min(queuedMs, Math.max(0, this.goAwayDeadline - Date.now()));
    if (waitMs > 0) await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    if (!this.closed && this.goAwayTimer !== null) void this.recover();
  }

  private flushTranscript(): void {
    if (this.candidateChunk.trim()) this.addTurn("candidate", this.candidateChunk.trim());
    if (this.recruiterChunk.trim()) this.addTurn("recruiter", this.recruiterChunk.trim());
    this.candidateChunk = "";
    this.recruiterChunk = "";
  }

  private addTurn(speaker: TranscriptTurn["speaker"], text: string): void {
    const turn = { speaker, text };
    this.transcript.push(turn);
    this.events.onTurn(turn);
  }

  private playAudio(base64: string, mimeType: string): void {
    const context = this.audioContext;
    if (!context || this.closed || !/^audio\/pcm(?:\s*;|$)/i.test(mimeType)) return;
    const match = mimeType.match(/rate\s*=\s*(\d+)/i);
    const rate = match ? Number(match[1]) : 24000;
    if (rate < 8000 || rate > 96000) return;
    let binary: string;
    try { binary = atob(base64); } catch { return; }
    if (!binary.length || binary.length % 2 !== 0) return;
    const view = new DataView(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) view.setUint8(i, binary.charCodeAt(i));
    const samples = context.createBuffer(1, binary.length / 2, rate);
    const channel = samples.getChannelData(0);
    for (let i = 0; i < channel.length; i += 1) channel[i] = view.getInt16(i * 2, true) / 32768;
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = 0.85;
    source.buffer = samples;
    source.connect(gain).connect(context.destination);
    const now = context.currentTime;
    // Keep adjacent PCM chunks contiguous even when the queue is nearly empty.
    const when = this.nextPlaybackTime > now ? this.nextPlaybackTime : now + PLAYBACK_BUFFER_SECONDS;
    source.start(when);
    this.nextPlaybackTime = when + samples.duration;
    source.onended = () => {
      this.playback.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    this.playback.set(source, { gain, startsAt: when });
    if (this.finishReady) this.scheduleNaturalFinish();
  }

  private stopPlayback(): void {
    const now = this.audioContext?.currentTime || 0;
    for (const [source, { gain, startsAt }] of this.playback) {
      if (!this.closed && startsAt <= now) {
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + INTERRUPTION_FADE_SECONDS);
        source.stop(now + INTERRUPTION_FADE_SECONDS);
      } else source.stop();
    }
    this.playback.clear();
    this.nextPlaybackTime = now;
  }

  private async requestToken(resume: boolean, model: string): Promise<string> {
    const response = await fetch("/api/vibetest/reconnect", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: this.id, recovery: this.recovery, transcript: resume ? [] : this.reconnectTranscript(), resume, model }),
      signal: AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(payload?.error || "Fresh connection unavailable");
    }
    const payload = await response.json() as { token: string; model: string; lifecycle?: LiveLifecycle };
    if (payload.model !== model || !payload.token) throw new Error("Invalid Live token response");
    if (payload.lifecycle === "async" || payload.lifecycle === "sync") this.lifecycles.set(model, payload.lifecycle);
    return payload.token;
  }

  private async connectFallback(firstError: unknown): Promise<void> {
    let lastError = firstError;
    let quotaExceeded = this.quotaFailure || isQuotaError(firstError);
    for (const model of this.chain.slice(this.chain.indexOf(this.model) + 1)) {
      if (this.closed) return;
      if (accessError(lastError)) throw lastError;
      try {
        this.token = await this.requestToken(false, model);
        if (this.closed) return;
        this.handle = null;
        await this.connect(this.token, model);
        return;
      } catch (error) {
        lastError = error;
        quotaExceeded ||= this.quotaFailure || isQuotaError(error);
      }
    }
    if (quotaExceeded && !accessError(lastError)) throw new Error("PROVIDER_QUOTA");
    throw lastError;
  }

  private async recover(): Promise<void> {
    if (this.closed || this.reconnecting || this.finishRequested) return;
    if (this.goAwayTimer !== null) window.clearTimeout(this.goAwayTimer);
    this.goAwayTimer = null;
    this.reconnecting = true;
    this.connected = false;
    this.events.onStatus("reconnecting");
    const previous = this.session;
    this.session = null;
    this.generation += 1;
    previous?.close();
    let quotaExceeded = this.quotaFailure;
    let requiredAccess: AccessError | null = null;
    try {
      if (this.handle) {
        try {
          this.token = await this.requestToken(true, this.model);
          if (this.closed) return;
          await this.connect(this.token, this.model, this.handle);
          if (this.closed) return;
          return;
        } catch (error) {
          if (isQuotaError(error) || this.quotaFailure) quotaExceeded = true;
          const denied = accessError(error);
          if (denied && !this.closed) {
            this.events.onStatus("failed");
            this.events.onFailure(denied);
            return;
          }
          // Resume handles can be rejected after a network interruption.
        }
      }
      try {
        this.token = await this.requestToken(false, this.model);
        if (this.closed) return;
        this.handle = null;
        await this.connect(this.token, this.model);
        if (this.closed) return;
        this.sendPrompt(this.resumePrompt);
      } catch (error) {
        if (isQuotaError(error) || this.quotaFailure) quotaExceeded = true;
        requiredAccess = accessError(error) || requiredAccess;
        try {
          await this.connectFallback(error);
          if (this.closed) return;
          this.sendPrompt(this.resumePrompt);
          return;
        } catch (fallbackError) {
          if (isQuotaError(fallbackError) || this.quotaFailure) quotaExceeded = true;
          requiredAccess = accessError(fallbackError) || requiredAccess;
        }
        if (!this.closed) {
          this.events.onStatus("failed");
          this.events.onFailure(requiredAccess || (quotaExceeded ? "PROVIDER_QUOTA" : undefined));
        }
      }
    } finally {
      this.reconnecting = false;
    }
  }

  private reconnectTranscript(): TranscriptTurn[] {
    const tail: TranscriptTurn[] = [];
    let length = 0;
    for (const turn of this.getTranscript().slice(-40).reverse()) {
      const text = turn.text.slice(0, 2000);
      length += text.length;
      if (length > 12_000) break;
      tail.unshift({ ...turn, text });
    }
    return tail;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.cancelNaturalFinish();
    this.flushTranscript();
    this.closed = true;
    this.lifetime.abort();
    if (this.noticeTimer !== null) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = null;
    if (this.goAwayTimer !== null) window.clearTimeout(this.goAwayTimer);
    this.goAwayTimer = null;
    this.generation += 1;
    this.connected = false;
    this.session?.close();
    this.session = null;
    this.stopPlayback();
    this.inputNode?.disconnect();
    this.sourceNode?.disconnect();
    this.gainNode?.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
    await this.audioContext?.close();
    this.audioContext = null;
  }
}

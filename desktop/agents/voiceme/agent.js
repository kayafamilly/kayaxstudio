const $ = (id) => document.getElementById(id);
const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
const en = {
  language: "Voice language", yourVoice: "Your voice", script: "Script", spoken: "Text to read",
  setupHint: "VoiceMe downloads about 219 MB for this language. You can then use your voice offline.",
  downloadModel: "Download model",
  referenceHint: "Record or import 10 to 30 seconds of your own voice. Use clear speech without background music.",
  consent: "This is my own voice and I consent to replicating it on this computer.",
  record: "Record", stop: "Stop recording", import: "Import", delete: "Delete my voice",
  prompt: "What should your voice say?", seconds: "Target length (seconds)", news: "Current events",
  sources: "Facts and excerpts from dated sources", draft: "Write script", tone: "Tone", neutral: "Natural",
  calm: "Calm", energetic: "Energetic", toneHint: "Punctuation and phrasing shape how the text sounds.",
  generate: "Generate audio", cancel: "Cancel", result: "Your audio", save: "Save WAV",
  needsModel: "Set up the local model", needsVoice: "Create a voice profile", ready: "Your voice is ready",
  microphone: "Requesting microphone access…", recording: "Recording", loading: "Loading…",
  weights: "Downloading the voice model…", runtime: "Preparing the Windows runtime…",
  enrolling: "Creating your voice profile…", generating: "Synthesizing on your PC…", drafting: "Writing your script…",
  saved: "WAV saved.", deleteConfirm: "Delete the saved voice profile for this language?",
  desktopOnly: "Open VoiceMe in kayaXstudio Desktop to continue.",
  DOWNLOAD_FAILED: "The download failed. Check your connection and try again.",
  MODEL_REQUIRED: "Download or repair the voice model before generating audio.",
  INVALID_AUDIO: "Use a readable recording of 10 to 30 seconds with audible speech.",
  NO_MIC: "Microphone unavailable. Check your Windows permissions or import a recording.",
  SOURCES_REQUIRED: "Paste facts and dated source excerpts for this current-events topic.",
  PROVIDER_QUOTA: "Gemini’s quota is exhausted. You can paste a script or try again later.",
  DRAFT_UNAVAILABLE: "Gemini drafting is unavailable. You can paste a script to continue.",
  CANCELLED: "Cancelled.", BUSY: "An operation is already in progress.",
  RUNTIME_INVALID: "Windows runtime integrity could not be verified. Download the model again.",
  UNSUPPORTED_PLATFORM: "The Pocket TTS runtime requires Windows x64 and an AVX2-capable processor.",
  SYNTHESIS_FAILED: "VoiceMe could not finish. Check the recording or script and try again.",
};
const fr = {
  stop: "Arrêter l’enregistrement", needsModel: "Préparer le modèle local", needsVoice: "Créer un profil vocal",
  ready: "Votre voix est prête", microphone: "Autorisation du microphone…", recording: "Enregistrement", loading: "Chargement…",
  weights: "Téléchargement du modèle vocal…", runtime: "Préparation du moteur Windows…",
  enrolling: "Création de votre profil vocal…", generating: "Synthèse sur votre PC…", drafting: "Rédaction du script…",
  saved: "WAV enregistré.", deleteConfirm: "Supprimer le profil vocal enregistré pour cette langue ?",
  desktopOnly: "Ouvrez VoiceMe dans kayaXstudio Desktop pour continuer.",
  DOWNLOAD_FAILED: "Le téléchargement a échoué. Vérifiez votre connexion, puis réessayez.",
  MODEL_REQUIRED: "Téléchargez ou réparez le modèle vocal avant de générer un audio.",
  INVALID_AUDIO: "Utilisez un enregistrement lisible de 10 à 30 secondes où votre voix est audible.",
  NO_MIC: "Microphone indisponible. Vérifiez les autorisations Windows ou importez un enregistrement.",
  SOURCES_REQUIRED: "Collez les faits et des extraits de sources datées pour ce sujet d’actualité.",
  PROVIDER_QUOTA: "Quota Gemini épuisé. Vous pouvez coller un script ou réessayer plus tard.",
  DRAFT_UNAVAILABLE: "La rédaction Gemini est indisponible. Collez un script pour continuer.",
  CANCELLED: "Opération annulée.", BUSY: "Une opération est déjà en cours.",
  RUNTIME_INVALID: "Impossible de vérifier le moteur Windows. Relancez le téléchargement du modèle.",
  UNSUPPORTED_PLATFORM: "Pocket TTS requiert Windows x64 et un processeur compatible AVX2.",
  SYNTHESIS_FAILED: "VoiceMe n’a pas pu terminer. Vérifiez l’enregistrement ou le script, puis réessayez.",
};
for (const node of document.querySelectorAll("[data-copy]")) {
  if (locale === "fr") fr[node.dataset.copy] = node.textContent;
  else node.textContent = en[node.dataset.copy];
}
const t = locale === "fr" ? fr : en;
document.documentElement.lang = locale;
$("language").value = locale;

let state = { ready: false, voice: false, drafting: false };
let operation;
let recorder;
let playbackUrl;
let referenceLoading = false;
const bridge = window.voiceMe;
const language = () => $("language").value;

function message(text, error = false) {
  $("status").textContent = text;
  $("status").toggleAttribute("data-error", error);
}

function render() {
  const busy = Boolean(operation);
  const recording = recorder?.state === "recording";
  $("setup").hidden = state.ready || !bridge;
  $("enrollment").hidden = !state.ready;
  $("draft-form").hidden = !state.drafting;
  $("delete").hidden = !state.voice;
  $("voice-status").textContent = !state.ready ? t.needsModel : state.voice ? t.ready : t.needsVoice;
  $("language").disabled = busy || Boolean(recorder) || referenceLoading || !bridge;
  $("install").disabled = busy;
  $("consent").disabled = busy || Boolean(recorder) || referenceLoading;
  $("record").disabled = busy || referenceLoading || !$("consent").checked || Boolean(recorder && !recording);
  $("record").textContent = recording ? t.stop : t.record;
  $("import").disabled = $("record").disabled || Boolean(recorder);
  $("delete").disabled = busy || Boolean(recorder) || referenceLoading;
  $("save").disabled = busy;
  $("draft").disabled = busy || Boolean(recorder) || referenceLoading;
  $("generate").disabled = busy || Boolean(recorder) || referenceLoading || !state.ready || !state.voice || !$("text").value.trim();
  $("cancel").hidden = !busy;
}

async function call(action, args) {
  const result = await bridge.invoke(action, args);
  if (result?.error) throw new Error(result.error);
  return result;
}

async function refresh() {
  if (bridge) state = await call("status", { language: language() });
  if (state.drafting) $("sources-box").hidden = !$("news").checked;
  render();
}

function clearAudio() {
  $("audio").pause();
  $("audio").removeAttribute("src");
  $("audio").load();
  if (playbackUrl) URL.revokeObjectURL(playbackUrl);
  playbackUrl = undefined;
  $("result").hidden = true;
}

async function perform(progress, task) {
  if (operation) return;
  operation = new AbortController();
  const { signal } = operation;
  message(progress);
  render();
  try {
    await task(signal);
    if ($("status").textContent === progress || progress === t.weights) message("");
  } catch (error) {
    const code = signal.aborted ? "CANCELLED" : error.message;
    if (code === "MODEL_REQUIRED" || code === "RUNTIME_INVALID") await refresh().catch(() => {});
    message(t[code] || t.SYNTHESIS_FAILED, true);
    if (code === "SOURCES_REQUIRED") {
      $("news").checked = true;
      $("sources-box").hidden = false;
      $("sources").focus();
    }
  } finally {
    operation = undefined;
    render();
  }
}

async function referenceWav(blob) {
  if (!blob.size || blob.size > 18_000_000) throw new Error("INVALID_AUDIO");
  const context = new OfflineAudioContext(1, 1, 24000);
  const decoded = await context.decodeAudioData(await blob.arrayBuffer()).catch(() => null);
  if (!decoded || decoded.length < 240000 || decoded.length > 720000) throw new Error("INVALID_AUDIO");
  const wav = new Uint8Array(44 + decoded.length * 2);
  const view = new DataView(wav.buffer);
  const writeTag = (index, name) => wav.set(new TextEncoder().encode(name), index);
  writeTag(0, "RIFF");
  view.setUint32(4, wav.length - 8, true);
  writeTag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeTag(36, "data");
  view.setUint32(40, wav.length - 44, true);
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  let energy = 0;
  for (let frame = 0; frame < decoded.length; frame++) {
    let sample = 0;
    for (const channel of channels) sample += channel[frame];
    sample = Math.max(-1, Math.min(1, sample / channels.length));
    energy += sample * sample;
    view.setInt16(44 + frame * 2, Math.round(sample * 32767), true);
  }
  if (Math.sqrt(energy / decoded.length) < 0.003) throw new Error("INVALID_AUDIO");
  return wav;
}

function enroll(blob) {
  return perform(t.enrolling, async (signal) => {
    const wav = await referenceWav(blob);
    signal.throwIfAborted();
    const value = await call("enroll", { language: language(), consent: $("consent").checked, wav });
    state.voice = value.voice;
    clearAudio();
  });
}

async function record() {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    render();
    return;
  }
  referenceLoading = true;
  message(t.microphone);
  render();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const parts = [];
    const current = new MediaRecorder(stream);
    current.start();
    const started = performance.now();
    recorder = current;
    current.addEventListener("dataavailable", (event) => { if (event.data.size) parts.push(event.data); });
    const indicator = $("recording");
    indicator.hidden = false;
    indicator.textContent = t.recording + " · 0 s";
    const timer = setInterval(() => {
      indicator.textContent = t.recording + " · " + Math.floor((performance.now() - started) / 1000) + " s";
    }, 500);
    const limit = setTimeout(() => {
      if (current.state === "recording") current.stop();
      render();
    }, 29_500);
    const cleanup = () => {
      clearInterval(timer);
      clearTimeout(limit);
      window.removeEventListener("pagehide", cleanup);
      for (const track of stream.getTracks()) track.stop();
      indicator.hidden = true;
      recorder = undefined;
      render();
    };
    window.addEventListener("pagehide", cleanup, { once: true });
    current.addEventListener("error", () => {
      cleanup();
      message(t.NO_MIC, true);
    }, { once: true });
    current.addEventListener("stop", () => {
      if (recorder !== current) return;
      cleanup();
      void enroll(new Blob(parts, { type: current.mimeType }));
    }, { once: true });
    message("");
  } catch {
    for (const track of stream?.getTracks() || []) track.stop();
    recorder = undefined;
    message(t.NO_MIC, true);
  } finally {
    referenceLoading = false;
    render();
  }
}

$("language").addEventListener("change", () => {
  clearAudio();
  $("consent").checked = false;
  state.ready = false;
  state.voice = false;
  void perform(t.loading, refresh);
});
$("model-link").onclick = () => { void call("link", { destination: "model" }).catch(() => message(t.DOWNLOAD_FAILED, true)); };
$("license-link").onclick = () => { void call("link", { destination: "license" }).catch(() => message(t.DOWNLOAD_FAILED, true)); };
$("install").onclick = () => void perform(t.weights, async () => {
  try { await call("setup", { language: language() }); }
  finally { $("download").hidden = true; await refresh(); }
});
$("consent").onchange = render;
$("record").onclick = () => void record();
$("import").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (file) void enroll(file);
};
$("delete").onclick = () => {
  if (!window.confirm(t.deleteConfirm)) return;
  void perform(t.loading, async () => {
    await call("delete", { language: language() });
    clearAudio();
    await refresh();
  });
};
$("text").oninput = render;
$("news").onchange = () => { $("sources-box").hidden = !$("news").checked; };
$("draft-form").onsubmit = (event) => {
  event.preventDefault();
  void perform(t.drafting, async () => {
    const value = await call("draft", {
      prompt: $("prompt").value, seconds: $("seconds").valueAsNumber,
      language: language(), tone: $("tone").value, news: $("news").checked, sources: $("sources").value,
    });
    $("text").value = value.script;
    $("text").focus();
  });
};
$("generate").onclick = () => void perform(t.generating, async () => {
  const value = await call("generate", { language: language(), text: $("text").value, tone: $("tone").value });
  clearAudio();
  playbackUrl = URL.createObjectURL(new Blob([value.wav], { type: "audio/wav" }));
  $("audio").src = playbackUrl;
  const seconds = Math.round(value.duration);
  $("duration").textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " · WAV";
  $("result").hidden = false;
});
$("save").onclick = () => void perform(t.loading, async () => {
  const value = await call("save");
  if (value.saved) message(t.saved);
});
$("cancel").onclick = () => {
  operation?.abort();
  void call("cancel").catch(() => {});
};
bridge?.progress(({ stage, percent }) => {
  $("download").hidden = false;
  if (stage === "weights") $("download").value = percent;
  else $("download").removeAttribute("value");
  message(stage === "weights" ? t.weights + " " + percent + "%" : t.runtime);
});

if (bridge) void perform(t.loading, refresh);
else { render(); message(t.desktopOnly, true); }

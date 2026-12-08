const $ = (id) => document.getElementById(id);
const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
const en = {
  language: "Voice language", yourVoice: "Your voice", script: "Script", spoken: "Text to read",
  setupHint: "VoiceMe downloads the language model and verification tools used on this PC.",
  downloadModel: "Download model",
  referenceHint: "Record or import 10 to 30 seconds of your own voice. Use clear speech without background music.",
  consent: "This is my own voice and I consent to replicating it on this computer.",
  record: "Record", stop: "Stop recording", import: "Import", delete: "Delete my voice",
  recordAgain: "Record my voice again", replaceFile: "Replace from a file",
  voiceLanguage: { fr: "French", en: "English" },
  replaceConfirm: (language) => `Replace your ${language} voice? Your current voice is kept until the replacement succeeds.`,
  voiceSaved: (language) => `${language} voice updated.`,
  scriptLimit: "Up to 8,000 characters per generation.",
  prompt: "What should your voice say?", seconds: "Target length (seconds)", news: "Current events",
  sources: "Facts and excerpts from dated sources", draft: "Write script", tone: "Tone", neutral: "Natural",
  calm: "Calm", energetic: "Energetic", toneHint: "Tone controls speed and pauses. Punctuation guides the reading.",
  generate: "Generate audio", cancel: "Cancel", result: "Your audio", save: "Save WAV",
  needsModel: "Set up the local model", needsVoice: "Create a voice profile", ready: "Your voice is ready",
  microphone: "Requesting microphone access…", recording: "Recording", loading: "Loading…",
  weights: "Downloading the voice model…", runtime: "Preparing the Windows runtime…", quality: "Downloading the verification tools…",
  enrolling: "Creating your voice profile…", generating: "Generating…", drafting: "Writing your script…",
  omitted: (passage) => `VoiceMe could not verify this passage. Generate again or review the wording. “${passage}”`,
  VERIFICATION_FAILED: "VoiceMe could not finish checking the audio. Try generating it again.",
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
  ACCOUNT_REQUIRED: "Sign in or create a free account to continue.",
  SUBSCRIPTION_REQUIRED: "Your 3-day free trial has ended. To continue: €10 a month or €100 a year.",
  account: "Account",
  SIGN_IN_REQUIRED: "Sign in to your kayaXstudio account to continue.",
  EMAIL_NOT_VERIFIED: "Verify your email address to continue.",
  ACCESS_UNAVAILABLE: "VoiceMe could not check your access. Check your internet connection and try again.",
  RUNTIME_INVALID: "Windows runtime integrity could not be verified. Download the model again.",
  UNSUPPORTED_PLATFORM: "The Pocket TTS runtime requires Windows x64 and an AVX2-capable processor.",
  SYNTHESIS_FAILED: "VoiceMe could not finish. Check the recording or script and try again.",
};
const fr = {
  recordAgain: "Réenregistrer ma voix", replaceFile: "Remplacer depuis un fichier",
  voiceLanguage: { fr: "française", en: "anglaise" },
  replaceConfirm: (language) => `Remplacer votre voix ${language} ? Votre voix actuelle est conservée jusqu’à la réussite du remplacement.`,
  voiceSaved: (language) => `Voix ${language} mise à jour.`,
  stop: "Arrêter l’enregistrement", needsModel: "Préparer le modèle local", needsVoice: "Créer un profil vocal",
  ready: "Votre voix est prête", microphone: "Autorisation du microphone…", recording: "Enregistrement", loading: "Chargement…",
  weights: "Téléchargement du modèle vocal…", runtime: "Préparation du moteur Windows…", quality: "Téléchargement des outils de vérification…",
  enrolling: "Création de votre profil vocal…", generating: "Génération…", drafting: "Rédaction du script…",
  omitted: (passage) => `VoiceMe n’a pas pu vérifier ce passage. Relancez la génération ou revoyez la formulation. « ${passage} »`,
  VERIFICATION_FAILED: "VoiceMe n’a pas pu terminer la vérification de l’audio. Relancez la génération.",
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
  ACCOUNT_REQUIRED: "Connectez-vous ou créez un compte gratuit pour continuer.",
  SUBSCRIPTION_REQUIRED: "Votre essai gratuit de 3 jours est terminé. Pour continuer : 10 € par mois ou 100 € par an.",
  SIGN_IN_REQUIRED: "Connectez-vous à votre compte kayaXstudio pour continuer.",
  EMAIL_NOT_VERIFIED: "Validez votre adresse email pour continuer.",
  ACCESS_UNAVAILABLE: "VoiceMe n’a pas pu vérifier votre accès. Vérifiez votre connexion Internet, puis réessayez.",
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
if (window.voiceMe?.account) $("account").onclick = () => void window.voiceMe.account().catch(() => {});
else $("account").hidden = true;

let state = { ready: false, voice: false, drafting: false };
let operation;
let finalizing = false;
let recorder;
let cancelRecording;
let playbackUrl;
let referenceLoading = false;
const bridge = window.voiceMe;
const language = () => $("language").value;

function message(text, error = false) {
  $("status").textContent = text;
  $("status").toggleAttribute("data-error", error);
  $("generation-animation").hidden = text !== t.generating;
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
  $("record").textContent = recording ? t.stop : state.voice ? t.recordAgain : t.record;
  $("import").textContent = state.voice ? t.replaceFile : t.import;
  $("import").disabled = $("record").disabled || Boolean(recorder);
  $("delete").disabled = busy || Boolean(recorder) || referenceLoading;
  $("save").disabled = busy;
  $("draft").disabled = busy || Boolean(recorder) || referenceLoading;
  $("generate").disabled = busy || Boolean(recorder) || referenceLoading || !state.ready || !state.voice || !$("text").value.trim();
  $("cancel").hidden = finalizing || (!busy && !recording);
}

async function call(action, args) {
  const result = await bridge.invoke(action, args);
  if (result?.error) throw Object.assign(new Error(result.error), { passage: result.passage });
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
    const code = signal.aborted && !finalizing ? "CANCELLED" : error.message;
    if (code === "MODEL_REQUIRED" || code === "RUNTIME_INVALID") await refresh().catch(() => {});
    message(code === "SUSPECTED_OMISSION" && typeof error.passage === "string"
      ? t.omitted(error.passage) : t[code] || t.SYNTHESIS_FAILED, true);
    if (code === "SOURCES_REQUIRED") {
      $("news").checked = true;
      $("sources-box").hidden = false;
      $("sources").focus();
    }
  } finally {
    finalizing = false;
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
    const selectedLanguage = language();
    const wav = await referenceWav(blob);
    signal.throwIfAborted();
    const value = await call("enroll", { language: selectedLanguage, consent: $("consent").checked, wav });
    state.voice = value.voice;
    clearAudio();
    message(t.voiceSaved(t.voiceLanguage[selectedLanguage]));
  });
}

async function record() {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    render();
    return;
  }
  if (!confirmReplacement()) return;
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
    let cancelled = false;
    cancelRecording = () => {
      cancelled = true;
      if (current.state === "recording") current.stop();
    };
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
      cancelRecording = undefined;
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
      if (cancelled) { message(t.CANCELLED); return; }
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
function confirmReplacement() {
  return !state.voice || window.confirm(t.replaceConfirm(t.voiceLanguage[language()]));
}
$("import").onclick = () => { if (confirmReplacement()) $("file").click(); };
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
  if (finalizing) return;
  if (cancelRecording) { cancelRecording(); return; }
  operation?.abort();
  void call("cancel").catch(() => {});
};
bridge?.finalizing?.(() => {
  if (operation) {
    finalizing = true;
    render();
  }
});
bridge?.progress(({ stage, percent }) => {
  $("download").hidden = false;
  if (stage === "weights" || stage === "quality") $("download").value = percent;
  else $("download").removeAttribute("value");
  message(stage === "runtime" ? t.runtime : t[stage] + " " + percent + "%");
});

if (bridge) void perform(t.loading, refresh);
else { render(); message(t.desktopOnly, true); }

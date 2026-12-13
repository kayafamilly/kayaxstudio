import { VibeTestLive, liveMicrophoneConstraints } from "../../../app_store/vibetest/live.ts";
import { prepareFeedbackTranscript } from "../../../app_store/vibetest/feedback-transcript.ts";
import { categories, pitchStages, socialLevels } from "../../../app_store/vibetest/practice.ts";
import { changeScene } from "../../ui/motion.js";

const language = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
const fr = language === "fr";
const t = fr ? {
  account:"Compte", prepare:"Préparer", interview:"Passer l’entretien", report:"Lire le bilan",
  readyStep:"Prêt à démarrer", transcript:"Transcription", transcriptEmpty:"La conversation s’affichera ici au fil de l’entretien.",
  setupTitle:"Préparez votre entretien", setupLead:"Indiquez le poste visé. TestMe adaptera les questions à votre candidature.",
  guide:"Le déroulement",
  guideRole:"Préparer", guideRoleCopy:"Renseignez le poste. Ajoutez un CV si vous voulez des questions sur votre parcours.",
  guideTalk:"Passer l’entretien", guideTalkCopy:"Répondez à voix haute. La transcription apparaît au fil de l’échange.",
  guideReview:"Relire le bilan", guideReviewCopy:"Repérez vos points forts et choisissez une réponse à retravailler.",
  mode:"Comment renseigner le poste ?", manual:"Décrire le poste", url:"Utiliser le lien d’une offre", role:"Intitulé du poste",
  jobDescription:"Description de l’offre (facultatif)", jobUrl:"Lien HTTPS de l’offre", language:"Langue de l’entretien", cv:"CV (facultatif)", cvFormat:"PDF, DOCX ou TXT",
  cvNeedsText:"Ce PDF volumineux ne contient pas de texte lisible. Choisissez une version avec texte sélectionnable, un DOCX ou un TXT.",
  privacy:"Le micro s’active au démarrage. L’entretien utilise Google Gemini en ligne. Les éléments de candidature servent à personnaliser les questions.",
  prepareAction:"Préparer les questions", preparing:"Préparation en cours…", ready:"Prêt à vous entraîner ?", readyLead:"Le recruteur IA posera la première question. Vous pouvez terminer à tout moment.",
  edit:"Modifier le poste", start:"Démarrer l’entretien", interviewTitle:"Entretien en direct", finish:"Terminer et voir le bilan",
  reportTitle:"Votre bilan", saveReport:"Enregistrer le bilan", reportSaved:"Bilan enregistré.", timeLeft:"Temps restant", restart:"Nouvel entretien", retry:"Réessayer le bilan", generating:"Analyse de vos réponses…",
  reportBusy:"Gemini met trop de temps à répondre. Vous pouvez relancer le bilan de cet entretien.",
  reportFailed:"Le bilan n’a pas pu être produit. Vous pouvez réessayer avec vos réponses actuelles.",
  candidate:"Vous", recruiter:"Recruteur IA", strengths:"Points forts", improvements:"Axes d’amélioration", nextSteps:"Prochaines étapes",
  connecting:"Connexion du micro et du recruteur…", connected:"Micro actif. Parlez naturellement.", reconnecting:"Reconnexion en cours…", failed:"Connexion interrompue.",
  empty:"Il faut au moins une réponse pour produire un bilan.",
  trial:"Le premier entretien est offert. Les suivants utilisent votre clé Google AI Studio.",
  accountSet:"Votre accès IA est prêt.",
  accountNeeded:"Pour utiliser l’IA, connectez-vous ou créez un compte gratuit.",
  keyNeeded:"Pour utiliser l’IA, ajoutez votre clé Google. Elle est gratuite et se crée en une minute.",
  subscriptionNeeded:"Votre essai gratuit de 3 jours est terminé. Pour continuer : 10 € par mois ou 100 € par an.",
  verify:"Confirmez votre adresse email, puis connectez-vous pour continuer.",
  network:"La connexion au service a échoué. Vérifiez Internet et réessayez.",
  invalid:"Vérifiez les champs et le format du CV, puis réessayez.",
  jobError:"Cette offre est inaccessible. Collez sa description pour continuer.",
  microphone:"Le micro est inaccessible. Vérifiez le périphérique et les autorisations microphone dans Windows.",
  quota:"Le quota Google Gemini est atteint. Réessayez plus tard ou vérifiez votre clé.",
  expired:"La session a expiré. Démarrez un nouvel entretien.",
  generic:"TestMe est temporairement indisponible. Réessayez dans un instant.",
  updateReady:"Une nouvelle version est prête. Terminez votre session, puis mettez à jour.",
  updateRequired:"Cette version de TestMe n’est plus prise en charge. Fermez TestMe pour la mettre à jour depuis le Store.",
} : {
  account:"Account", prepare:"Prepare", interview:"Take the interview", report:"Read your review",
  readyStep:"Ready", transcript:"Transcript", transcriptEmpty:"The conversation will appear here as the interview progresses.",
  setupTitle:"Prepare for your interview", setupLead:"Tell TestMe what role you’re applying for so it can tailor its questions.",
  guide:"What to expect",
  guideRole:"Prepare", guideRoleCopy:"Enter the role. Add a résumé if you want questions about your experience.",
  guideTalk:"Take the interview", guideTalkCopy:"Answer out loud and follow the transcript as it appears.",
  guideReview:"Read your review", guideReviewCopy:"See what worked and choose an answer to improve.",
  mode:"How would you like to add the role?", manual:"Describe the role", url:"Use a job posting link", role:"Job title",
  jobDescription:"Job description (optional)", jobUrl:"HTTPS job posting link", language:"Interview language", cv:"Résumé (optional)", cvFormat:"PDF, DOCX or TXT",
  cvNeedsText:"This large PDF has no readable text. Choose a PDF with selectable text, a DOCX or a TXT file.",
  privacy:"The microphone turns on when you start. The interview uses Google Gemini online. Your application details help tailor the questions.",
  prepareAction:"Prepare the questions", preparing:"Preparing your interview…", ready:"Ready to practise?", readyLead:"The AI recruiter will ask the first question. You can finish at any time.",
  edit:"Edit the role", start:"Start interview", interviewTitle:"Live interview", finish:"Finish and see my review",
  reportTitle:"Your review", saveReport:"Save the review", reportSaved:"Review saved.", timeLeft:"Time left", restart:"New interview", retry:"Retry review", generating:"Reviewing your answers…",
  reportBusy:"Gemini is taking too long to respond. You can retry the review for this interview.",
  reportFailed:"The review could not be generated. You can try again with your current answers.",
  candidate:"You", recruiter:"AI recruiter", strengths:"Strengths", improvements:"Areas to improve", nextSteps:"Next steps",
  connecting:"Connecting the microphone and recruiter…", connected:"Microphone on. Speak naturally.", reconnecting:"Reconnecting…", failed:"Connection interrupted.",
  empty:"Give at least one answer to get a review.",
  trial:"Your first interview is free. Later interviews use your Google AI Studio key.",
  accountSet:"Your AI access is ready.",
  accountNeeded:"To use the AI, sign in or create a free account.",
  keyNeeded:"To use the AI, add your Google key. It is free and takes a minute to create.",
  subscriptionNeeded:"Your 3-day free trial has ended. To continue: €10 a month or €100 a year.",
  verify:"Confirm your email address, then sign in to continue.",
  network:"The service connection failed. Check your internet connection and try again.",
  invalid:"Check the fields and the résumé format, then try again.",
  jobError:"This posting is unavailable. Paste the job description to continue.",
  microphone:"The microphone is unavailable. Check your device and microphone permissions in Windows.",
  quota:"The Google Gemini quota has been reached. Try again later or check your key.",
  expired:"This session expired. Start a new interview.",
  generic:"TestMe is temporarily unavailable. Try again in a moment.",
  updateReady:"A new version is ready. Finish your session, then update.",
  updateRequired:"This version of TestMe is no longer supported. Close TestMe to update it from the Store.",
};
Object.assign(t, fr ? {
  chooseStep: "Choisir", chooseTitle: "Choisissez votre entraînement", chooseLead: "Pratiquez à voix haute et repartez avec des pistes concrètes.",
  projectName: "Nom du projet", projectStage: "Stade du projet", projectSummary: "Décrivez votre projet",
  projectHint: "Quel problème résolvez-vous, pour qui et avec quelle solution ? Ajoutez les premiers résultats si vous en avez.",
  scenario: "Décrivez votre situation", difficulty: "Difficulté", socialGoal: "Ce que vous voulez obtenir ou pratiquer (facultatif)",
  socialHint: "Précisez à qui vous parlez et ce qui se passe. Vous choisissez la scène et le rôle de votre interlocuteur.",
  socialExamples: "Exemples pour vous inspirer",
  socialExample1: "J’arrive seul à une soirée et je veux rejoindre une conversation. Joue une personne que je viens de rencontrer.",
  socialExample2: "Mon colocataire invite souvent du monde tard. Joue mon colocataire pendant que je lui propose un accord.",
  socialExample3: "Une amie me demande encore de lui prêter de l’argent. Joue cette amie pendant que je lui pose une limite.",
  socialPreparing: "Gemini prépare votre situation…",
  socialPreparationBusy: "Gemini n’a pas terminé la préparation. Votre situation est toujours là. Réessayez.",
  socialInvalid: "Décrivez la situation en au moins 12 caractères et vérifiez les champs.",
  socialGuide: "Décrivez votre propre situation. Votre interlocuteur improvisera en fonction de vos réponses.",
  socialPrivacy: "Votre description est envoyée à Gemini pour préparer la scène. Le micro s’active au démarrage de la simulation.",
  otherCategory: "Choisir un autre entraînement", replay: "Rejouer la situation", prepareExercise: "Préparer la simulation",
  startExercise: "Démarrer la simulation", editExercise: "Modifier la préparation", liveExercise: "Simulation en direct",
  practice: "Passer la simulation", investor: "Jury d’investisseurs", partner: "Interlocuteur IA",
  pitchReady: "Présentez votre projet et répondez aux objections. Le jury vous dira s’il souhaite un deuxième rendez-vous et pourquoi.",
  juryVerdict: "Verdict du jury", convinced: "Jury convaincu", not_convinced: "Jury non convaincu",
  completed: "Déjà réalisé ou observé", planned: "Prévu ou à valider",
  noCompleted: "Aucun résultat ou travail réalisé n’a été décrit.", noPlanned: "Aucun projet ou point à valider n’a été formulé.",
  exerciseGuide: "Choisissez une situation et donnez le contexte utile. Les relances s’adaptent à vos réponses.",
  exercisePrivacy: "Le micro s’active au démarrage. La simulation utilise Google Gemini en ligne.",
  connectingExercise: "Connexion du micro et de l’interlocuteur…",
  exerciseTranscript: "La transcription s’affiche au fil de la simulation.",
  trial: "Le premier entraînement est offert. Les suivants utilisent votre clé Google AI Studio.",
} : {
  chooseStep: "Choose", chooseTitle: "Choose your practice", chooseLead: "Practise out loud and get concrete feedback.",
  projectName: "Project name", projectStage: "Project stage", projectSummary: "Describe your project",
  projectHint: "What problem do you solve, for whom, and how? Add initial results if you have them.",
  scenario: "Describe your situation", difficulty: "Difficulty", socialGoal: "What you want to achieve or practise (optional)",
  socialHint: "Say who you’re talking to and what’s happening. You choose the scene and the role your partner plays.",
  socialExamples: "Examples to get you started",
  socialExample1: "I’ve arrived at a party alone and want to join a conversation. Play someone I’ve just met.",
  socialExample2: "My flatmate often invites people over late. Play my flatmate while I suggest an agreement.",
  socialExample3: "A friend keeps asking to borrow money. Play my friend while I practise setting a boundary.",
  socialPreparing: "Gemini is preparing your situation…",
  socialPreparationBusy: "Gemini couldn’t finish preparing the scene. Your description is still here. Please try again.",
  socialInvalid: "Describe the situation in at least 12 characters and check the fields.",
  socialGuide: "Describe your own situation. Your conversation partner will improvise based on your replies.",
  socialPrivacy: "Your description is sent to Gemini to prepare the scene. The microphone turns on when you start the simulation.",
  otherCategory: "Choose another practice", replay: "Practise again", prepareExercise: "Prepare the simulation",
  startExercise: "Start simulation", editExercise: "Edit preparation", liveExercise: "Live simulation",
  practice: "Run the simulation", investor: "Investor panel", partner: "AI conversation partner",
  pitchReady: "Present your project and respond to objections. The panel will tell you whether they want a second meeting and why.",
  juryVerdict: "Panel verdict", convinced: "Panel convinced", not_convinced: "Panel not convinced",
  completed: "Completed or observed", planned: "Planned or untested",
  noCompleted: "No completed work or observed results were described.", noPlanned: "No plans or untested claims were described.",
  exerciseGuide: "Choose a situation and add any useful context. Follow-up questions adapt to your answers.",
  exercisePrivacy: "The microphone turns on when you start. The simulation uses Google Gemini online.",
  connectingExercise: "Connecting the microphone and the other speaker…",
  exerciseTranscript: "The transcript appears as the simulation progresses.",
  trial: "Your first practice is free. Later sessions use your Google AI Studio key.",
});
const $ = (id) => document.getElementById(id);
const audioDisplay = document.querySelector(".audio-display");
document.documentElement.lang = language;
$("language").value = language;
$("role").placeholder = fr ? "Ex. Chef de projet" : "E.g. Project manager";
for (const el of document.querySelectorAll("[data-text]")) el.textContent = t[el.dataset.text];
const apiRoot = "/api/vibetest/";
let preparation;
let live;
let recovery;
let liveModel;
let sessionDeadline = 0;
let turns = [];
let stream;
let finishing = false;
let reportBusy = false;
const stages = ["choose", "setup", "ready", "interview", "report"];
let category = "job-interview";
let activeStage;
let closeAt;
let accessGate = "";
let accessRequest = 0;

function show(stage) {
  const previous = activeStage;
  if (stage === previous) return;
  activeStage = stage;
  const render = () => {
    for (const id of stages) $(id).hidden = id !== stage;
    for (const item of document.querySelectorAll("[data-step]")) {
      item.setAttribute("aria-current", item.dataset.step === stage ? "step" : "false");
      item.toggleAttribute("data-complete", stages.indexOf(item.dataset.step) < stages.indexOf(stage));
    }
    $(stage + "-title").focus({ preventScroll: true });
    document.scrollingElement.scrollTop = 0;
  };
  if (!previous) return render();
  const direction = stages.indexOf(stage) < stages.indexOf(previous) ? "back" : "forward";
  const root = document.documentElement;
  root.toggleAttribute("data-report-arrival", previous === "interview" && stage === "report");
  changeScene($("scene"), render, direction, stage === "report" ? 420 : 370);
}

function banner(message = "", info = false) {
  $("warning").hidden = !message;
  $("warning").textContent = message;
  $("warning").setAttribute("role", info ? "status" : "alert");
}

async function call(operation, data) {
  const options = data === undefined ? {} : {
    method: "POST",
    body: data instanceof FormData ? data : JSON.stringify(data),
    headers: data instanceof FormData ? undefined : { "Content-Type": "application/json" },
  };
  let response;
  try { response = await fetch(apiRoot + operation, options); }
  catch { throw new Error("NETWORK_ERROR"); }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || "NETWORK_ERROR");
  return result;
}

function errorMessage(code) {
  if (code === "ACCOUNT_REQUIRED") { requireAccount(code); return t.accountNeeded; }
  if (code === "API_KEY_REQUIRED") { requireAccount(code); return t.keyNeeded; }
  if (code === "SUBSCRIPTION_REQUIRED") { requireAccount(code); return t.subscriptionNeeded; }
  if (code === "SIGN_IN_REQUIRED" || code === "EMAIL_NOT_VERIFIED") { requireAccount(code); return t.verify; }
  if (code === "CV_PDF_NEEDS_TEXT") return t.cvNeedsText;
  if (["INVALID_CV", "UNREADABLE_CV", "INVALID_INPUT"].includes(code)) return t.invalid;
  if (["UNREADABLE_JOB", "JOB_SOURCE_BLOCKED"].includes(code)) return t.jobError;
  if (["PROVIDER_QUOTA", "DAILY_LIMIT"].includes(code)) return t.quota;
  if (code === "INVALID_SESSION") return t.expired;
  if (code === "NETWORK_ERROR") return t.network;
  if (code === "MIC_DENIED") return t.microphone;
  if (code === "APP_UPDATE_REQUIRED") return t.updateRequired;
  return t.generic;
}

function requireAccount(code) {
  accessGate = code;
  $("prepare-action").formNoValidate = Boolean(code);
}

async function access() {
  const request = ++accessRequest;
  try {
    const state = await call("access");
    if (request !== accessRequest) return;
    requireAccount(state.verificationRequired ? "EMAIL_NOT_VERIFIED" :
      state.signedIn && !state.keyConnected ? "API_KEY_REQUIRED" :
      !state.signedIn && !state.trialAvailable ? "ACCOUNT_REQUIRED" : "");
    if (activeStage === "setup" || activeStage === "choose") {
      if (state.verificationRequired) banner(t.verify);
      else if (accessGate) banner(accessGate === "API_KEY_REQUIRED" ? t.keyNeeded : t.accountNeeded);
      else banner(state.keyConnected ? t.accountSet : t.trial, true);
    }
  } catch (error) {
    if (request === accessRequest && (activeStage === "setup" || activeStage === "choose")) banner(errorMessage(error.message));
  }
}

const fields = { "job-interview": "job-fields", "business-pitch": "pitch-fields", "social-me": "social-fields" };
const jobMode = () => category === "job-interview";
const partner = () => jobMode() ? t.recruiter : category === "business-pitch" ? t.investor : t.partner;
for (const [id, options] of [["project-stage", pitchStages], ["difficulty", socialLevels]]) {
  for (const [key, value] of Object.entries(options)) $(id).add(new Option(value[language], key));
}
$("difficulty").value = "realistic";
for (const [id, info] of Object.entries(categories)) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "training-card";
  card.dataset.category = id;
  const title = document.createElement("strong");
  title.textContent = info.name;
  const description = document.createElement("span");
  description.textContent = info[language];
  card.append(title, description);
  card.onclick = () => {
    category = id;
    for (const [key, field] of Object.entries(fields)) $(field).disabled = $(field).hidden = key !== category;
    const job = jobMode();
    const strings = {
      "setup-title": job ? t.setupTitle : info.name,
      "prepare-action": job ? t.prepareAction : t.prepareExercise,
      "interview-title": job ? t.interviewTitle : t.liveExercise,
      start: job ? t.start : t.startExercise,
      edit: job ? t.edit : t.editExercise,
      restart: job ? t.restart : t.replay,
    };
    for (const [element, value] of Object.entries(strings)) $(element).textContent = value;
    for (const [key, value] of Object.entries({
      setupLead: job ? t.setupLead : info[language],
      privacy: job ? t.privacy : category === "social-me" ? t.socialPrivacy : t.exercisePrivacy,
      guideRoleCopy: job ? t.guideRoleCopy : category === "social-me" ? t.socialGuide : t.exerciseGuide,
      readyLead: job ? t.readyLead : category === "business-pitch" ? t.pitchReady : t.exercisePrivacy,
      interview: job ? t.interview : t.practice, guideTalk: job ? t.guideTalk : t.practice,
      transcriptEmpty: job ? t.transcriptEmpty : t.exerciseTranscript,
    })) document.querySelector(`[data-text="${key}"]`).textContent = value;
    banner();
    show("setup");
    void access();
  };
  $("categories").append(card);
}

function switchMode() {
  const manual = $("mode").value === "manual";
  $("role-row").hidden = $("description-row").hidden = !manual;
  $("role").disabled = $("description").disabled = !manual;
  $("url-row").hidden = manual;
  $("url").disabled = manual;
  $("url").required = !manual;
}

$("mode").onchange = switchMode;
$("account").onclick = () => void window.kayaAgent.account(language, accessGate).catch(() => banner(t.network));
window.kayaAgent.accountClosed(() => void access());
// Desktop 1.10.0 announces a new version without interrupting the session in progress.
window.kayaAgent.onUpdateAvailable?.(({ required }) => {
  $("update-banner").textContent = required ? t.updateRequired : t.updateReady;
  $("update-banner").hidden = false;
});
$("prepare-form").onsubmit = async (event) => {
  event.preventDefault();
  if ($("prepare-action").disabled) return;
  if (accessGate) return $("account").click();
  const form = new FormData(event.currentTarget);
  const social = category === "social-me";
  if (social && String(form.get("situation")).trim().length < 12) {
    banner(t.socialInvalid);
    $("situation").focus();
    return;
  }
  form.set("category", category);
  const cv = jobMode() ? $("cv").files[0] : null;
  if (!cv) form.delete("cv");
  $("prepare-action").disabled = true;
  $("back-to-categories").disabled = true;
  if (social) $("social-fields").disabled = $("language").disabled = true;
  $("prepare-action").textContent = social ? t.socialPreparing : t.preparing;
  banner();
  try {
    if (cv) {
      const { prepareCv } = await import("/cv.js");
      form.set("cv", await prepareCv(cv));
    }
    preparation = await call("prepare", form);
    recovery = liveModel = null;
    sessionDeadline = 0;
    const context = category === "business-pitch" ? pitchStages[form.get("projectStage")][language]
      : category === "social-me" ? socialLevels[form.get("difficulty")][language] : "";
    $("prepared-role").textContent = context ? `${preparation.role} · ${context}` : preparation.role;
    show("ready");
  } catch (error) {
    if (["UNREADABLE_JOB", "JOB_SOURCE_BLOCKED"].includes(error.message)) {
      $("mode").value = "manual";
      switchMode();
      $("role").focus();
    }
    banner(social && error.message === "INVALID_INPUT" ? t.socialInvalid
      : social && ["PROVIDER_BUSY", "SERVICE_UNAVAILABLE"].includes(error.message) ? t.socialPreparationBusy
      : errorMessage(error.message));
  } finally {
    if (social) $("social-fields").disabled = $("language").disabled = false;
    $("prepare-action").disabled = false;
    $("back-to-categories").disabled = false;
    $("prepare-action").textContent = jobMode() ? t.prepareAction : t.prepareExercise;
  }
};

function appendTurn(turn) {
  const transcript = $("transcript");
  const nearBottom = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 36;
  const line = document.createElement("p");
  line.className = turn.speaker;
  const label = document.createElement("strong");
  label.textContent = turn.speaker === "recruiter" ? partner() : t.candidate;
  line.append(label, document.createTextNode(turn.text));
  transcript.append(line);
  if (nearBottom) transcript.scrollTop = transcript.scrollHeight;
}

$("start").onclick = async () => {
  if ($("start").disabled) return;
  $("start").disabled = true;
  $("finish").disabled = true;
  $("transcript").replaceChildren();
  audioDisplay.style.removeProperty("--volume");
  $("status").textContent = jobMode() ? t.connecting : t.connectingExercise;
  $("interview").dataset.connection = "connecting";
  banner();
  show("interview");
  try {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: liveMicrophoneConstraints }); }
    catch { throw new Error("MIC_DENIED"); }
    const session = recovery
      ? await call("reconnect", { id: preparation.id, recovery, model: liveModel, resume: false, transcript: [] })
      : await call("session", { id: preparation.id, extendedThinking: true, liveProtocol: 2 });
    recovery = session.recovery || recovery;
    liveModel = session.model;
    // The server sets the length of each category; 29 minutes is the length of TestMe 1.6.0 sessions.
    if (!sessionDeadline) sessionDeadline = Date.now() + (Number(session.maxSeconds) > 0 ? Number(session.maxSeconds) : 29 * 60) * 1000;
    startTimer();
    live = new VibeTestLive(session.token, session.model, preparation.id, recovery, stream, {
      onStatus: (status) => {
        $("status").textContent = status === "connecting" && !jobMode() ? t.connectingExercise : t[status];
        $("interview").dataset.connection = status;
      },
      onTurn: appendTurn,
      onLevel: (level) => audioDisplay.style.setProperty("--volume", level),
      onFailure: (reason) => void finish(reason || "NETWORK_ERROR"),
      onComplete: () => void finish(),
    }, !jobMode(), { lifecycle: session.lifecycle, fallbacks: session.fallbacks, opening: session.opening, resumePrompt: session.resumePrompt });
    await live.start();
    if (activeStage !== "interview") return;
    $("finish").disabled = false;
    closeAt = setTimeout(() => void finish(), Math.max(0, sessionDeadline - Date.now()));
  } catch (error) {
    await stop();
    if (["INVALID_SESSION", "ACCOUNT_REQUIRED", "API_KEY_REQUIRED", "SIGN_IN_REQUIRED", "EMAIL_NOT_VERIFIED", "SUBSCRIPTION_REQUIRED"].includes(error.message)) {
      recovery = liveModel = null;
      show("setup");
    } else show("ready");
    banner(errorMessage(error.message));
  } finally { $("start").disabled = false; }
};

async function stop() {
  clearTimeout(closeAt);
  const current = live;
  live = null;
  try { await current?.close(); }
  finally {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  return current?.getTranscript() || [];
}

async function finish(reason) {
  if (finishing) return;
  finishing = true;
  $("finish").disabled = true;
  try {
    turns = prepareFeedbackTranscript(await stop());
    banner(reason ? errorMessage(reason) : "");
    show("report");
    await getReport();
  } finally { finishing = false; }
}

function reportGroup(key, values, emptyText) {
  const section = document.createElement("section");
  section.className = "results-group";
  section.dataset.group = key;
  const heading = document.createElement("h3");
  heading.textContent = t[key];
  section.append(heading);
  if (!values.length && emptyText) {
    const message = document.createElement("p");
    message.textContent = emptyText;
    section.append(message);
  }
  if (key === "nextSteps") {
    const list = document.createElement("ol");
    for (const step of values) {
      const item = document.createElement("li");
      item.textContent = step;
      list.append(item);
    }
    section.append(list);
    return section;
  }
  for (const value of values) {
    const point = document.createElement("article");
    const title = document.createElement("strong");
    const quote = document.createElement("blockquote");
    title.textContent = value.title;
    quote.textContent = value.evidence;
    point.append(title, quote);
    if (value.advice) {
      const advice = document.createElement("p");
      advice.textContent = value.advice;
      point.append(advice);
    }
    section.append(point);
  }
  return section;
}

function pitchVerdict({ verdict, rationale }) {
  const section = document.createElement("section");
  section.className = "results-group jury-verdict";
  section.dataset.verdict = verdict;
  section.setAttribute("aria-labelledby", "jury-verdict-heading");
  const label = document.createElement("p");
  label.className = "verdict-label";
  label.textContent = t.juryVerdict;
  const heading = document.createElement("h2");
  heading.id = "jury-verdict-heading";
  heading.textContent = verdict === "convinced" ? t.convinced : t.not_convinced;
  const reason = document.createElement("p");
  reason.textContent = rationale;
  section.append(label, heading, reason);
  return section;
}

async function getReport() {
  if (reportBusy) return;
  $("retry").hidden = true;
  if (!turns.some((turn) => turn.speaker === "candidate")) {
    $("report-status").textContent = t.empty;
    return;
  }
  reportBusy = true;
  $("restart").disabled = true;
  $("other-category").disabled = true;
  $("report-status").textContent = t.generating;
  try {
    const report = await call("feedback", { id: preparation.id, recovery, transcript: turns });
    $("report-status").textContent = report.summary;
    const groups = ["nextSteps", "strengths", "improvements"]
      .filter((key) => report[key].length).map((key) => reportGroup(key, report[key]));
    if (category === "business-pitch" && report.pitch) {
      const { completed, planned } = report.pitch;
      groups.unshift(pitchVerdict(report.pitch),
        reportGroup("completed", completed, t.noCompleted), reportGroup("planned", planned, t.noPlanned));
    }
    $("results").toggleAttribute("data-single-analysis", !report.strengths.length || !report.improvements.length);
    $("results").replaceChildren(...groups);
  } catch (error) {
    $("report-status").textContent = error.message === "PROVIDER_BUSY" ? t.reportBusy
      : error.message === "FEEDBACK_FAILED" ? t.reportFailed : errorMessage(error.message);
    $("retry").hidden = error.message === "INVALID_SESSION";
  } finally {
    reportBusy = false;
    $("restart").disabled = false;
    $("other-category").disabled = false;
  }
}

// A visible countdown, so nobody is surprised when the session ends.
let timer = 0;
function startTimer() {
  clearInterval(timer);
  const tick = () => {
    const left = Math.max(0, sessionDeadline - Date.now());
    if (!sessionDeadline || activeStage !== "interview") { clearInterval(timer); $("timer").textContent = ""; return; }
    const minutes = Math.floor(left / 60000);
    const seconds = String(Math.floor(left / 1000) % 60).padStart(2, "0");
    $("timer").textContent = `${t.timeLeft} · ${minutes}:${seconds}`;
    $("timer").dataset.low = String(left < 3 * 60000);
  };
  tick();
  timer = setInterval(tick, 1000);
}

$("save-report").hidden = !window.kayaAgent?.saveReport;
$("save-report").onclick = async () => {
  const title = $("prepared-role").textContent.trim();
  const text = [`TestMe · ${t.reportTitle}`, title, new Date().toLocaleString(language), "", $("results").innerText.trim()].filter((line, index) => line || index > 2).join("\n");
  try { if (await window.kayaAgent.saveReport(text)) banner(t.reportSaved, true); }
  catch { banner(t.network); }
};
$("finish").onclick = () => void finish();
$("retry").onclick = () => void getReport();
$("edit").onclick = () => { banner(); show("setup"); };
function reset(stage) {
  preparation = recovery = liveModel = null;
  sessionDeadline = 0;
  turns = [];
  $("results").replaceChildren();
  banner();
  show(stage);
  void access();
}
$("restart").onclick = () => reset("setup");
$("other-category").onclick = $("back-to-categories").onclick = () => reset("choose");
window.addEventListener("pagehide", () => { void stop(); });
show("choose");
void access();

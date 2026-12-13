import { VibeTestLive, liveMicrophoneConstraints } from "../../../app_store/vibetest/live.ts";
import { prepareFeedbackTranscript } from "../../../app_store/vibetest/feedback-transcript.ts";
import { categories, examDurations, examStyles, pitchStages } from "../../../app_store/vibetest/practice.ts";
import { levelNames, practiceLanguages } from "../../../app_store/vibetest/languages.ts";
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
Object.assign(t, fr ? {
  targetLanguage: "Langue à pratiquer", level: "Votre niveau", supportLanguage: "Langue des corrections",
  levelHint: "Niveaux du Cadre européen commun de référence (CECRL).",
  teacher: "Professeur IA", languagePrivacy: "Le micro s’active au démarrage. La conversation utilise Google Gemini en ligne. Avec un compte, TestMe garde un résumé de vos progrès (jamais la transcription).",
  languageGuide: "Choisissez une langue et votre niveau. Le professeur tire 3 sujets du quotidien et corrige vos fautes dans votre langue.",
  languageReady: "3 sujets surprises · 5 minutes maximum. Le professeur vous parle dans la langue choisie et corrige dans la vôtre.",
  prepareLanguage: "Préparer la conversation", startLanguage: "Démarrer la conversation", liveLanguage: "Conversation en direct",
  editLanguage: "Changer de langue", replayLanguage: "Nouvelle conversation", languageTranscript: "La conversation s’affiche ici.",
  connectingLanguage: "Connexion du micro et du professeur…", topicsTitle: "Sujets du jour", focusTitle: "À travailler depuis la dernière fois",
  progress: (name, level, sessions) => `${name} · ${level ? `${level} observé · ` : ""}${sessions} session${sessions > 1 ? "s" : ""}`,
  clearProgress: "Effacer ma progression", progressCleared: "Votre progression a été effacée.",
  observedLevel: "Niveau observé", observedNote: "Niveau observé sur 5 minutes, indicatif, pas une certification.",
  confidence: { low: "confiance faible", medium: "confiance moyenne", high: "confiance forte" },
  corrections: "Corrections", vocabulary: "Vocabulaire", noCorrections: "Aucune correction relevée.",
  categoryUnavailable: "Cet entraînement n’est pas encore disponible.",
} : {
  targetLanguage: "Language to practise", level: "Your level", supportLanguage: "Corrections in",
  levelHint: "Common European Framework of Reference levels (CEFR).",
  teacher: "AI teacher", languagePrivacy: "The microphone turns on when you start. The conversation uses Google Gemini online. With an account, TestMe keeps a summary of your progress (never the transcript).",
  languageGuide: "Choose a language and your level. The teacher picks 3 everyday topics and corrects you in your own language.",
  languageReady: "3 surprise topics · 5 minutes maximum. The teacher speaks the language you chose and corrects you in yours.",
  prepareLanguage: "Prepare the conversation", startLanguage: "Start the conversation", liveLanguage: "Live conversation",
  editLanguage: "Change language", replayLanguage: "New conversation", languageTranscript: "The conversation appears here.",
  connectingLanguage: "Connecting the microphone and the teacher…", topicsTitle: "Today’s topics", focusTitle: "To work on since last time",
  progress: (name, level, sessions) => `${name} · ${level ? `${level} observed · ` : ""}${sessions} session${sessions > 1 ? "s" : ""}`,
  clearProgress: "Clear my progress", progressCleared: "Your progress has been cleared.",
  observedLevel: "Observed level", observedNote: "Level observed over 5 minutes, indicative, not a certification.",
  confidence: { low: "low confidence", medium: "medium confidence", high: "high confidence" },
  corrections: "Corrections", vocabulary: "Vocabulary", noCorrections: "No corrections noted.",
  categoryUnavailable: "This practice isn’t available yet.",
});
Object.assign(t, fr ? {
  documents: "Vos documents (1 à 3)", documentsFormat: "PDF, Word (DOCX), PowerPoint (PPTX), TXT ou MD · 5 Mo au total · pas de ZIP. Les schémas sans texte ne sont pas lus : exportez en PDF si les visuels comptent.",
  subjectTitle: "Intitulé (facultatif)", examStyle: "Style de l’examinateur", examMinutes: "Durée", minutesLabel: (value) => `${value} minutes`,
  examiner: "Examinateur IA", subjectPrivacy: "Le micro s’active au démarrage. Vos documents sont lus par Google Gemini en ligne, gardés en mémoire le temps de la session (35 minutes au plus), puis oubliés.",
  subjectGuide: "Ajoutez vos cours ou vos notes. Gemini les analyse puis vous interroge comme à un oral.",
  subjectReady: "Vérifiez qu’il s’agit du bon document. L’examinateur posera une question à la fois, uniquement sur son contenu.",
  prepareSubject: "Analyser mes documents", analysing: "Gemini lit vos documents…", startSubject: "Démarrer l’oral", liveSubject: "Oral en direct",
  editSubject: "Changer de documents", replaySubject: "Nouvel oral", subjectTranscript: "L’oral s’affiche ici.", connectingSubject: "Connexion du micro et de l’examinateur…",
  sectionsTitle: "Grandes parties détectées", unverified: "Document scanné : les notions n’ont pas pu être vérifiées mot pour mot.",
  mastered: "Notions maîtrisées", toReview: "À revoir", questionsAsked: "Questions posées", notAddressed: "Non abordé", reread: "À relire",
  assessment: { solid: "Solide", partial: "Partiel", incorrect: "Incorrect", unanswered: "Sans réponse" },
  documentError: "Ce document ne peut pas être lu. Choisissez un PDF, DOCX, PPTX, TXT ou MD.", documentsTooLarge: "Les documents dépassent 5 Mo au total.",
  pptLegacy: "Enregistrez la présentation en PPTX ou en PDF.", subjectNotFound: "Aucun contenu exploitable n’a été trouvé dans ces documents.",
} : {
  documents: "Your documents (1 to 3)", documentsFormat: "PDF, Word (DOCX), PowerPoint (PPTX), TXT or MD · 5 MB in total · no ZIP. Diagrams without text are not read: export to PDF if the visuals matter.",
  subjectTitle: "Title (optional)", examStyle: "Examiner style", examMinutes: "Length", minutesLabel: (value) => `${value} minutes`,
  examiner: "AI examiner", subjectPrivacy: "The microphone turns on when you start. Your documents are read by Google Gemini online, kept in memory for the session (35 minutes at most), then forgotten.",
  subjectGuide: "Add your course material or notes. Gemini analyses them, then questions you as in an oral exam.",
  subjectReady: "Check that this is the right document. The examiner asks one question at a time, only about its content.",
  prepareSubject: "Analyse my documents", analysing: "Gemini is reading your documents…", startSubject: "Start the oral exam", liveSubject: "Live oral exam",
  editSubject: "Change documents", replaySubject: "New oral exam", subjectTranscript: "The oral exam appears here.", connectingSubject: "Connecting the microphone and the examiner…",
  sectionsTitle: "Main parts found", unverified: "Scanned document: the notions could not be checked word for word.",
  mastered: "Mastered", toReview: "To review", questionsAsked: "Questions asked", notAddressed: "Not addressed", reread: "Reread",
  assessment: { solid: "Solid", partial: "Partial", incorrect: "Incorrect", unanswered: "Unanswered" },
  documentError: "This document can’t be read. Choose a PDF, DOCX, PPTX, TXT or MD file.", documentsTooLarge: "The documents exceed 5 MB in total.",
  pptLegacy: "Save the presentation as PPTX or PDF.", subjectNotFound: "No usable content was found in these documents.",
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
let mistakes = [];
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
  if (code === "CATEGORY_UNAVAILABLE") return t.categoryUnavailable;
  if (["INVALID_DOCUMENT", "UNREADABLE_DOCUMENT"].includes(code)) return t.documentError;
  if (code === "DOCUMENTS_TOO_LARGE") return t.documentsTooLarge;
  if (code === "PPT_NOT_SUPPORTED") return t.pptLegacy;
  if (code === "SUBJECT_NOT_FOUND") return t.subjectNotFound;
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
    for (const card of document.querySelectorAll(".training-card")) {
      if (card.dataset.category in (state.categories || {})) card.hidden = !state.categories[card.dataset.category];
    }
    languageProgress = Array.isArray(state.languageProgress) ? state.languageProgress : [];
    if (languageMode()) showLanguageProgress();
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

const fields = { "job-interview": "job-fields", "business-pitch": "pitch-fields", "test-my-language": "language-fields", "test-on-my-subject": "subject-fields" };
const subjectMode = () => category === "test-on-my-subject";
const jobMode = () => category === "job-interview";
const languageMode = () => category === "test-my-language";
const partner = () => jobMode() ? t.recruiter : category === "business-pitch" ? t.investor : languageMode() ? t.teacher : subjectMode() ? t.examiner : t.partner;
let languageProgress = [];
for (const [key, value] of Object.entries(pitchStages)) $("project-stage").add(new Option(value[language], key));
for (const [code, names] of Object.entries(practiceLanguages)) {
  $("target-language").add(new Option(names[language] === names.native ? names.native : `${names[language]} · ${names.native}`, code));
}
for (const [key, names] of Object.entries(levelNames)) $("level").add(new Option(names[language], key));
$("target-language").value = fr ? "en" : "es";
$("level").value = "B1";
for (const [key, value] of Object.entries(examStyles)) $("exam-style").add(new Option(value[language], key));
for (const value of examDurations) $("exam-minutes").add(new Option(t.minutesLabel(value), String(value)));
$("exam-style").value = "standard";
$("exam-minutes").value = "5";
$("support-language").value = language;

/** Interface copy for each practice; Job Interview keeps its own wording. */
function copy(id, info) {
  if (id === "job-interview") return {
    title: t.setupTitle, prepare: t.prepareAction, live: t.interviewTitle, start: t.start, edit: t.edit, restart: t.restart,
    lead: t.setupLead, privacy: t.privacy, guide: t.guideRoleCopy, ready: t.readyLead, step: t.interview, transcript: t.transcriptEmpty, connecting: t.connecting,
  };
  const base = {
    title: info.name, prepare: t.prepareExercise, live: t.liveExercise, start: t.startExercise, edit: t.editExercise, restart: t.replay,
    lead: info[language], privacy: t.exercisePrivacy, guide: t.exerciseGuide, ready: t.pitchReady, step: t.practice, transcript: t.exerciseTranscript, connecting: t.connectingExercise,
  };
  if (id === "test-my-language") return { ...base, prepare: t.prepareLanguage, live: t.liveLanguage, start: t.startLanguage, edit: t.editLanguage,
    restart: t.replayLanguage, privacy: t.languagePrivacy, guide: t.languageGuide, ready: t.languageReady, transcript: t.languageTranscript, connecting: t.connectingLanguage };
  if (id === "test-on-my-subject") return { ...base, prepare: t.prepareSubject, live: t.liveSubject, start: t.startSubject, edit: t.editSubject,
    restart: t.replaySubject, privacy: t.subjectPrivacy, guide: t.subjectGuide, ready: t.subjectReady, transcript: t.subjectTranscript, connecting: t.connectingSubject };
  return base;
}

function showLanguageProgress() {
  const entry = languageProgress.find((item) => item.language === $("target-language").value);
  $("language-progress").hidden = !entry;
  if (entry) $("language-progress-text").textContent = t.progress(practiceLanguages[entry.language]?.[language] || entry.language, entry.observedLevel, entry.sessions);
}
$("target-language").onchange = showLanguageProgress;
$("clear-progress").onclick = async () => {
  const form = new FormData();
  form.set("category", "test-my-language");
  form.set("action", "clear-progress");
  form.set("targetLanguage", $("target-language").value);
  form.set("locale", language);
  try {
    await call("prepare", form);
    languageProgress = languageProgress.filter((item) => item.language !== $("target-language").value);
    showLanguageProgress();
    banner(t.progressCleared, true);
  } catch (error) { banner(errorMessage(error.message)); }
};

for (const [id, info] of Object.entries(categories)) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "training-card";
  card.dataset.category = id;
  // New practices stay hidden until the server enables them (TESTME_*_ENABLED or the allowlist).
  card.hidden = id === "test-my-language" || id === "test-on-my-subject";
  const title = document.createElement("strong");
  title.textContent = info.name;
  const description = document.createElement("span");
  description.textContent = info[language];
  card.append(title, description);
  card.onclick = () => {
    category = id;
    for (const [key, field] of Object.entries(fields)) $(field).disabled = $(field).hidden = key !== category;
    const text = copy(id, info);
    const strings = { "setup-title": text.title, "prepare-action": text.prepare, "interview-title": text.live, start: text.start, edit: text.edit, restart: text.restart };
    for (const [element, value] of Object.entries(strings)) $(element).textContent = value;
    for (const [key, value] of Object.entries({
      setupLead: text.lead, privacy: text.privacy, guideRoleCopy: text.guide, readyLead: text.ready,
      interview: text.step, guideTalk: text.step, transcriptEmpty: text.transcript,
    })) document.querySelector(`[data-text="${key}"]`).textContent = value;
    if (languageMode()) showLanguageProgress();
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
  form.set("category", category);
  const cv = jobMode() ? $("cv").files[0] : null;
  if (!cv) form.delete("cv");
  const documents = subjectMode() ? [...$("documents").files] : [];
  form.delete("documents");
  $("prepare-action").disabled = true;
  $("back-to-categories").disabled = true;
  $("prepare-action").textContent = subjectMode() ? t.analysing : t.preparing;
  banner();
  try {
    if (cv) {
      const { prepareCv } = await import("/cv.js");
      form.set("cv", await prepareCv(cv));
    }
    if (documents.length) {
      const { prepareDocuments } = await import("/documents.js");
      for (const file of await prepareDocuments(documents, fr ? "Diapositive" : "Slide")) form.append("documents", file);
    }
    preparation = await call("prepare", form);
    recovery = liveModel = null;
    sessionDeadline = 0;
    const context = category === "business-pitch" ? pitchStages[form.get("projectStage")][language] : "";
    $("prepared-role").textContent = context ? `${preparation.role} · ${context}` : preparation.role;
    readyDetails(preparation);
    show("ready");
  } catch (error) {
    if (["UNREADABLE_JOB", "JOB_SOURCE_BLOCKED"].includes(error.message)) {
      $("mode").value = "manual";
      switchMode();
      $("role").focus();
    }
    banner(errorMessage(error.message));
  } finally {
    $("prepare-action").disabled = false;
    $("back-to-categories").disabled = false;
    $("prepare-action").textContent = copy(category, categories[category]).prepare;
  }
};

function list(title, items) {
  const section = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = title;
  const entries = document.createElement("ul");
  for (const item of items) {
    const entry = document.createElement("li");
    entry.textContent = item;
    entries.append(entry);
  }
  section.append(heading, entries);
  return section;
}

/** TestMyLanguage: the three topics and the points to work on from the last session. */
function readyDetails(result) {
  const parts = [];
  if (Array.isArray(result.topics) && result.topics.length) parts.push(list(t.topicsTitle, result.topics));
  if (result.memory?.focus?.length) parts.push(list(t.focusTitle, result.memory.focus));
  if (Array.isArray(result.sections) && result.sections.length) parts.push(list(t.sectionsTitle, result.sections));
  if (result.unverified) {
    const note = document.createElement("small");
    note.textContent = t.unverified;
    parts.push(note);
  }
  $("ready-details").replaceChildren(...parts);
  $("ready-details").hidden = !parts.length;
}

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
  $("status").textContent = copy(category, categories[category]).connecting;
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
        $("status").textContent = status === "connecting" ? copy(category, categories[category]).connecting : t[status];
        $("interview").dataset.connection = status;
      },
      onTurn: appendTurn,
      onLevel: (level) => audioDisplay.style.setProperty("--volume", level),
      onFailure: (reason) => void finish(reason || "NETWORK_ERROR"),
      onComplete: () => void finish(),
    }, !jobMode(), { lifecycle: session.lifecycle, fallbacks: session.fallbacks, opening: session.opening, resumePrompt: session.resumePrompt, notice: session.notice });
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
  if (current) mistakes = current.getMistakes();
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

function section(group, title) {
  const element = document.createElement("section");
  element.className = "results-group";
  element.dataset.group = group;
  const heading = document.createElement("h3");
  heading.textContent = title;
  element.append(heading);
  return element;
}

function point(title, ...lines) {
  const article = document.createElement("article");
  const heading = document.createElement("strong");
  heading.textContent = title;
  article.append(heading);
  for (const [kind, text] of lines) {
    if (!text) continue;
    const line = document.createElement(kind === "quote" ? "blockquote" : "p");
    line.textContent = text;
    article.append(line);
  }
  return article;
}

/** TestOnMySubject review: qualitative, without a grade. */
function subjectGroups({ mastered, toReview, questions }) {
  const groups = [];
  if (mastered.length) {
    const element = section("mastered", t.mastered);
    for (const item of mastered) element.append(point(item.notion, ["quote", item.evidence]));
    groups.push(element);
  }
  if (toReview.length) {
    const element = section("to-review", t.toReview);
    for (const item of toReview) element.append(point(item.notion, ["quote", item.evidence || t.notAddressed], ["text", item.missing], ["text", `${t.reread} : ${item.reread}`]));
    groups.push(element);
  }
  if (questions.length) {
    const element = section("questions", t.questionsAsked);
    for (const item of questions) {
      const article = point(item.question, ["quote", item.evidence]);
      const label = document.createElement("span");
      label.className = "assessment";
      label.textContent = t.assessment[item.assessment] || "";
      article.append(label);
      element.append(article);
    }
    groups.push(element);
  }
  return groups;
}

/** TestMyLanguage review: observed level, corrections and vocabulary. */
function languageGroups({ observedLevel, confidence, corrections, vocabulary }) {
  const level = document.createElement("section");
  level.className = "results-group";
  level.dataset.group = "level";
  const label = document.createElement("p");
  label.className = "verdict-label";
  label.textContent = t.observedLevel;
  const badge = document.createElement("p");
  badge.className = "level-badge";
  const value = document.createElement("strong");
  value.textContent = observedLevel;
  badge.append(value, document.createTextNode(t.confidence[confidence] || ""));
  const note = document.createElement("small");
  note.textContent = t.observedNote;
  level.append(label, badge, note);
  const fixes = document.createElement("section");
  fixes.className = "results-group";
  fixes.dataset.group = "corrections";
  const heading = document.createElement("h3");
  heading.textContent = t.corrections;
  fixes.append(heading);
  if (!corrections.length) {
    const empty = document.createElement("p");
    empty.textContent = t.noCorrections;
    fixes.append(empty);
  }
  for (const item of corrections) {
    const point = document.createElement("article");
    const said = document.createElement("blockquote");
    said.textContent = item.said;
    const better = document.createElement("strong");
    better.textContent = item.better;
    const why = document.createElement("p");
    why.textContent = item.explanation;
    point.append(said, better, why);
    fixes.append(point);
  }
  const groups = [level, fixes];
  if (vocabulary.length) groups.push(Object.assign(list(t.vocabulary, vocabulary.map((item) => `${item.term} — ${item.translation}`)), { className: "results-group" }));
  return groups;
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
    const report = await call("feedback", { id: preparation.id, recovery, transcript: turns, ...(mistakes.length ? { mistakes } : {}) });
    $("report-status").textContent = report.summary;
    const groups = ["nextSteps", "strengths", "improvements"]
      .filter((key) => report[key].length).map((key) => reportGroup(key, report[key]));
    if (report.language) groups.unshift(...languageGroups(report.language));
    if (report.subject) groups.unshift(...subjectGroups(report.subject));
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
    // TestMyLanguage and TestOnMySubject show the announced length; 20 extra seconds let the model finish its goodbye.
    const grace = languageMode() || subjectMode() ? 20_000 : 0;
    const left = Math.max(0, sessionDeadline - grace - Date.now());
    if (!sessionDeadline || activeStage !== "interview") { clearInterval(timer); $("timer").textContent = ""; return; }
    const minutes = Math.floor(left / 60000);
    const seconds = String(Math.floor(left / 1000) % 60).padStart(2, "0");
    $("timer").textContent = `${t.timeLeft} · ${minutes}:${seconds}`;
    $("timer").dataset.low = String(left < (grace ? 60_000 : 3 * 60000));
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
  mistakes = [];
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

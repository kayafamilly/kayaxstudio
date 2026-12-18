export const accountProtocol = "kayaxstudio";
const geminiApps = { vibetest: "TestMe", vibepdf: "AnythingFile", oneforallvideo: "OneForAllVideo" };
// Apps the account site may name when it sends the user back to Desktop after verification.
const apps = new Set([...Object.keys(geminiApps), "voiceme", "vibecodingstudio"]);
export const hasGeminiFeatures = id => Object.hasOwn(geminiApps, id);

export function geminiOpenPrompt(id, locale) {
  const fr = locale !== "en";
  const { message, buttons } = accountPrompt("API_KEY_REQUIRED", locale);
  const detail = id === "vibetest"
    ? fr ? "Vous pouvez consulter les modes d’entraînement de TestMe." : "You can browse the TestMe practice modes."
    : fr ? `Les outils locaux de ${geminiApps[id]} restent accessibles.` : `You can still use the local tools in ${geminiApps[id]}.`;
  return {
    type: "info", title: geminiApps[id], message, detail,
    buttons: [buttons[0], fr ? "Continuer sans l’IA" : "Continue without the AI", buttons[1]],
    defaultId: 0, cancelId: 2, noLink: true,
  };
}

export function parseAccountReturn(args) {
  for (const arg of args) {
    if (typeof arg !== "string" || !arg.startsWith(accountProtocol + "://") || arg.length > 180) continue;
    let url;
    try { url = new URL(arg); } catch { continue; }
    if (url.host !== "account" || url.pathname !== "/verified" || url.username || url.password || url.hash) continue;
    const locale = url.searchParams.get("locale");
    const id = url.searchParams.get("app");
    if (locale !== "fr" && locale !== "en") continue;
    if (id !== null && !apps.has(id)) continue;
    if ([...url.searchParams.keys()].some(key => key !== "locale" && key !== "app") ||
        url.searchParams.getAll("locale").length !== 1 || url.searchParams.getAll("app").length > 1) continue;
    return { locale, id: id ?? "" };
  }
  return null;
}

// One wording for every access message, in plain words. The Store, TestMe and AnythingFile reuse these sentences.
export const accessMessages = {
  ACCOUNT_REQUIRED: ["Pour utiliser l’IA, connectez-vous ou créez un compte gratuit.", "To use the AI, sign in or create a free account."],
  API_KEY_REQUIRED: ["Pour utiliser l’IA, ajoutez votre clé Google. Elle est gratuite et se crée en une minute.", "To use the AI, add your Google key. It is free and takes a minute to create."],
  SIGN_IN_REQUIRED: ["Confirmez votre adresse email, puis connectez-vous pour continuer.", "Confirm your email address, then sign in to continue."],
  VIDEO_ACCOUNT_REQUIRED: ["Connectez-vous à votre compte kayaXstudio pour ouvrir OneForAllVideo.", "Sign in to your kayaXstudio account to open OneForAllVideo."],
  SUBSCRIPTION_REQUIRED: ["Votre essai gratuit de 3 jours est terminé. Pour continuer : 10 € par mois ou 100 € par an.", "Your 3-day free trial has ended. To continue: €10 a month or €100 a year."],
};

export function accountPrompt(code, locale) {
  const fr = locale !== "en";
  const text = (key) => accessMessages[key][fr ? 0 : 1];
  const cancel = fr ? "Annuler" : "Cancel";
  const signIn = fr ? "Se connecter" : "Sign in";
  const signup = fr ? "Créer un compte gratuit" : "Create a free account";

  if (code === "SUBSCRIPTION_REQUIRED") return {
    message: text(code), buttons: [fr ? "Voir l’abonnement" : "See the subscription", cancel], modes: ["subscription"],
  };
  if (code === "API_KEY_REQUIRED") return {
    message: text(code), buttons: [fr ? "Ajouter ma clé gratuite" : "Add my free key", cancel], modes: ["key"],
  };
  if (code === "SIGN_IN_REQUIRED" || code === "EMAIL_NOT_VERIFIED") return {
    message: text("SIGN_IN_REQUIRED"), buttons: [signIn, cancel], modes: ["login"],
  };
  if (code === "VIDEO_ACCOUNT_REQUIRED") return {
    message: text(code), buttons: [signIn, signup, cancel], modes: ["login", "signup"],
  };
  return { message: text("ACCOUNT_REQUIRED"), buttons: [signIn, signup, cancel], modes: ["login", "signup"] };
}

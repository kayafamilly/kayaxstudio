export const accountProtocol = "kayaxstudio";
const geminiApps = { vibetest: "TestMe", vibepdf: "AnythingFile", oneforallvideo: "OneForAllVideo" };
const apps = new Set([...Object.keys(geminiApps), "voiceme"]);
export const hasGeminiFeatures = id => Object.hasOwn(geminiApps, id);

export function geminiOpenPrompt(id, locale) {
  const fr = locale !== "en";
  const { message, buttons } = accountPrompt("API_KEY_REQUIRED", locale);
  const detail = id === "vibetest"
    ? fr ? "Vous pouvez consulter les modes d’entraînement de TestMe." : "You can browse the TestMe practice modes."
    : fr ? `Les outils locaux de ${geminiApps[id]} restent accessibles.` : `You can still use the local tools in ${geminiApps[id]}.`;
  return {
    type: "info", title: geminiApps[id], message, detail,
    buttons: [buttons[0], fr ? "Continuer sans Gemini" : "Continue without Gemini", buttons[1]],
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

export function accountPrompt(code, locale) {
  const fr = locale !== "en";
  const cancel = fr ? "Annuler" : "Cancel";
  const signIn = fr ? "Se connecter" : "Sign in";
  const signup = fr ? "Créer un compte" : "Create an account";

  if (code === "API_KEY_REQUIRED") return {
    message: fr ? "Une clé Google AI Studio est nécessaire pour utiliser Gemini." : "A Google AI Studio key is required to use Gemini.",
    buttons: [fr ? "Configurer ma clé Google AI Studio" : "Set up my Google AI Studio key", cancel],
    modes: ["key"],
  };
  if (code === "SIGN_IN_REQUIRED" || code === "EMAIL_NOT_VERIFIED") return {
    message: fr ? "Connectez-vous avec une adresse email validée pour continuer." : "Sign in with a verified email address to continue.",
    buttons: [signIn, cancel], modes: ["login"],
  };
  if (code === "VIDEO_ACCOUNT_REQUIRED") return {
    message: fr ? "Connectez-vous à votre compte kayaXstudio pour ouvrir OneForAllVideo." : "Sign in to your kayaXstudio account to open OneForAllVideo.",
    buttons: [signIn, signup, cancel], modes: ["login", "signup"],
  };
  return {
    message: fr ? "Votre essai est terminé. Connectez-vous à votre compte kayaXstudio pour continuer." : "Your trial is over. Sign in to your kayaXstudio account to continue.",
    buttons: [signIn, signup, cancel], modes: ["login", "signup"],
  };
}

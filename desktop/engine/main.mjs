import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite, packageFileType, idPattern, PackageStore } from "./packages.mjs";
import { supportsDesktopApp } from "./catalog.mjs";
import { createDesktopUpdater } from "./desktop-update.mjs";
import { createUpdatePrompts, openDecision, updateState } from "./app-updates.mjs";
import { accountPrompt, accountProtocol, geminiOpenPrompt, hasGeminiFeatures, parseAccountReturn } from "./account-flow.mjs";
import { trialDeviceId } from "./trial-device.mjs";
import { createProviders } from "./providers.mjs";
import { createVoiceMe, removeAbandonedVoiceMeJobs } from "./voiceme.mjs";
import { installModel, readModelCatalog, removeVoiceMeAssets } from "./voiceme-assets.mjs";
import { installOneForAllVideo, launchOneForAllVideo, oneForAllVideoId, removeOneForAllVideoRuntime } from "./oneforallvideo.mjs";
import { installVibeCodingStudio, launchVibeCodingStudio, removeVibeCodingStudioRuntime, vibeCodingStudioId } from "./vibecodingstudio.mjs";
import { createFileWorkspace } from "./anythingpdf/workspace.mjs";
import { createModuleResolver, readFileModules } from "./anythingpdf/modules.mjs";
import { MAX_FILE_PLAN_BYTES } from "./anythingpdf/operations.mjs";

const scheme = "kayax";
const storeOrigin = "kayax://store";
const site = "https://kayaxstudio.com";
const source = !app.isPackaged && process.env.KAYAX_DESKTOP_SOURCE || site;
const projectWebsites = {
  nomadrent: () => "https://nomadrent.kayaxstudio.com/",
  gmailvibe: (locale) => `${site}/${locale}/labs/gmailvibe`,
};
const feed = !app.isPackaged && process.env.KAYAX_DESKTOP_FEED || site + "/downloads/desktop/";
const preview = !app.isPackaged && process.env.KAYAX_DESKTOP_PREVIEW === "true";
const root = fileURLToPath(new URL("..", import.meta.url));
const preload = join(root, "engine", "preload.cjs");
const macOS = process.platform === "darwin";
const windowsPlatform = process.platform === "win32";
const supportsApp = (id) => supportsDesktopApp(process.platform, id);
const windowIcon = join(app.isPackaged ? join(process.resourcesPath, "app.asar.unpacked") : root,
  "ui", "assets", windowsPlatform ? "logo.ico" : "logo.png");
const bounds = { width: 1330, height: 900, minWidth: 690, minHeight: 540 };
const windows = new Map();
const busy = new Set();
const localAgents = new Map();
const pdfWorkspaces = new Map();
let oneForAllVideoProcess;
let vibeCodingStudioProcess;
let pendingVideoLaunchError;
let pendingStoreScreen;
let providers;
const storeProviders = () => providers ??= createProviders(join(app.getPath("userData"), "providers"));
const oneForAllVideoRuntime = () => join(app.getPath("userData"), "runtimes", oneForAllVideoId);
const vibeCodingStudioRuntime = () => join(app.getPath("userData"), "runtimes", vibeCodingStudioId);
// Separate Windows programs started by the Store; while one runs, the Store stays open and does not restart.
const externalAppRunning = () => Boolean(oneForAllVideoProcess?.connected || vibeCodingStudioProcess?.connected);
const storeLocaleFile = () => join(app.getPath("userData"), "store-locale");
let updatePrompts;
const appUpdatePrompts = () => updatePrompts ??= createUpdatePrompts(join(app.getPath("userData"), "app-updates.json"));
// Apps whose installed version the catalog or the server refuses; their window may be closed to update.
const requiredUpdates = new Set();
// Version announced to an open app window with the "new version ready" banner.
const announcedUpdates = new Map();
let storeLocale;
function rememberStoreLocale(locale) {
  if ((locale !== "fr" && locale !== "en") || locale === storeLocale) return;
  storeLocale = locale;
  void atomicWrite(storeLocaleFile(), locale).catch(() => {});
}
async function savedStoreLocale() {
  if (storeLocale) return storeLocale;
  const saved = await readFile(storeLocaleFile(), "utf8").catch(() => "");
  return saved === "fr" || saved === "en" ? saved : app.getLocale().startsWith("fr") ? "fr" : "en";
}

async function relayOneForAllVideo(child, message, locale) {
  if (message?.channel !== "oneforallvideo:gemini" ||
      typeof message.id !== "string" || !/^[a-f0-9-]{36}$/.test(message.id) || !message.request) return;
  const reply = (status, data) => {
    if (child.connected) child.send({ id: message.id, status, data }, () => {});
  };
  try {
    const body = JSON.stringify(message.request);
    if (Buffer.byteLength(body) > 8_560_000) return reply(400);
    const response = await getAccountSession().fetch(source + "/api/desktop/oneforallvideo", {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: AbortSignal.timeout(92_000),
    });
    const data = await response.json().catch(() => null);
    if (accountErrors.has(data?.error)) notifyAccount(data.error, oneForAllVideoId, locale);
    reply(response.status, data || undefined);
  } catch {
    reply(503);
  }
}
const draftOrigin = new URL(source);
const voiceMeDrafts = !app.isPackaged && process.env.KAYAX_VOICEME_DRAFTS === "1" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(draftOrigin.hostname);
const privatePdfChat = !app.isPackaged && process.env.KAYAX_VIBEPDF_PRIVATE_CHAT === "1" &&
  draftOrigin.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(draftOrigin.hostname);
const pdfChat = app.isPackaged || privatePdfChat;
const pdfTrialExports = new WeakSet();
const pdfFileTrials = new WeakMap();
const pdfOperations = {
  session: { GET: 0, POST: 1024, DELETE: 1024 },
  agent: { POST: 3_200_000 },
  design: { POST: 2_000_000 },
  "design/finish": { POST: 1024 },
  files: { POST: MAX_FILE_PLAN_BYTES },
};

async function callPdf(request, operation, window, locale) {
  if (!Object.hasOwn(pdfOperations, operation) || !Object.hasOwn(pdfOperations[operation], request.method)) {
    return new Response(null, { status: 405 });
  }
  const limit = pdfOperations[operation][request.method];
  const body = limit ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > limit) return new Response(null, { status: 413 });
  try {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (app.isPackaged) headers.set("X-KayaX-Desktop-Device", await trialDeviceId());
    const response = await getAccountSession().fetch(`${source}/api/vibepdf/${operation}`, {
      method: request.method, body, headers,
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(240_000)]),
    });
    if (app.isPackaged && response.ok && response.headers.get("X-Kayax-PDF-Trial") === "granted") {
      if (operation === "files") {
        const jobId = response.headers.get("X-Kayax-PDF-Job");
        const trials = pdfFileTrials.get(window) ?? new Set();
        if (/^[a-f0-9-]{36}$/.test(jobId ?? "")) trials.add(jobId);
        pdfFileTrials.set(window, trials);
      } else {
        pdfTrialExports.add(window);
      }
    }
    if (request.method === "POST" && (response.status === 401 || response.status === 403)) {
      const error = await response.clone().json().catch(() => null);
      if (accountErrors.has(error?.error)) notifyAccount(error.error, "vibepdf", locale, window);
    }
    return new Response(response.body, { status: response.status, headers: {
      "Content-Type": "application/json", "Cache-Control": "no-store",
    } });
  } catch {
    return Response.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
}
let storeWindow;
let accountWindow;
let accountContext;
let accountPromptOpen = false;
let store;
let updater;
let accountSession;
let voiceCleanup;
const voiceRoot = () => join(app.getPath("userData"), "voiceme");
const voiceModelsFrom = (bundle) => readModelCatalog(Buffer.from(bundle.files["models.json"] || "", "base64").toString("utf8"));

function getAccountSession() {
  if (!accountSession) {
    accountSession = session.fromPartition("persist:kayax-account");
    // Only the Google key guide may read the clipboard, so "Paste my key" works in one click.
    const keyGuide = (url) => {
      try {
        const page = new URL(url);
        return page.origin === new URL(source).origin && /^\/(?:fr|en)\/account\/onboarding$/.test(page.pathname);
      } catch { return false; }
    };
    accountSession.setPermissionRequestHandler((_contents, permission, callback, details) =>
      callback(permission === "clipboard-read" && keyGuide(details?.requestingUrl)));
    accountSession.setPermissionCheckHandler((_contents, permission, _origin, details) =>
      permission === "clipboard-read" && keyGuide(details?.requestingUrl));
    accountSession.on("will-download", (event) => event.preventDefault());
  }
  return accountSession;
}

function cleanVoiceJobs() {
  return voiceCleanup ??= removeAbandonedVoiceMeJobs(voiceRoot())
    .catch(() => console.warn("VoiceMe could not remove abandoned jobs."));
}

protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.setAppUserModelId("com.kayaxstudio.desktop");
if (!app.isPackaged && process.env.KAYAX_DESKTOP_PROFILE) app.setPath("userData", process.env.KAYAX_DESKTOP_PROFILE);

function protect(window, allow) {
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const event of ["will-navigate", "will-redirect", "will-frame-navigate"]) {
    window.webContents.on(event, (navigation, url) => {
      const destination = typeof url === "string" ? url : navigation.url;
      if (!allow(destination)) navigation.preventDefault();
    });
  }
}

function makeWindow(options, preferences, show = true) {
  return new BrowserWindow({
    ...bounds, backgroundColor: "#0b1219", show, autoHideMenuBar: true,
    ...(macOS ? {} : { icon: windowIcon }),
    ...options,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...preferences },
  });
}

function localResponse(name, contents, network = [], pdf = false) {
  const connect = ["'self'", ...network, ...network.map((origin) => origin.replace("https:", "wss:"))].join(" ");
  return new Response(contents, {
    headers: {
      "Content-Type": packageFileType(name, pdf) || "application/octet-stream",
      "Content-Security-Policy": `default-src 'none'; script-src 'self'${pdf ? " 'wasm-unsafe-eval'" : ""}; style-src 'self'; ${pdf ? "style-src-attr 'unsafe-inline'; " : ""}img-src 'self' data:${pdf ? ' blob:' : ''}; font-src 'self'; media-src 'self' blob:; worker-src 'self'${pdf ? ' blob:' : ''}; connect-src ${connect}; base-uri 'none'; frame-src 'none'; form-action 'none'; object-src 'none'`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const operations = {
  access: ["GET", 0], prepare: ["POST", 5_500_000], session: ["POST", 1024],
  reconnect: ["POST", 400_000], feedback: ["POST", 900_000],
};
const apiError = (status, error) => Response.json({ error }, { status });
const accountErrors = new Set(["ACCOUNT_REQUIRED", "API_KEY_REQUIRED", "SIGN_IN_REQUIRED", "EMAIL_NOT_VERIFIED", "TRIAL_RESERVED", "VIDEO_ACCOUNT_REQUIRED", "SUBSCRIPTION_REQUIRED"]);
let accessQueue = Promise.resolve();
const accessCacheFile = () => join(app.getPath("userData"), "store-access.json");
const offlineGrace = 7 * 86_400_000;

function rememberAccess(access) {
  if (access?.status === "expired") void rm(accessCacheFile(), { force: true }).catch(() => {});
  if (!access || (access.status !== "subscribed" && access.status !== "trial") || typeof access.endsAt !== "number") return;
  void atomicWrite(accessCacheFile(), JSON.stringify({ status: access.status, endsAt: access.endsAt, checkedAt: Date.now() })).catch(() => {});
}

// Without Internet, a subscription or trial checked in the last 7 days still opens the apps until it ends.
async function offlineAccess() {
  const saved = JSON.parse(await readFile(accessCacheFile(), "utf8").catch(() => "null"));
  const now = Date.now();
  if (!saved || (saved.status !== "subscribed" && saved.status !== "trial") || typeof saved.endsAt !== "number" ||
      typeof saved.checkedAt !== "number" || saved.endsAt <= now || saved.checkedAt > now + 60_000 || now - saved.checkedAt > offlineGrace) return null;
  return { policy: 2, allowed: true, offline: true, access: { status: saved.status, endsAt: saved.endsAt,
    ...(saved.status === "trial" ? { daysLeft: Math.max(1, Math.ceil((saved.endsAt - now) / 86_400_000)) } : { plan: "monthly" }) } };
}

async function authorizeApp(appId, action, signal) {
  const check = accessQueue.then(async () => {
    signal?.throwIfAborted();
    const device = await trialDeviceId().catch(() => { throw new Error("ACCESS_UNAVAILABLE"); });
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(12000);
    const data = await getAccountSession().fetch(`${source}/api/desktop/access`, {
      method: "POST", body: JSON.stringify({ appId, action }),
      headers: { "Content-Type": "application/json", "X-KayaX-Desktop-Device": device },
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    }).then((response) => response.json()).catch(() => null);
    signal?.throwIfAborted();
    if (data?.access) rememberAccess(data.access);
    if (data === null) {
      const offline = await offlineAccess();
      if (offline) return offline;
    }
    if (data?.policy === 2 && data.allowed === true) return data;
    throw new Error(accountErrors.has(data?.error) ? data.error : "ACCESS_UNAVAILABLE");
  });
  accessQueue = check.catch(() => {});
  return check;
}

async function storeUsage() {
  const data = await getAccountSession().fetch(`${source}/api/desktop/usage`, {
    credentials: "include", useSessionCookies: true, redirect: "error", signal: AbortSignal.timeout(12000),
  }).then((response) => response.ok ? response.json() : null).catch(() => null);
  return data && typeof data.signedIn === "boolean" ? data : null;
}

const ratedApps = new Set(["vibetest", "vibepdf", "voiceme", "oneforallvideo", "vibecodingstudio"]);
async function storeRatings(kind, locale, value) {
  const base = `${source}/api/ratings`;
  const request = (url, init = {}) => getAccountSession().fetch(url, {
    credentials: "include", useSessionCookies: true, redirect: "error", signal: AbortSignal.timeout(12000), ...init,
  }).then(async (response) => {
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error === "SIGN_IN_REQUIRED" ? "SIGN_IN_REQUIRED" : data?.error === "INVALID_INPUT" ? "INVALID_INPUT" : "REVIEWS_UNAVAILABLE");
    return data;
  }, () => { throw new Error("REVIEWS_UNAVAILABLE"); });
  const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (kind === "summaries") return request(base);
  if (kind === "mine") return request(`${base}?mine=1`);
  if (kind === "report") {
    if (typeof value?.id !== "string") throw new Error("FORBIDDEN");
    return request(`${base}/report`, json("POST", { id: value.id }));
  }
  if (!ratedApps.has(value?.appId)) throw new Error("FORBIDDEN");
  if (kind === "app") return request(`${base}?app=${value.appId}`);
  if (kind === "delete") return request(`${base}?app=${value.appId}`, { method: "DELETE" });
  if (kind === "save") return request(base, json("POST", {
    appId: value.appId, stars: value.stars, text: typeof value.text === "string" && value.text.trim() ? value.text : null,
    locale: locale === "en" ? "en" : "fr",
  }));
  throw new Error("FORBIDDEN");
}

async function authorizeLocalUse(id, action, locale, parent, signal) {
  try { await authorizeApp(id, action, signal); }
  catch (error) {
    signal?.throwIfAborted();
    if (accountErrors.has(error.message)) notifyAccount(error.message, id, locale, parent);
    throw error;
  }
}

async function callVibeTest(request, operation, window, locale, version) {
  if (!Object.hasOwn(operations, operation)) return apiError(404, "INVALID_INPUT");
  const [method, limit] = operations[operation];
  if (request.method !== method) return apiError(405, "INVALID_INPUT");
  try {
    const headers = new Headers({ "X-KayaX-Desktop-Device": await trialDeviceId(), "X-KayaX-App-Version": version });
    let body;
    if (method === "POST") {
      body = await request.arrayBuffer();
      if (body.byteLength > limit) return apiError(413, "INVALID_INPUT");
      headers.set("Content-Type", request.headers.get("Content-Type") || "application/json");
    }
    const response = await getAccountSession().fetch(`${source}/api/vibetest/${operation}`, {
      method, headers, body, credentials: "include", redirect: "error", useSessionCookies: true,
      signal: AbortSignal.timeout(140000),
    });
    if (method === "POST" && (response.status === 401 || response.status === 403)) {
      const error = await response.clone().json().catch(() => null);
      if (accountErrors.has(error?.error)) notifyAccount(error.error, "vibetest", locale, window);
    }
    if (response.status === 426) {
      const error = await response.clone().json().catch(() => null);
      if (error?.error === "APP_UPDATE_REQUIRED") {
        requiredUpdates.add("vibetest");
        offerAppUpdate("vibetest", { required: true });
      }
    }
    return new Response(await response.arrayBuffer(), {
      status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return apiError(503, "NETWORK_ERROR");
  }
}

async function draftVoiceMe(value, signal) {
  if (!value || typeof value.prompt !== "string" || value.prompt.length > 3000 ||
      typeof value.sources !== "string" || value.sources.length > 8000) throw new Error("INVALID_INPUT");
  const response = await getAccountSession().fetch(new URL("/api/desktop/voiceme/draft", draftOrigin).href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: value.prompt, language: value.language, seconds: value.seconds,
      tone: value.tone, news: value.news, sources: value.sources }),
    credentials: "omit", redirect: "error", signal,
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(result?.error || "DRAFT_UNAVAILABLE");
  if (typeof result?.script !== "string") throw new Error("DRAFT_UNAVAILABLE");
  return { script: result.script };
}

function registerShell() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (event) => event.preventDefault());
  ses.protocol.handle(scheme, async (request) => {
    const url = new URL(request.url);
    const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (url.hostname !== "store" || request.method !== "GET" || !/^(?:assets\/)?[a-z0-9.-]+$/.test(name)) return new Response(null, { status: 404 });
    try { return localResponse(name, await readFile(join(root, "ui", name))); }
    catch { return new Response(null, { status: 404 }); }
  });
}

function showStore() {
  if (storeWindow && !storeWindow.isDestroyed()) {
    if (storeWindow.isMinimized()) storeWindow.restore();
    storeWindow.focus();
    return;
  }
  storeWindow = makeWindow({
    title: preview ? `kayaXstudio Desktop — Aperçu ${app.getVersion()}` : "kayaXstudio Desktop",
    ...(macOS ? {} : { titleBarStyle: "hidden", titleBarOverlay: { color: "#151620", symbolColor: "#f1f0f5", height: 34 } }),
  }, { preload, additionalArguments: ["--kayax-context=store"] }, false);
  protect(storeWindow, (url) => url.startsWith(storeOrigin + "/"));
  if (preview) storeWindow.on("page-title-updated", (event) => event.preventDefault());
  storeWindow.once("ready-to-show", () => {
    storeWindow.show();
    void cleanVoiceJobs();
  });
  void storeWindow.loadURL(storeOrigin + "/");
}

function notifyAccount(code, id, locale, parent = storeWindow, resumeOpen = false) {
  if (accountWindow && !accountWindow.isDestroyed()) return accountWindow.focus();
  if (accountPromptOpen) return;
  const { message, buttons, modes } = accountPrompt(code, locale);
  const cancelId = buttons.length - 1;
  const options = { type: "info", title: "kayaXstudio", message, buttons, cancelId, defaultId: 0, noLink: true };
  accountPromptOpen = true;
  const showing = parent && !parent.isDestroyed() ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
  void showing.then(({ response }) => {
    if (modes[response] === "subscription") showStoreScreen("subscription");
    else if (modes[response]) showAccount(locale, parent, { id, mode: modes[response], resumeOpen });
  }).catch(() => {}).finally(() => { accountPromptOpen = false; });
}

async function confirmGeminiOpen(id, locale) {
  if (accountWindow && !accountWindow.isDestroyed()) {
    accountWindow.focus();
    return false;
  }
  if (accountPromptOpen) return false;
  accountPromptOpen = true;
  const parent = storeWindow && !storeWindow.isDestroyed() ? storeWindow : undefined;
  try {
    const options = geminiOpenPrompt(id, locale);
    const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
    if (response === 0) showAccount(locale, parent, { id, mode: "key", resumeOpen: true });
    return response === 1;
  } finally {
    accountPromptOpen = false;
  }
}

function showAccount(locale, parent = storeWindow, { id = "", mode = "login", resumeOpen = false, verified = false } = {}) {
  const language = locale === "en" ? "en" : "fr";
  const query = new URLSearchParams({ from: "desktop-app" });
  if (id) query.set("app", id);
  if (verified) query.set("verified", "1");
  if (mode === "key") query.set("intent", "key");
  else if (mode !== "settings") query.set("mode", mode);
  const home = `/${language}/account`;
  const path = mode === "key" ? home + "/onboarding" : mode === "settings" ? home + "/settings" : home;
  const destination = `${source}${path}?${query}`;
  if (accountWindow && !accountWindow.isDestroyed()) {
    accountWindow.focus();
    if (verified) {
      accountContext ??= { id, locale: language, parent, resumeOpen };
      void accountWindow.loadURL(destination).catch(() => {});
    }
    return;
  }
  accountContext = { id, locale: language, parent, resumeOpen };
  const allowed = (target) => {
    const url = new URL(target);
    return url.origin === source && /^\/(?:fr|en)\/account(?:\/|$)/.test(url.pathname);
  };
  const window = makeWindow({ width: 1000, height: 760, parent: parent?.isDestroyed() ? undefined : parent, title: "Compte kayaXstudio" }, { session: getAccountSession() });
  accountWindow = window;
  let completed = false;
  protect(window, (url) => {
    const destination = new URL(url);
    if (allowed(url) && [home, home + "/settings"].includes(destination.pathname) &&
        destination.searchParams.get("desktop") === "return") {
      completed = true;
      setImmediate(() => { if (!window.isDestroyed()) window.close(); });
      return false;
    }
    if (allowed(url)) return true;
    if (destination.origin === "https://aistudio.google.com") void shell.openExternal(url);
    return false;
  });
  window.webContents.on("did-navigate", (_event, url) => {
    if (!allowed(url)) return;
    const target = new URL(url);
    if (target.pathname !== home + "/desktop-verified" || target.searchParams.has("error")) return;
    query.delete("mode");
    void window.loadURL(`${source}${home}/onboarding?${query}`).catch(() => {});
  });
  accountWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin === "https://aistudio.google.com") void shell.openExternal(url);
    return { action: "deny" };
  });
  window.on("closed", () => {
    const context = accountContext;
    accountWindow = undefined;
    accountContext = undefined;
    for (const agent of windows.values()) {
      if (!agent.isDestroyed()) agent.webContents.send("account:closed");
    }
    if (context?.parent && !context.parent.isDestroyed()) context.parent.focus();
    if (completed && context?.resumeOpen && context.id && !busy.has(context.id)) {
      busy.add(context.id);
      void openAgent(context.id, context.locale, undefined, true).catch((error) => {
        if (/^APP_UPDATE_(?:REQUIRED|AVAILABLE)$/.test(error.message)) offerAppUpdate(context.id, { open: true });
      }).finally(() => busy.delete(context.id));
    }
  });
  void window.loadURL(destination).catch(() => {});
}

function showStoreScreen(screen) {
  // The Store reads the pending screen when it starts, and listens for it while it is open.
  pendingStoreScreen = screen;
  showStore();
  if (!storeWindow.webContents.isLoading()) storeWindow.webContents.send("store:screen");
}

// Reports why a separate Windows program (OneForAllVideo or VibeCodingStudio) could not start.
function reportVideoLaunchError(code) {
  pendingVideoLaunchError = code;
  if (storeWindow && !storeWindow.isDestroyed()) storeWindow.webContents.send("store:video-launch-error");
}

async function appUpdate(id, timeoutMs = 8_000) {
  const installed = await store.load(id).then(({ item }) => item).catch(() => null);
  if (!installed) return { state: null, offline: false };
  const { apps, offline } = timeoutMs ? await store.catalog(timeoutMs) : { apps: await store.cachedCatalog(), offline: true };
  return { state: updateState(installed, apps.find((item) => item.id === id)), offline };
}

// Shows the Store's update dialog for an app, for example after a shortcut launch or a 426 from the server.
function offerAppUpdate(id, { open = false, required = false } = {}) {
  showStore();
  const send = () => storeWindow.webContents.send("store:app-update", { id, open, required });
  if (storeWindow.webContents.isLoading()) storeWindow.webContents.once("did-finish-load", send);
  else send();
}

// After a catalog refresh: open apps get a banner, closed apps are offered once per version.
async function pendingAppUpdates() {
  const [installed, published] = await Promise.all([store.installed(), store.cachedCatalog()]);
  const pending = [];
  for (const item of installed) {
    const state = updateState(item, published.find((entry) => entry.id === item.id));
    if (!state) continue;
    if (state.required) requiredUpdates.add(item.id);
    const window = windows.get(item.id);
    if (window && !window.isDestroyed()) {
      if (announcedUpdates.get(item.id) !== state.version) {
        announcedUpdates.set(item.id, state.version);
        window.webContents.send("agent:update-available", { version: state.version, required: state.required });
      }
      continue;
    }
    if (state.required || !await appUpdatePrompts().offered(item.id, state.version)) pending.push(state);
  }
  return pending;
}

async function openAgent(id, locale, progress, skipKeyGuide = false, skipOptionalUpdate = false) {
  const existingWindow = windows.get(id);
  const existingVideo = id === oneForAllVideoId && oneForAllVideoProcess;
  const existingStudio = id === vibeCodingStudioId && vibeCodingStudioProcess;
  if (!skipKeyGuide && hasGeminiFeatures(id) && (existingWindow || existingVideo?.connected)) {
    const access = await authorizeApp(id, "open").catch(() => null);
    if (access?.keySetupRequired) {
      if (!await confirmGeminiOpen(id, locale)) return;
      skipKeyGuide = true;
    }
  }
  if (existingWindow && !existingWindow.isDestroyed()) {
    const window = existingWindow;
    if (window.isMinimized()) window.restore();
    return window.focus();
  }
  if (existingVideo?.connected) {
    existingVideo.send("oneforallvideo:focus", () => {});
    return;
  }
  if (existingStudio?.connected) {
    existingStudio.send("vibecodingstudio:focus", () => {});
    return;
  }
  const { state, offline } = await appUpdate(id);
  const blocked = await openDecision(state, { offline, prompts: appUpdatePrompts(), skipOptional: skipOptionalUpdate });
  if (blocked === "APP_UPDATE_REQUIRED") requiredUpdates.add(id);
  if (blocked) throw new Error(blocked);
  const { item, bundle } = await store.load(id);
  const access = await authorizeApp(id, "open");
  if (!skipKeyGuide && hasGeminiFeatures(id) && access.keySetupRequired && !await confirmGeminiOpen(id, locale)) return;
  if (id === oneForAllVideoId && bundle.permissions.includes("oneforallvideo-local")) {
    const profile = join(app.getPath("userData"), "agent-profiles", oneForAllVideoId);
    await mkdir(profile, { recursive: true });
    const child = await launchOneForAllVideo(oneForAllVideoRuntime(), profile, bundle,
      (message, sender) => void relayOneForAllVideo(sender, message, locale), progress);
    oneForAllVideoProcess = child;
    child.once("exit", (code) => {
      if (oneForAllVideoProcess === child) oneForAllVideoProcess = undefined;
      if (code !== null && code !== 0) reportVideoLaunchError("VIDEO_START_FAILED");
      if (BrowserWindow.getAllWindows().length === 0) app.quit();
    });
    return;
  }
  if (id === vibeCodingStudioId && bundle.permissions.includes("vibecodingstudio-local")) {
    const profile = join(app.getPath("userData"), "agent-profiles", vibeCodingStudioId);
    await mkdir(profile, { recursive: true });
    // VibeCodingStudio uses the user's own AI (Antigravity or OpenRouter key), so it sends the Store no requests.
    const child = await launchVibeCodingStudio(vibeCodingStudioRuntime(), profile, bundle, () => {}, progress, locale);
    vibeCodingStudioProcess = child;
    child.once("exit", (code) => {
      if (vibeCodingStudioProcess === child) vibeCodingStudioProcess = undefined;
      if (code !== null && code !== 0) reportVideoLaunchError("VIBECODING_START_FAILED");
      if (BrowserWindow.getAllWindows().length === 0) app.quit();
    });
    return;
  }
  const pdf = bundle.permissions.includes("vibepdf-local");
  const voiceMe = bundle.permissions.includes("voiceme-local");
  const models = voiceMe ? voiceModelsFrom(bundle) : null;
  if (voiceMe) await cleanVoiceJobs();
  const title = pdf ? "AnythingFile" : item.name[locale] || item.name.fr;
  const ses = session.fromPartition(`agent-${id}`);
  const origin = `${scheme}://${id}`;
  const api = bundle.permissions.includes("vibetest-api");
  const network = bundle.network || [];
  const microphone = bundle.permissions.includes("microphone");
  const window = makeWindow({ width: 1080, height: 810, parent: storeWindow, title }, {
    session: ses, preload, additionalArguments: [`--kayax-context=${pdf ? "vibepdf" : voiceMe ? "voiceme" : api ? "vibetest" : "agent"}`],
  }, false);
  windows.set(id, window);
  if (pdf) window.on("page-title-updated", event => event.preventDefault());
  if (pdf) {
    const contentsId = window.webContents.id;
    const reportProgress = value => {
      if (!window.isDestroyed()) window.webContents.send("vibepdf:file-progress", value);
    };
    const resolveBinaries = app.isPackaged || bundle.files["runtimes.json"] ? createModuleResolver({
      root: join(app.getPath("userData"), "runtimes", "anythingpdf"),
      entries: readFileModules(bundle),
      feed,
      progress: reportProgress,
    }) : undefined;
    const workspace = createFileWorkspace({
      root: join(app.getPath("temp"), "kayax-anythingpdf"),
      locale,
      resolveBinaries,
      pick: async (directory) => (await dialog.showOpenDialog(window, {
        properties: directory ? ["openDirectory"] : ["openFile", "multiSelections"],
      })).filePaths,
      pickExport: async () => (await dialog.showOpenDialog(window, {
        title: locale === "fr" ? "Choisir le dossier d’export" : "Choose an export folder",
        properties: ["openDirectory", "createDirectory"],
      })).filePaths[0],
      pickCertificate: async () => (await dialog.showOpenDialog(window, {
        title: locale === "fr" ? "Choisir le certificat à utiliser" : "Choose a certificate to use",
        properties: ["openFile"],
        filters: [{ name: "PKCS#12", extensions: ["p12", "pfx"] }],
      })).filePaths[0],
      authorize: async (jobId) => {
        if (!app.isPackaged) return;
        if (!pdfFileTrials.get(window)?.delete(jobId)) await authorizeLocalUse(id, "consume", locale, window);
      },
      progress: reportProgress,
    });
    pdfWorkspaces.set(contentsId, workspace);
    window.webContents.once("destroyed", () => {
      pdfWorkspaces.delete(contentsId);
      void workspace.close();
    });
  }
  if (voiceMe) {
    const agent = createVoiceMe({
      root: voiceRoot(), window, dialog, models, feed,
      openExternal: (url) => shell.openExternal(url),
      draft: voiceMeDrafts ? draftVoiceMe : undefined,
      authorizeGeneration: (action, signal) => authorizeLocalUse(id, action, locale, window, signal),
    });
    const contentsId = window.webContents.id;
    localAgents.set(contentsId, agent);
    window.webContents.once("destroyed", () => {
      agent.cancel();
      localAgents.delete(contentsId);
    });
  }
  const sameAgent = (url) => url === origin || url?.startsWith(origin + "/");
  const networkAllowed = (target) => network.includes(new URL(target).origin.replace(/^wss:/, "https:"));
  ses.webRequest.onBeforeRequest((details, callback) => callback({
    cancel: !sameAgent(details.url) && !networkAllowed(details.url),
  }));
  ses.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
    microphone && contents === window.webContents && sameAgent(requestingOrigin) && permission === "media" && details.mediaType === "audio");
  ses.setPermissionRequestHandler((contents, permission, callback, details) => callback(
    microphone && contents === window.webContents && sameAgent(details.requestingUrl) && permission === "media"
    && details.mediaTypes?.length === 1 && details.mediaTypes[0] === "audio"));
  ses.removeAllListeners("will-download");
  ses.on("will-download", (event) => event.preventDefault());
  if (await ses.protocol.isProtocolHandled(scheme)) ses.protocol.unhandle(scheme);
  ses.protocol.handle(scheme, (request) => {
    if (!sameAgent(request.url)) return apiError(404, "INVALID_INPUT");
    const path = new URL(request.url).pathname.slice(1);
    const name = pdf ? path.toLowerCase() : path;
    if (pdf && pdfChat && name.startsWith("api/vibepdf/")) return callPdf(request, name.slice(12), window, locale);
    if (api && name.startsWith("api/vibetest/")) return callVibeTest(request, name.slice(13), window, locale, bundle.version);
    if (request.method !== "GET" || !Object.hasOwn(bundle.files, name)) return new Response(null, { status: 404 });
    return localResponse(name, Buffer.from(bundle.files[name], "base64"), network, pdf);
  });
  protect(window, (url) => sameAgent(url) && new URL(url).pathname === "/" + bundle.entry);
  window.on("closed", () => {
    windows.delete(id);
    // The banner told the user to finish first; the Store now offers the update.
    if (announcedUpdates.delete(id) || requiredUpdates.has(id)) offerAppUpdate(id);
  });
  window.once("ready-to-show", () => window.show());
  await window.loadURL(`${origin}/${bundle.entry}?lang=${locale === "en" ? "en" : "fr"}${pdf && pdfChat ? "&private-chat=1" : ""}`);
}

function shortcut(id) {
  return join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "kayaXstudio", id + ".lnk");
}

async function addShortcut(item) {
  if (!app.isPackaged || process.platform !== "win32") return;
  const filename = shortcut(item.id);
  const name = item.id === "vibepdf" ? "AnythingFile" : item.name.fr;
  const displayName = name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80);
  await mkdir(join(filename, ".."), { recursive: true });
  const named = join(filename, "..", `${displayName} (${item.id}).lnk`);
  shell.writeShortcutLink(named, {
    target: process.execPath, args: `--open-agent=${item.id}`, description: name,
    appUserModelId: "com.kayaxstudio.desktop", icon: process.execPath, iconIndex: 0,
  });
}

async function removeShortcut(item) {
  if (!app.isPackaged || process.platform !== "win32" || !item) return;
  const displayName = item.name.fr.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80);
  const names = item.id === "vibepdf" ? new Set([displayName, "VibePDF", "AnythingPDF", "AnythingFile"]) : [displayName];
  for (const name of names) await rm(join(shortcut(item.id), "..", `${name} (${item.id}).lnk`), { force: true });
}

function registerCommands() {
  ipcMain.handle("vibepdf:files", (event, action, value) => {
    const workspace = pdfWorkspaces.get(event.sender.id);
    if (!workspace || event.senderFrame?.parent || !event.senderFrame?.url.startsWith("kayax://vibepdf/")) {
      throw new Error("FORBIDDEN");
    }
    const guide = join(app.getPath("userData"), "anythingpdf-guide-v1");
    if (action === "guide-status") return readFile(guide, "utf8").then(value => value === "seen", error => {
      if (error.code === "ENOENT") return false;
      throw error;
    });
    if (action === "guide-complete") return atomicWrite(guide, "seen");
    return workspace.invoke(action, value);
  });
  ipcMain.handle("vibepdf:account", (event, code) => {
    const window = windows.get("vibepdf");
    if ((!pdfChat && code) || !window || event.sender !== window.webContents || event.senderFrame?.parent ||
        !event.senderFrame?.url.startsWith("kayax://vibepdf/")) throw new Error("FORBIDDEN");
    if (code === "SUBSCRIPTION_REQUIRED") return showStoreScreen("subscription");
    showAccount(new URL(event.senderFrame.url).searchParams.get("lang"), window, {
      id: "vibepdf", mode: !code ? "settings" : code === "API_KEY_REQUIRED" ? "key" : "login",
    });
  });
  ipcMain.handle("vibepdf:save", async (event, name, bytes) => {
    const window = windows.get("vibepdf");
    if (!window || event.sender !== window.webContents || event.senderFrame?.parent ||
        !event.senderFrame?.url.startsWith("kayax://vibepdf/")) throw new Error("FORBIDDEN");
    if (typeof name !== "string" || !name.toLowerCase().endsWith(".pdf") ||
        !(bytes instanceof Uint8Array) || bytes.length > 160 * 1024 * 1024 ||
        Buffer.from(bytes.subarray(0, 1024)).indexOf("%PDF-") < 0) throw new Error("INVALID_INPUT");
    const defaultPath = name.slice(0, -4).replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 176) + ".pdf";
    const result = await dialog.showSaveDialog(window, { defaultPath, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (result.canceled || !result.filePath) return false;
    const locale = new URL(event.senderFrame.url).searchParams.get("lang");
    let usedTrialExport = false;
    try {
      await atomicWrite(result.filePath, bytes, undefined, async () => {
        usedTrialExport = pdfTrialExports.delete(window);
        if (!usedTrialExport) await authorizeLocalUse("vibepdf", "consume", locale, window);
      });
    } catch (error) {
      if (usedTrialExport) pdfTrialExports.add(window);
      throw error;
    }
    return true;
  });
  ipcMain.handle("voiceme:invoke", (event, action, value) => {
    const agent = localAgents.get(event.sender.id);
    if (!agent || event.senderFrame?.parent || !event.senderFrame?.url.startsWith("kayax://voiceme/")) {
      throw new Error("FORBIDDEN");
    }
    return agent.invoke(action, value);
  });
  ipcMain.handle("store:action", async (event, action, id, locale, deleteVoice = false) => {
    if (event.sender !== storeWindow?.webContents || event.senderFrame?.parent || !event.senderFrame?.url.startsWith(storeOrigin + "/")) throw new Error("FORBIDDEN");
    rememberStoreLocale(locale);
    if (action === "update-status") return updater?.status() ?? { status: "idle" };
    if (action === "update-install") return updater?.install() ?? "unavailable";
    if (updater?.status().status === "installing") throw new Error("APP_BUSY");
    if (action === "catalog") return store.catalog();
    if (action === "cached-catalog") return store.cachedCatalog();
    if (action === "installed") return store.installed();
    if (action === "pending-screen") {
      const screen = pendingStoreScreen;
      pendingStoreScreen = undefined;
      return screen;
    }
    if (action === "access") return (await authorizeApp("store", "check").catch(() => null))?.access ?? null;
    if (action === "usage") return storeUsage();
    if (action === "ratings") return storeRatings(id, locale, deleteVoice);
    if (action === "openrouter") {
      // id carries the sub-action; the key or budget travels in deleteVoice, the generic value slot.
      if (id === "status") return storeProviders().status();
      if (id === "save") return storeProviders().save(deleteVoice);
      if (id === "remove") return storeProviders().remove();
      if (id === "budget") return storeProviders().setBudget(deleteVoice);
      throw new Error("FORBIDDEN");
    }
    if (action === "video-launch-error") {
      const code = pendingVideoLaunchError;
      pendingVideoLaunchError = undefined;
      return code;
    }
    if (action === "app-updates") return pendingAppUpdates();
    if (action === "app-update" || action === "app-update-seen") {
      if (typeof id !== "string" || !idPattern.test(id)) throw new Error("FORBIDDEN");
      if (action === "app-update") return (await appUpdate(id, 0)).state;
      if (typeof deleteVoice !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(deleteVoice)) throw new Error("FORBIDDEN");
      return appUpdatePrompts().remember(id, deleteVoice);
    }
    if (action === "account") return showAccount(locale, storeWindow, { mode: "settings" });
    if (action === "key") return showAccount(locale, storeWindow, { mode: "key" });
    if (action === "provider-site") return shell.openExternal("https://openrouter.ai/settings/keys");
    if (action === "site") return shell.openExternal(`${site}/${locale === "en" ? "en" : "fr"}/desktop`);
    if (action === "legal") return shell.openExternal(`${site}/${locale === "en" ? "en" : "fr"}/legal`);
    if (action === "project") {
      if (typeof id !== "string" || !Object.hasOwn(projectWebsites, id)) throw new Error("FORBIDDEN");
      return shell.openExternal(projectWebsites[id](locale === "en" ? "en" : "fr"));
    }
    if (typeof id !== "string" || !idPattern.test(id) || busy.has(id)) throw new Error("APP_BUSY");
    if (!supportsApp(id)) throw new Error("UNSUPPORTED_PLATFORM");
    if (action === "install" && requiredUpdates.has(id) && windows.get(id) && !windows.get(id).isDestroyed()) {
      // The server or the catalog already refuses this version, so the open window cannot keep working.
      const window = windows.get(id);
      const closed = new Promise((resolve) => window.once("closed", resolve));
      window.close();
      await closed;
    }
    if ((action === "install" || action === "remove") && windows.get(id) && !windows.get(id).isDestroyed()) {
      // Closing an open app here would discard unsaved work, such as an unexported AnythingFile document.
      throw new Error(id === "voiceme" ? "VOICEME_CLOSE_FIRST" : "APP_CLOSE_FIRST");
    }
    busy.add(id);
    let previousPercent = -1;
    const publishProgress = (value) => {
      const percent = Math.floor(value * 100);
      if (percent === previousPercent || event.sender.isDestroyed()) return;
      previousPercent = percent;
      event.sender.send("store:progress", { id, value: percent / 100 });
    };
    try {
      if (action === "open") return await openAgent(id, locale, publishProgress, false, deleteVoice === true);
      if (action === "install") {
        const previous = await store.load(id).catch(() => null);
        const item = await store.install(id, (value) => publishProgress(id === "voiceme" || id === oneForAllVideoId || id === vibeCodingStudioId ? value * .05 : value), async (bundle) => {
          if (bundle.permissions.includes("oneforallvideo-local")) {
            if (oneForAllVideoProcess) throw new Error("APP_BUSY");
            await installOneForAllVideo(oneForAllVideoRuntime(), bundle, feed, (value) => publishProgress(.05 + .95 * value));
          }
          if (bundle.permissions.includes("vibecodingstudio-local")) {
            if (vibeCodingStudioProcess) throw new Error("APP_BUSY");
            await installVibeCodingStudio(vibeCodingStudioRuntime(), bundle, feed, (value) => publishProgress(.05 + .95 * value));
          }
          if (bundle.permissions.includes("voiceme-local")) {
            if (windows.has(id)) throw new Error("VOICEME_CLOSE_FIRST");
            const controller = new AbortController();
            const cancel = () => controller.abort();
            event.sender.once("destroyed", cancel);
            try {
              await installModel(voiceRoot(), locale === "en" ? "en" : "fr", voiceModelsFrom(bundle), feed,
                AbortSignal.any([controller.signal, AbortSignal.timeout(900_000)]),
                (stage, value) => {
                  if (stage === "weights") publishProgress(.05 + .69 * value);
                  else if (stage === "runtime") publishProgress(.74 + .04 * value);
                  else publishProgress(.78 + .21 * value);
                });
            } catch (error) {
              if (error.message === "UNSUPPORTED_PLATFORM") throw error;
              throw new Error("VOICEME_INSTALL_FAILED");
            } finally {
              event.sender.removeListener("destroyed", cancel);
            }
          }
        });
        try {
          if (previous) await removeShortcut(previous.item);
          await addShortcut(item);
        } catch { /* The library can still open the installed package. */ }
        requiredUpdates.delete(id);
        announcedUpdates.delete(id);
        return item;
      }
      if (action === "remove") {
        if (id === oneForAllVideoId) {
          if (oneForAllVideoProcess) throw new Error("APP_BUSY");
          await removeOneForAllVideoRuntime(app.getPath("userData"));
        }
        if (id === vibeCodingStudioId) {
          if (vibeCodingStudioProcess) throw new Error("APP_BUSY");
          // Only the program is removed: the user's sites stay in %LOCALAPPDATA%\VibeWebStudio.
          await removeVibeCodingStudioRuntime(app.getPath("userData"));
        }
        if (id === "voiceme") {
          if (windows.has(id)) throw new Error("VOICEME_CLOSE_FIRST");
          await removeVoiceMeAssets(voiceRoot(), deleteVoice === true);
        }
        if (id === "vibepdf") await rm(join(app.getPath("userData"), "runtimes", "anythingpdf"), { recursive: true, force: true });
        const previous = await store.load(id).catch(() => null);
        await store.remove(id);
        await removeShortcut(previous?.item).catch(() => {});
        return;
      }
      throw new Error("FORBIDDEN");
    } catch (error) {
      if (action === "open" && accountErrors.has(error.message)) notifyAccount(error.message, id, locale, storeWindow, true);
      throw error;
    } finally { busy.delete(id); }
  });
  ipcMain.handle("agent:account", (event, locale, code) => {
    if (event.sender !== windows.get("vibetest")?.webContents || event.senderFrame?.parent) throw new Error("FORBIDDEN");
    if (accountErrors.has(code)) return notifyAccount(code, "vibetest", locale, windows.get("vibetest"));
    showAccount(locale, windows.get("vibetest"), { id: "vibetest", mode: code ? "login" : "settings" });
  });
  ipcMain.handle("agent:save-report", async (event, text) => {
    const window = windows.get("vibetest");
    if (!window || event.sender !== window.webContents || event.senderFrame?.parent) throw new Error("FORBIDDEN");
    if (typeof text !== "string" || !text.trim() || text.length > 200_000) throw new Error("INVALID_INPUT");
    const fr = (await savedStoreLocale()) !== "en";
    const day = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: fr ? "Enregistrer le bilan" : "Save the review",
      defaultPath: join(app.getPath("documents"), `${fr ? "Bilan TestMe" : "TestMe review"} ${day}.txt`),
      filters: [{ name: fr ? "Texte" : "Text", extensions: ["txt"] }],
    });
    if (canceled || !filePath) return false;
    await writeFile(filePath, "\ufeff" + text.replace(/\r?\n/g, "\r\n"), "utf8");
    return true;
  });
  ipcMain.handle("voiceme:account", async (event) => {
    const window = windows.get("voiceme");
    if (!window || event.sender !== window.webContents || event.senderFrame?.parent ||
        !event.senderFrame?.url.startsWith("kayax://voiceme/")) throw new Error("FORBIDDEN");
    showAccount(new URL(event.senderFrame.url).searchParams.get("lang") || await savedStoreLocale(), window, { mode: "settings" });
  });
}

async function openFromArguments(args) {
  if (updater?.status().status === "installing") return;
  const verified = parseAccountReturn(args);
  if (verified) {
    const context = accountContext;
    if (verified.id && !supportsApp(verified.id)) return;
    const id = context?.id || verified.id;
    showAccount(context?.locale || verified.locale, context?.parent || windows.get(id) || storeWindow, {
      id, verified: true, resumeOpen: context?.resumeOpen ?? Boolean(id && !windows.has(id)),
    });
    return;
  }
  const id = args.find((arg) => arg.startsWith("--open-agent="))?.slice(13);
  if (!id || !idPattern.test(id) || !supportsApp(id) || busy.has(id)) return;
  const locale = await savedStoreLocale();
  busy.add(id);
  try { await openAgent(id, locale); }
  catch (error) {
    if (/^APP_UPDATE_(?:REQUIRED|AVAILABLE)$/.test(error.message)) offerAppUpdate(id, { open: true });
    else if (accountErrors.has(error.message)) notifyAccount(error.message, id, locale, storeWindow, true);
    else if (id === oneForAllVideoId) reportVideoLaunchError(error.message === "VIDEO_RUNTIME_INVALID" ? error.message : "VIDEO_START_FAILED");
    else if (id === vibeCodingStudioId) reportVideoLaunchError(error.message === "VIBECODING_RUNTIME_INVALID" ? error.message : "VIBECODING_START_FAILED");
  }
  finally { busy.delete(id); }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (macOS) {
    app.on("open-url", (event, url) => {
      event.preventDefault();
      if (parseAccountReturn([url])) void dispatchArguments([url]);
    });
    app.on("activate", () => void ready.then(showStore));
  }
  const ready = app.whenReady().then(async () => {
    if (!macOS) Menu.setApplicationMenu(null);
    const publicKey = await readFile(join(root, "trust", "public.pem"), "utf8");
    store = new PackageStore(join(app.getPath("userData"), "packages"), feed, publicKey, app.getVersion(), supportsApp);
    if (app.isPackaged && windowsPlatform) {
      if (!app.isDefaultProtocolClient(accountProtocol)) app.setAsDefaultProtocolClient(accountProtocol);
      updater = createDesktopUpdater({
        directory: join(app.getPath("userData"), "desktop-updates"),
        feed, publicKey, currentVersion: app.getVersion(),
        onStatus: (status) => {
          if (storeWindow && !storeWindow.isDestroyed()) storeWindow.webContents.send("store:update-status", status);
        },
        canRestart: () => !busy.size && !accountPromptOpen && !externalAppRunning() &&
          BrowserWindow.getAllWindows().every(window => window === storeWindow),
        quit: () => app.quit(),
      });
      setTimeout(() => void updater.check(), 8000).unref();
      setInterval(() => void updater.check(), 4 * 60 * 60_000).unref();
    }
    registerShell();
    registerCommands();
    showStore();
    await openFromArguments(process.argv);
  });
  const dispatchArguments = (args) => ready.then(() => { showStore(); return openFromArguments(args); });
  app.on("second-instance", (_event, args) => void dispatchArguments(args));
  app.on("window-all-closed", () => {
    if (!macOS && !externalAppRunning()) app.quit();
  });
}

import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packageFileType, idPattern, PackageStore } from "./packages.mjs";
import { createVoiceMe, removeAbandonedVoiceMeJobs } from "./voiceme.mjs";
import { installModel, readModelCatalog, removeVoiceMeAssets } from "./voiceme-assets.mjs";
import { installOneForAllVideo, launchOneForAllVideo, oneForAllVideoId, removeOneForAllVideoRuntime } from "./oneforallvideo.mjs";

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
const bounds = { width: 1330, height: 900, minWidth: 690, minHeight: 540 };
const windows = new Map();
const busy = new Set();
const localAgents = new Map();
let oneForAllVideoProcess;
let pendingVideoLaunchError;
const oneForAllVideoRuntime = () => join(app.getPath("userData"), "runtimes", oneForAllVideoId);

async function relayOneForAllVideo(child, message, locale) {
  if (message?.channel !== "oneforallvideo:gemini" ||
      typeof message.id !== "string" || !/^[a-f0-9-]{36}$/.test(message.id) || !message.request) return;
  const reply = (status, data) => {
    if (child.connected) child.send({ id: message.id, status, data }, () => {});
  };
  try {
    const body = JSON.stringify(message.request);
    if (Buffer.byteLength(body) > 1_200_000) return reply(400);
    const response = await getAccountSession().fetch(source + "/api/desktop/oneforallvideo", {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: AbortSignal.timeout(92_000),
    });
    if (response.status === 401 || response.status === 403) {
      showAccount(locale, storeWindow?.isDestroyed() ? undefined : storeWindow);
    }
    if (response.ok) return reply(200, await response.json());
    await response.body?.cancel().catch(() => {});
    reply(response.status);
  } catch {
    reply(503);
  }
}
const draftOrigin = new URL(source);
const voiceMeDrafts = !app.isPackaged && process.env.KAYAX_VOICEME_DRAFTS === "1" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(draftOrigin.hostname);
const pdfChat = !app.isPackaged && process.env.KAYAX_VIBEPDF_PRIVATE_CHAT === "1" &&
  draftOrigin.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(draftOrigin.hostname);
const pdfOperations = {
  session: { GET: 0, POST: 1024, DELETE: 1024 },
  agent: { POST: 3_200_000 },
  design: { POST: 2_000_000 },
  "design/finish": { POST: 1024 },
};

async function callPrivatePdf(request, operation) {
  if (!Object.hasOwn(pdfOperations, operation) || !Object.hasOwn(pdfOperations[operation], request.method)) {
    return new Response(null, { status: 405 });
  }
  const limit = pdfOperations[operation][request.method];
  const body = limit ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > limit) return new Response(null, { status: 413 });
  try {
    const response = await getAccountSession().fetch(`${source}/api/vibepdf/${operation}`, {
      method: request.method, body, headers: { "Content-Type": "application/json" },
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(240_000)]),
    });
    return new Response(response.body, { status: response.status, headers: {
      "Content-Type": "application/json", "Cache-Control": "no-store",
    } });
  } catch {
    return Response.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
}
let storeWindow;
let accountWindow;
let store;
let accountSession;
let voiceCleanup;
const voiceRoot = () => join(app.getPath("userData"), "voiceme");
const voiceModelsFrom = (bundle) => readModelCatalog(Buffer.from(bundle.files["models.json"] || "", "base64").toString("utf8"));

function getAccountSession() {
  if (!accountSession) {
    accountSession = session.fromPartition("persist:kayax-account");
    accountSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    accountSession.setPermissionCheckHandler(() => false);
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
    icon: join(root, "ui", "assets", "logo.ico"),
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
const accountErrors = new Set(["ACCOUNT_REQUIRED", "API_KEY_REQUIRED", "SIGN_IN_REQUIRED", "TRIAL_RESERVED"]);
let accessQueue = Promise.resolve();

async function authorizeApp(appId, action) {
  const check = accessQueue.then(async () => {
    const data = await getAccountSession().fetch(`${source}/api/desktop/access`, {
      method: "POST", body: JSON.stringify({ appId, action }),
      headers: { "Content-Type": "application/json" },
      credentials: "include", useSessionCookies: true, redirect: "error",
      signal: AbortSignal.timeout(12000),
    }).then((response) => response.json()).catch(() => null);
    if (data?.allowed === true) return;
    throw new Error(accountErrors.has(data?.error) ? data.error : "ACCESS_UNAVAILABLE");
  });
  accessQueue = check.catch(() => {});
  return check;
}

async function callVibeTest(request, operation) {
  if (!Object.hasOwn(operations, operation)) return apiError(404, "INVALID_INPUT");
  const [method, limit] = operations[operation];
  if (request.method !== method) return apiError(405, "INVALID_INPUT");
  try {
    const headers = new Headers();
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
    title: preview ? `kayaXstudio Desktop — Aperçu ${app.getVersion()}` : "kayaXstudio Desktop", titleBarStyle: "hidden",
    titleBarOverlay: { color: "#151620", symbolColor: "#f1f0f5", height: 34 },
  }, { preload, additionalArguments: ["--kayax-context=store"] }, false);
  protect(storeWindow, (url) => url.startsWith(storeOrigin + "/"));
  if (preview) storeWindow.on("page-title-updated", (event) => event.preventDefault());
  storeWindow.once("ready-to-show", () => {
    storeWindow.show();
    void cleanVoiceJobs();
  });
  void storeWindow.loadURL(storeOrigin + "/");
}

function showAccount(locale, parent = storeWindow, fromVoiceMe = false) {
  if (accountWindow && !accountWindow.isDestroyed()) return accountWindow.focus();
  const language = locale === "en" ? "en" : "fr";
  const allowed = (target) => {
    const url = new URL(target);
    return url.origin === source && /^\/(?:fr|en)\/account(?:\/|$)/.test(url.pathname);
  };
  const window = makeWindow({ width: 1000, height: 760, parent: parent?.isDestroyed() ? undefined : parent, title: "Compte kayaXstudio" }, { session: getAccountSession() });
  accountWindow = window;
  protect(window, (url) => {
    const destination = new URL(url);
    if (allowed(url) && destination.searchParams.get("desktop") === "return") {
      setImmediate(() => { if (!window.isDestroyed()) window.close(); });
      return false;
    }
    if (allowed(url)) return true;
    if (destination.origin === "https://aistudio.google.com") void shell.openExternal(url);
    return false;
  });
  accountWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin === "https://aistudio.google.com") void shell.openExternal(url);
    return { action: "deny" };
  });
  accountWindow.on("closed", () => windows.get("vibetest")?.webContents.send("account:closed"));
  void accountWindow.loadURL(`${source}/${language}/account?mode=login&from=${fromVoiceMe ? "voiceme" : "desktop"}`);
}

function reportVideoLaunchError(code) {
  pendingVideoLaunchError = code;
  if (storeWindow && !storeWindow.isDestroyed()) storeWindow.webContents.send("store:video-launch-error");
}

async function openAgent(id, locale, progress) {
  if (windows.has(id)) {
    const window = windows.get(id);
    if (window.isMinimized()) window.restore();
    return window.focus();
  }
  const { item, bundle } = await store.load(id);
  if (id === oneForAllVideoId && bundle.permissions.includes("oneforallvideo-local")) {
    if (oneForAllVideoProcess?.connected) {
      oneForAllVideoProcess.send("oneforallvideo:focus", () => {});
      return;
    }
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
  const pdf = bundle.permissions.includes("vibepdf-local");
  const voiceMe = bundle.permissions.includes("voiceme-local");
  const models = voiceMe ? voiceModelsFrom(bundle) : null;
  if (voiceMe) await cleanVoiceJobs();
  if (!pdf && !voiceMe) await authorizeApp(id, "open");
  const title = pdf ? "AnythingPDF" : item.name[locale] || item.name.fr;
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
  if (voiceMe) {
    const agent = createVoiceMe({
      root: voiceRoot(), window, dialog, models, feed,
      openExternal: (url) => shell.openExternal(url),
      draft: voiceMeDrafts ? draftVoiceMe : undefined,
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
    if (pdf && pdfChat && name.startsWith("api/vibepdf/")) return callPrivatePdf(request, name.slice(12));
    if (api && name.startsWith("api/vibetest/")) return callVibeTest(request, name.slice(13));
    if (request.method !== "GET" || !Object.hasOwn(bundle.files, name)) return new Response(null, { status: 404 });
    return localResponse(name, Buffer.from(bundle.files[name], "base64"), network, pdf);
  });
  protect(window, (url) => sameAgent(url) && new URL(url).pathname === "/" + bundle.entry);
  window.on("closed", () => windows.delete(id));
  window.once("ready-to-show", () => window.show());
  await window.loadURL(`${origin}/${bundle.entry}?lang=${locale === "en" ? "en" : "fr"}${pdf && pdfChat ? "&private-chat=1" : ""}`);
}

function shortcut(id) {
  return join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "kayaXstudio", id + ".lnk");
}

async function addShortcut(item) {
  if (!app.isPackaged || process.platform !== "win32") return;
  const filename = shortcut(item.id);
  const name = item.id === "vibepdf" ? "AnythingPDF" : item.name.fr;
  const displayName = name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80);
  await mkdir(join(filename, ".."), { recursive: true });
  const named = join(filename, "..", `${displayName} (${item.id}).lnk`);
  shell.writeShortcutLink(named, { target: process.execPath, args: `--open-agent=${item.id}`, description: name, appUserModelId: "com.kayaxstudio.desktop" });
}

async function removeShortcut(item) {
  if (!app.isPackaged || process.platform !== "win32" || !item) return;
  const displayName = item.name.fr.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80);
  const names = item.id === "vibepdf" ? new Set([displayName, "VibePDF", "AnythingPDF"]) : [displayName];
  for (const name of names) await rm(join(shortcut(item.id), "..", `${name} (${item.id}).lnk`), { force: true });
}

function registerCommands() {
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
    await writeFile(result.filePath, bytes);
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
    if (action === "catalog") return store.catalog();
    if (action === "cached-catalog") return store.cachedCatalog();
    if (action === "installed") return store.installed();
    if (action === "video-launch-error") {
      const code = pendingVideoLaunchError;
      pendingVideoLaunchError = undefined;
      return code;
    }
    if (action === "account") return showAccount(locale, storeWindow, id === "voiceme");
    if (action === "site") return shell.openExternal(`${site}/${locale === "en" ? "en" : "fr"}/desktop`);
    if (action === "project") {
      if (typeof id !== "string" || !Object.hasOwn(projectWebsites, id)) throw new Error("FORBIDDEN");
      return shell.openExternal(projectWebsites[id](locale === "en" ? "en" : "fr"));
    }
    if (typeof id !== "string" || !idPattern.test(id) || busy.has(id)) throw new Error("APP_BUSY");
    busy.add(id);
    let previousPercent = -1;
    const publishProgress = (value) => {
      const percent = Math.floor(value * 100);
      if (percent === previousPercent || event.sender.isDestroyed()) return;
      previousPercent = percent;
      event.sender.send("store:progress", { id, value: percent / 100 });
    };
    try {
      if (action === "open") return await openAgent(id, locale, publishProgress);
      if (action === "install") {
        const previous = await store.load(id).catch(() => null);
        const item = await store.install(id, (value) => publishProgress(id === "voiceme" || id === oneForAllVideoId ? value * .05 : value), async (bundle) => {
          if (bundle.permissions.includes("oneforallvideo-local")) {
            if (oneForAllVideoProcess) throw new Error("APP_BUSY");
            await installOneForAllVideo(oneForAllVideoRuntime(), bundle, feed, (value) => publishProgress(.05 + .95 * value));
          }
          if (bundle.permissions.includes("voiceme-local")) {
            if (windows.has(id)) throw new Error("VOICEME_CLOSE_FIRST");
            const controller = new AbortController();
            const cancel = () => controller.abort();
            event.sender.once("destroyed", cancel);
            try {
              await installModel(voiceRoot(), locale === "en" ? "en" : "fr", voiceModelsFrom(bundle), feed,
                AbortSignal.any([controller.signal, AbortSignal.timeout(900_000)]),
                (stage, value) => publishProgress(stage === "weights" ? .05 + .88 * value : .93 + .06 * value));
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
        return item;
      }
      if (action === "remove") {
        if (id === oneForAllVideoId) {
          if (oneForAllVideoProcess) throw new Error("APP_BUSY");
          await removeOneForAllVideoRuntime(app.getPath("userData"));
        }
        if (id === "voiceme") {
          if (windows.has(id)) throw new Error("VOICEME_CLOSE_FIRST");
          await removeVoiceMeAssets(voiceRoot(), deleteVoice === true);
        }
        const previous = await store.load(id).catch(() => null);
        windows.get(id)?.destroy();
        await store.remove(id);
        await removeShortcut(previous?.item).catch(() => {});
        return;
      }
      throw new Error("FORBIDDEN");
    } finally { busy.delete(id); }
  });
  ipcMain.handle("agent:account", (event, locale) => {
    if (event.sender !== windows.get("vibetest")?.webContents || event.senderFrame?.parent) throw new Error("FORBIDDEN");
    showAccount(locale, windows.get("vibetest"));
  });
}

async function openFromArguments(args) {
  const id = args.find((arg) => arg.startsWith("--open-agent="))?.slice(13);
  if (!id || !idPattern.test(id) || busy.has(id)) return;
  const locale = app.getLocale().startsWith("fr") ? "fr" : "en";
  busy.add(id);
  try { await openAgent(id, locale); }
  catch (error) {
    if (accountErrors.has(error.message)) showAccount(locale, storeWindow, id === "voiceme");
    else if (id === oneForAllVideoId) reportVideoLaunchError(error.message === "VIDEO_RUNTIME_INVALID" ? error.message : "VIDEO_START_FAILED");
  }
  finally { busy.delete(id); }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const ready = app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const publicKey = await readFile(join(root, "trust", "public.pem"), "utf8");
    store = new PackageStore(join(app.getPath("userData"), "packages"), feed, publicKey, app.getVersion());
    registerShell();
    registerCommands();
    showStore();
    await openFromArguments(process.argv);
  });
  app.on("second-instance", (_event, args) => {
    void ready.then(() => { showStore(); return openFromArguments(args); });
  });
  app.on("window-all-closed", () => {
    if (!oneForAllVideoProcess?.connected) app.quit();
  });
}

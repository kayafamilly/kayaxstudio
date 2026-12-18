import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Theme } from "@astryxdesign/core/theme";
import { kayaStudioTheme } from "../.local/renderer-theme/kaya-studio.js";
import { changeScene } from "../ui/motion.js";
import { Artwork } from "./Artwork";
import { aiKind, catalogMatches, downloadSize, isDevelopment, isNewer, storeBranding, type AppUpdate, type CatalogItem, type Command, type DesktopUpdate, type Filter, type Locale, type RatingSummary, type StoreAccess, type StoreListing, type View } from "./catalog";
import { developmentProjects } from "./development-projects";
import { dictionary } from "./copy";
import { Settings, accessLabel, type SettingsTab } from "./Settings";
import { Onboarding, onboardingSeen } from "./Onboarding";
import { Help } from "./Help";
import { OwnRatingsPanel, RatingLine, RatingsSection, ratingCopy } from "./Ratings";
import { ProvidersPanel, UsagePanel, aiBadges, budgetAlert, useGoogleUsage, usePaidProvider } from "./AiPanels";
import { UpdateDialog, updateCopy } from "./UpdateDialog";
import "./store.css";

const labels = {
  fr: {
    featured: "À LA UNE",
    nativeTrial: "Essai gratuit de 3 jours sur cet ordinateur, sans carte bancaire.",
    all: "Tout", agents: "Agents IA", apps: "Applications", back: "Retour", reset: "Effacer les filtres",
    connection: "Catalogue en ligne", removing: "Désinstallation…", actionBusy: "Une action est déjà en cours pour cette application.",
    navigation: "Navigation principale", filters: "Type d’application", installed: "Installée", account: "Mon compte",
    openWeb: "Ouvrir", development: "Bientôt", projects: "Bientôt sur le Store", onWeb: "Disponible sur le web",
    showAll: (n: number) => `Voir les ${n} projets`, showLess: "Voir moins",
    developmentInfo: "Cette app arrive bientôt sur le Store.",
    projectCount: (total: number) => `${total} projet${total === 1 ? "" : "s"}`,
    updateDownloading: (version: string) => `Téléchargement de kayaXstudio Desktop ${version}…`,
    updateReady: (version: string) => `kayaXstudio Desktop ${version} est prêt à être installé.`,
    updateInstalling: "Installation de la mise à jour…",
    updateRestart: "Redémarrer pour mettre à jour",
    updateBusy: "Fermez les apps ouvertes et attendez la fin des opérations avant de redémarrer.",
    updateFailed: "La mise à jour n’a pas pu démarrer. Fermez et relancez Desktop pour réessayer.",
  },
  en: {
    featured: "FEATURED",
    nativeTrial: "3-day free trial on this computer, no card needed.",
    all: "All", agents: "AI agents", apps: "Apps", back: "Back", reset: "Clear filters",
    connection: "Catalog online", removing: "Uninstalling…", actionBusy: "An action is already in progress for this app.",
    navigation: "Main navigation", filters: "Application type", installed: "Installed", account: "My account",
    openWeb: "Open", development: "Coming soon", projects: "Coming soon to the Store", onWeb: "Available on the web",
    showAll: (n: number) => `See all ${n} projects`, showLess: "See less",
    developmentInfo: "This app is coming soon to the Store.",
    projectCount: (total: number) => `${total} project${total === 1 ? "" : "s"}`,
    updateDownloading: (version: string) => `Downloading kayaXstudio Desktop ${version}…`,
    updateReady: (version: string) => `kayaXstudio Desktop ${version} is ready to install.`,
    updateInstalling: "Installing the update…",
    updateRestart: "Restart to update",
    updateBusy: "Close all open apps and wait for current operations to finish before restarting.",
    updateFailed: "The update could not start. Close and reopen Desktop to try again.",
  },
};

const paths = {
  shop: "M3 9l2-5h14l2 5v2a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2zM5 14v6h14v-6M9 20v-4h6v4",
  library: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  account: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21v-1a8 6 0 0 1 16 0v1",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM10 9a2 2 0 1 1 3 2c-1 .5-1 1-1 2m0 3h.01",
  refresh: "M20 10a8 8 0 0 0-14-4l-2 3m0-5v5h5m-5 5a8 8 0 0 0 14 4l2-3m0 5v-5h-5",
  arrow: "M4 12h15m-6-6 6 6-6 6", back: "M20 12H5m6-6-6 6 6 6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 5 5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

type Operation = { command: Command; progress?: number };
type OfferedUpdate = AppUpdate & { open?: boolean };
const updateCheckMs = 4 * 60 * 60_000;
const webProjects = new Set(["nomadrent", "gmailvibe"]);
type Notice = { message: string; error?: boolean; action?: { label: string; run: () => void } };
const { kaya } = window;

function localeFromDevice(): Locale {
  const saved = localStorage.getItem("locale");
  return saved === "en" || saved === "fr" ? saved : navigator.language.startsWith("fr") ? "fr" : "en";
}

function App() {
  const [locale, setLocale] = useState(localeFromDevice);
  const [view, setView] = useState<View>("store");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [library, setLibrary] = useState<CatalogItem[]>([]);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<StoreListing>();
  const [remove, setRemove] = useState<CatalogItem>();
  const [deleteVoice, setDeleteVoice] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [update, setUpdate] = useState<DesktopUpdate>({ status: "idle" });
  const [operations, setOperations] = useState<Record<string, Operation>>({});
  const [access, setAccess] = useState<StoreAccess | null>();
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("subscription");
  const [tour, setTour] = useState(() => !onboardingSeen());
  const [allProjects, setAllProjects] = useState(false);
  const [usage, reloadUsage] = useGoogleUsage();
  const [provider, setProvider] = usePaidProvider();
  const budgetWarned = useRef(false);
  const [summaries, setSummaries] = useState<Record<string, RatingSummary>>({});
  const [appUpdate, setAppUpdate] = useState<OfferedUpdate>();
  const updateQueue = useRef<OfferedUpdate[]>([]);
  const loadSummaries = () => void kaya.action("ratings", "summaries").then((value) => setSummaries(value.summaries)).catch(() => {});
  useEffect(loadSummaries, []);
  const active = useRef(new Set<string>());
  const refreshing = useRef(false);
  const main = useRef<HTMLElement>(null);
  const origin = useRef<{ anchor: string; scroll: number } | undefined>(undefined);
  const clearCoverName = useRef<() => void>(() => {});
  const t = dictionary[locale];
  const ui = labels[locale];

  useEffect(() => kaya.updateStatus(setUpdate), []);

  function loadAccess() {
    void kaya.action("access").then((value) => setAccess(value)).catch(() => setAccess(null));
  }
  useEffect(() => {
    loadAccess();
    return kaya.screen(() => {
      loadAccess();
      openSettings("subscription");
    });
  }, []);

  useEffect(() => {
    const alert = budgetAlert(provider, locale);
    if (alert && !budgetWarned.current) {
      budgetWarned.current = true;
      setNotice({ message: alert, error: true });
    }
  }, [provider, locale]);

  function openSettings(tab: SettingsTab) {
    setSettingsTab(tab);
    navigate("settings");
  }

  async function installUpdate() {
    const result = await kaya.action("update-install").catch(() => "unavailable" as const);
    if (result !== "started") setNotice({ message: result === "busy" ? ui.updateBusy : ui.updateFailed, error: true });
  }

  function confirmRemoval(item: CatalogItem) {
    setDeleteVoice(false);
    setRemove(item);
  }

  async function refresh(useCache = false) {
    if (refreshing.current) return;
    refreshing.current = true;
    setLoading(true);
    let finished = false;
    if (useCache) {
      void kaya.action("cached-catalog").then((items) => {
        if (!finished && items.length) {
          setCatalog(items.map(storeBranding));
          setOffline(true);
        }
      }).catch(() => {});
    }
    try {
      const response = await kaya.action("catalog");
      setCatalog(response.apps.map(storeBranding));
      setOffline(response.offline);
      void kaya.action("app-updates").then((updates) => {
        for (const update of updates) queueUpdate(update);
      }).catch(() => {});
    } catch {
      setOffline(true);
    } finally {
      finished = true;
      refreshing.current = false;
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);
    void kaya.action("installed").then((items) => setLibrary(items.map(storeBranding))).catch(() => {});
    // Installed apps are checked again every four hours while the Store stays open.
    const timer = window.setInterval(() => void refresh(), updateCheckMs);
    const removeProgress = kaya.progress(({ id, value }) => setOperations((state) => state[id]
      ? { ...state, [id]: { ...state[id], progress: Math.round(Math.max(0, Math.min(1, value)) * 100) } }
      : state));
    const removeUpdates = kaya.appUpdate(({ id, open }) => void offerUpdate(id, open));
    return () => { window.clearInterval(timer); removeProgress(); removeUpdates(); };
  }, []);

  function queueUpdate(update: OfferedUpdate) {
    setAppUpdate((current) => {
      if (!current) {
        if (!update.required) void kaya.action("app-update-seen", update.id, locale, update.version).catch(() => {});
        return update;
      }
      if (current.id !== update.id && !updateQueue.current.some((item) => item.id === update.id)) updateQueue.current.push(update);
      else if (current.id === update.id && update.open) return { ...current, open: true };
      return current;
    });
  }

  async function offerUpdate(id: string, open = false) {
    const update = await kaya.action("app-update", id).catch(() => null);
    if (update) queueUpdate({ ...update, open });
  }

  function nextUpdate() {
    const next = updateQueue.current.shift();
    setAppUpdate(undefined);
    if (next) window.setTimeout(() => queueUpdate(next), 0);
  }

  async function acceptUpdate(update: OfferedUpdate) {
    nextUpdate();
    const item = catalog.find((entry) => entry.id === update.id) ?? library.find((entry) => entry.id === update.id);
    if (!item) return;
    if (await run("install", { ...item, version: update.version }) && update.open) await run("open", item);
  }

  async function postponeUpdate(update: OfferedUpdate) {
    nextUpdate();
    await kaya.action("app-update-seen", update.id, locale, update.version).catch(() => {});
    const item = library.find((entry) => entry.id === update.id) ?? catalog.find((entry) => entry.id === update.id);
    if (item && update.open) await run("open", item, undefined, true);
  }

  useEffect(() => kaya.videoLaunchError(code => {
    const messages = { VIDEO_RUNTIME_INVALID: t.videoRuntimeInvalid, VIDEO_START_FAILED: t.videoStartFailed,
      VIBECODING_RUNTIME_INVALID: t.studioRuntimeInvalid, VIBECODING_START_FAILED: t.studioStartFailed };
    setNotice({ message: messages[code] ?? t.videoStartFailed, error: true });
  }), [t]);

  function setLanguage(language: Locale) {
    setLocale(language);
    setNotice(undefined);
    localStorage.setItem("locale", language);
  }
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  function scene(apply: () => void, direction: "back" | "forward", before?: Element | null, after?: () => Element | null) {
    if (!main.current) return apply();
    clearCoverName.current();
    const name = "application-cover";
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches && !document.hidden;
    if (before instanceof HTMLElement && motion) before.style.viewTransitionName = name;
    let next: Element | null | undefined;
    const clean = () => {
      if (before instanceof HTMLElement) before.style.removeProperty("view-transition-name");
      if (next instanceof HTMLElement) next.style.removeProperty("view-transition-name");
    };
    clearCoverName.current = clean;
    window.setTimeout(() => {
      if (clearCoverName.current === clean) clean();
    }, 420);
    changeScene(main.current, () => {
      flushSync(apply);
      next = after?.();
      if (next instanceof HTMLElement && motion) next.style.viewTransitionName = name;
      if (before instanceof HTMLElement && before !== next) before.style.removeProperty("view-transition-name");
    }, direction, 290);
  }

  function showDetail(item: StoreListing, anchor: string) {
    origin.current = { anchor, scroll: main.current?.scrollTop || 0 };
    const before = document.getElementById(anchor)?.querySelector(".cover");
    scene(() => {
      setSelected(item);
      setNotice(undefined);
    }, "forward", before, () => {
      main.current?.scrollTo(0, 0);
      document.getElementById("detail-title")?.focus({ preventScroll: true });
      return document.querySelector("#detail .cover");
    });
  }

  function closeDetail(focusSearch = false, keepNotice = false) {
    const from = origin.current;
    scene(() => {
      setSelected(undefined);
      if (!keepNotice) setNotice(undefined);
    }, "back", document.querySelector("#detail .cover"), () => {
      main.current?.scrollTo(0, from?.scroll || 0);
      const anchor = from && document.getElementById(from.anchor);
      const target = focusSearch ? document.getElementById("search") :
        anchor?.querySelector<HTMLElement>("#hero-detail, [data-control='title']") || document.getElementById("page-title");
      target?.focus({ preventScroll: true });
      return from ? document.getElementById(from.anchor)?.querySelector(".cover") || null : null;
    });
  }

  function navigate(next: View) {
    if (next === view && !selected) return;
    scene(() => {
      setView(next);
      setSelected(undefined);
      setFilter("all");
      setQuery("");
      setNotice(undefined);
    }, next === "store" ? "back" : "forward", null, () => {
      main.current?.scrollTo(0, 0);
      document.getElementById("page-title")?.focus({ preventScroll: true });
      return null;
    });
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (remove) return;
      if (event.key === "Escape" && selected) { event.preventDefault(); closeDetail(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (selected) closeDetail(true);
        else document.getElementById("search")?.focus();
      }
    }
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  });

  function openExternal(action: "site" | "account" | "legal" | "key" | "provider-site", id = "") {
    return kaya.action(action, id, locale).catch(() => setNotice({ message: t.accessUnavailable, error: true }));
  }

  // Ask for a review once, after the third successful opening of an app.
  function askForReview(item: CatalogItem) {
    const opens = Number(localStorage.getItem(`kaya-opens-${item.id}`) || 0) + 1;
    localStorage.setItem(`kaya-opens-${item.id}`, String(opens));
    if (opens !== 3 || localStorage.getItem(`kaya-review-asked-${item.id}`)) return;
    localStorage.setItem(`kaya-review-asked-${item.id}`, "1");
    const r = ratingCopy[locale];
    setNotice({ message: r.ask(item.name[locale]), action: { label: r.askButton, run: () => {
      if (view !== "store" && view !== "library") navigate("store");
      showDetail(item, `card-${item.id}`);
    } } });
  }

  async function run(command: Command, item: CatalogItem, trigger?: HTMLElement, deleteVoice = false) {
    if (active.current.has(item.id)) return false;
    active.current.add(item.id);
    setOperations((state) => ({ ...state, [item.id]: { command, progress: command === "install" ? 0 : undefined } }));
    setNotice(undefined);
    try {
      if (command === "install") {
        const installed = storeBranding(await kaya.action("install", item.id, locale));
        setLibrary((state) => [...state.filter((entry) => entry.id !== item.id), installed]);
        setNotice({ message: t.added(item.name[locale]) });
      } else {
        if (command === "remove") await kaya.action(command, item.id, locale, deleteVoice);
        else await kaya.action("open", item.id, locale, deleteVoice);
        if (command === "open") askForReview(item);
        if (command === "remove") {
          setLibrary((state) => state.filter((entry) => entry.id !== item.id));
          setNotice({ message: t.removed(item.name[locale]) });
        }
      }
      return true;
    } catch (error) {
      const update = command === "open" && String(error).match(/\bAPP_UPDATE_(?:REQUIRED|AVAILABLE)\b/);
      if (update) {
        void offerUpdate(item.id, true);
        return false;
      }
      const code = String(error).match(/\b(ACCOUNT_REQUIRED|SUBSCRIPTION_REQUIRED|VIDEO_ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED|EMAIL_NOT_VERIFIED|TRIAL_RESERVED|ACCESS_UNAVAILABLE|ENGINE_UPDATE_REQUIRED|VOICEME_INSTALL_FAILED|VOICEME_CLOSE_FIRST|APP_CLOSE_FIRST|VIDEO_DOWNLOAD_FAILED|VIDEO_RUNTIME_INVALID|VIDEO_START_FAILED|VIBECODING_DOWNLOAD_FAILED|VIBECODING_RUNTIME_INVALID|VIBECODING_START_FAILED|UNSUPPORTED_PLATFORM|APP_BUSY)\b/)?.[0];
      const errors: Record<string, string> = {
        ACCOUNT_REQUIRED: t.accountRequired, SUBSCRIPTION_REQUIRED: t.subscriptionRequired,
        VIDEO_ACCOUNT_REQUIRED: t.videoAccountRequired,
        API_KEY_REQUIRED: t.keyRequired, SIGN_IN_REQUIRED: t.verifyEmail, EMAIL_NOT_VERIFIED: t.verifyEmail, TRIAL_RESERVED: t.trialReserved,
        ACCESS_UNAVAILABLE: t.accessUnavailable, ENGINE_UPDATE_REQUIRED: t.incompatible,
        VOICEME_INSTALL_FAILED: t.voiceMeInstallFailed, VOICEME_CLOSE_FIRST: t.voiceMeCloseFirst, APP_CLOSE_FIRST: t.appCloseFirst(item.name[locale]),
        VIDEO_DOWNLOAD_FAILED: t.videoRetry, VIDEO_RUNTIME_INVALID: t.videoRuntimeInvalid, VIDEO_START_FAILED: t.videoStartFailed,
        VIBECODING_DOWNLOAD_FAILED: t.studioRetry, VIBECODING_RUNTIME_INVALID: t.studioRuntimeInvalid, VIBECODING_START_FAILED: t.studioStartFailed,
        UNSUPPORTED_PLATFORM: item.id === "voiceme" ? t.voiceMeUnsupported : t.windowsRequired, APP_BUSY: ui.actionBusy,
      };
      setNotice({ message: code ? errors[code] : t.failed, error: true });
      return false;
    } finally {
      active.current.delete(item.id);
      setOperations((state) => {
        const next = { ...state };
        delete next[item.id];
        return next;
      });
      requestAnimationFrame(() => {
        if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true });
      });
    }
  }

  function action(item: CatalogItem, id?: string, updating = false) {
    const installed = library.find((entry) => entry.id === item.id);
    const operation = operations[item.id];
    const open = installed && !updating && (view === "library" || !isNewer(item.version, installed.version) || offline);
    const label = open ? t.open : installed ? t.update : t.install;
    const verifying = operation?.command === "open" && operation.progress !== undefined && operation.progress < 100;
    const shown = verifying ? `${t.videoVerifying} · ${operation.progress} %`
      : operation?.command === "open" ? t.opening : operation?.command === "remove" ? ui.removing
      : operation ? `${t.busy} ${operation.progress ?? 0}%` : label;
    return <div className="action">
      <Button id={id} label={shown} variant="primary" size="sm" data-control={updating ? "update" : "primary"} isDisabled={Boolean(operation || (!open && offline))}
        onClick={(event) => void run(open ? "open" : "install", item, event.currentTarget)} />
      {operation?.command === "install" && <ProgressBar label={`${t.busy} ${item.name[locale]}`} value={operation.progress ?? 0} max={100} isLabelHidden />}
    </div>;
  }

  function displayDownloadSize(item: CatalogItem) {
    const bytes = downloadSize(item, locale);
    const gigabytes = bytes >= 1_000_000_000;
    const size = new Intl.NumberFormat(locale, { maximumFractionDigits: gigabytes ? 2 : 1 })
      .format(bytes / (gigabytes ? 1_000_000_000 : 1_000_000));
    return `${size} ${gigabytes ? t.largeSize : t.size}`;
  }

  const inStore = view === "store";
  const matching = (inStore ? catalog : library).filter((item) => catalogMatches(item, locale, query, inStore ? filter : "all"));
  const publishedIds = new Set([...catalog, ...library].map(({ id }) => id));
  // Projects already usable on the web come first; the rest stays short unless the user asks for it.
  const allPreviews = inStore ? developmentProjects.filter((item) =>
    !publishedIds.has(item.id) && catalogMatches(item, locale, query, filter))
    .sort((a, b) => Number(webProjects.has(b.id)) - Number(webProjects.has(a.id))) : [];
  const previews = allPreviews.length > 4 && !allProjects && !query ? allPreviews.slice(0, 4) : allPreviews;
  const showAvailable = matching.length > 0 || previews.length === 0 || (!query && filter === "all");
  const featured = !query && filter === "all" && inStore && (catalog.find((item) => item.id === "vibetest") || catalog[0]);
  const detail = selected && ((inStore ? catalog : library).find((item) => item.id === selected.id) || selected);
  const detailInstalled = detail && library.find((item) => item.id === detail.id);
  const detailUpdate = detail && !isDevelopment(detail) && !inStore && catalog.find((item) => item.id === detail.id && isNewer(item.version, detail.version));
  const emptyKey = query || (inStore && filter !== "all") ? "emptySearch" : !inStore ? "emptyLibrary" : offline ? "emptyStore" : "noPublication";
  const navButton = (key: View, icon: "shop" | "library" | "settings" | "help", name: string) => (
    <Button id={key + "-tab"} variant="ghost" className="nav-button" aria-current={view === key && !detail ? "page" : undefined}
      label={name} tooltip={name} onClick={() => navigate(key)}><span className="nav-content"><Icon name={icon} /><span className="nav-text">{name}</span></span></Button>
  );
  const utility = (icon: "account", name: string, actionName: "account") => (
    <Button variant="ghost" className="nav-button" tooltip={name} label={name} onClick={() => void openExternal(actionName)}>
      <span className="nav-content"><Icon name={icon} /><span className="nav-text">{ui.account}</span></span>
    </Button>
  );
  const webAction = (item: StoreListing) => webProjects.has(item.id)
    ? <><span className="web-status">{ui.onWeb}</span><Button size="sm" variant="secondary" label={ui.openWeb}
        onClick={() => void kaya.action("project", item.id, locale).catch(() => setNotice({ message: t.failed, error: true }))} /></>
    : null;
  const badge = (item: StoreListing) => {
    const kind = isDevelopment(item) ? null : aiKind(item);
    return kind && <span className="ai-badge" data-kind={kind}>{aiBadges[locale][kind]}</span>;
  };
  const card = (item: StoreListing): ReactNode => {
    const anchor = `card-${item.id}`;
    const development = isDevelopment(item);
    const update = !development && !inStore && catalog.find((entry) => entry.id === item.id && isNewer(entry.version, item.version));
    const installedCopy = !development && library.find((entry) => entry.id === item.id);
    const newVersion = installedCopy && catalog.some((entry) => entry.id === item.id && isNewer(entry.version, installedCopy.version));
    return <article id={anchor} className="app-card" data-app={item.id} data-development={development || undefined} key={item.id}>
      <Artwork item={item} locale={locale} />
      <div className="card-body">
        <div className="card-category">{item.category[locale]}{badge(item)}{newVersion && <span className="update-badge">{updateCopy[locale].badge}</span>}</div>
        <h3><button type="button" className="card-title" data-control="title" onClick={() => showDetail(item, anchor)}>{item.name[locale]}<Icon name="arrow" /></button></h3>
        <p className="card-description">{item.description[locale]}</p>
        {!development && <RatingLine summary={summaries[item.id]} locale={locale} />}
        {inStore && !development && downloadSize(item, locale) >= 1_000_000_000 &&
          <p className="card-download-size">{t.downloadSize(displayDownloadSize(item))}</p>}
        {development ? <div className="card-actions">{webAction(item) ?? <span className="development-status">{ui.development}</span>}</div> : <div className="card-actions">
          {action(item)}
          {update && action(update, undefined, true)}
          {!inStore && <Button variant="ghost" size="sm" label={t.remove} isDisabled={Boolean(operations[item.id])} onClick={() => confirmRemoval(item)} />}
        </div>}
      </div>
    </article>;
  };

  return <Theme theme={kayaStudioTheme} mode="dark">
    <div className="desktop">
      <div className="titlebar"><img src="/assets/logo.svg" alt="" /> kayaXstudio Desktop</div>
      <div className="shell">
        <aside className="rail">
          <div className="rail-brand"><img src="/assets/logo.svg" alt="" /><span>kaya<b>X</b>studio</span></div>
          <nav aria-label={ui.navigation}>{navButton("store", "shop", t.store)}{navButton("library", "library", t.library)}{navButton("settings", "settings", t.settings)}</nav>
          <div className="rail-bottom">{utility("account", t.account, "account")}{navButton("help", "help", t.help)}</div>
        </aside>
        <div className="workspace">
          <header className="toolbar">
            <div className="search-wrap"><Icon name="search" /><TextInput id="search" type="search" label={t.search}
              isLabelHidden placeholder={t.search} value={query} onChange={(value) => {
                setQuery(value);
                if (selected) closeDetail(true);
              }} /><kbd>{kaya.platform === "darwin" ? "⌘ K" : "Ctrl K"}</kbd></div>
            <div className="toolbar-controls">
              {accessLabel(access, locale) && <Button size="sm" variant="ghost" className="trial-chip" data-state={access?.status}
                label={accessLabel(access, locale)!} onClick={() => openSettings("subscription")} />}
              <Button id="refresh" className="sync-button" size="sm" variant="ghost" label={t.refresh} tooltip={offline ? t.offline : t.refresh} isDisabled={loading} onClick={() => void refresh()}>
                <span className="button-content"><span className="online-dot" data-offline={offline} /><span className="sync-text">{loading ? t.loading : offline ? t.offline : ui.connection}</span><Icon name="refresh" /></span>
              </Button>
              <div className="languages">{(["fr", "en"] as const).map((language) => <Button key={language} id={language} label={language.toUpperCase()} size="sm" variant="ghost" aria-pressed={locale === language} onClick={() => setLanguage(language)} />)}</div>
            </div>
          </header>
          <main ref={main} id="main" className="main-scroll">
            <div className="scene">
              {update.status !== "idle" && <div className="notice update-notice">
                <span role="status">{update.status === "ready" ? ui.updateReady(update.version) :
                  update.status === "downloading" ? ui.updateDownloading(update.version) : ui.updateInstalling}</span>
                {update.status === "ready" && <Button size="sm" variant="primary" label={ui.updateRestart} onClick={() => void installUpdate()} />}
              </div>}
              {notice && <div id="notice" role={notice.error ? "alert" : "status"} className="notice" data-error={Boolean(notice.error)}>
                <span>{notice.message}</span>{notice.action && <Button size="sm" variant="secondary" label={notice.action.label} onClick={() => { const action = notice.action!; setNotice(undefined); action.run(); }} />}</div>}
              {view === "settings" ? <Settings locale={locale} tab={settingsTab} access={access} onTab={setSettingsTab}
                onLanguage={setLanguage} onRefresh={loadAccess} onTour={() => setTour(true)} onAccount={() => void openExternal("account")}
                onTerms={() => void openExternal("legal")} panels={{
                  providers: <ProvidersPanel locale={locale} usage={usage} reloadUsage={reloadUsage} provider={provider} setProvider={setProvider}
                    onAccount={() => void openExternal("account")} onKey={() => void openExternal("key")} onProviderSite={() => void openExternal("provider-site")} />,
                  reviews: <OwnRatingsPanel locale={locale} onSignIn={() => void openExternal("account")} />,
                  usage: <UsagePanel locale={locale} usage={usage} reloadUsage={reloadUsage} provider={provider} setProvider={setProvider} />,
                }} />
              : view === "help" ? <Help locale={locale} onTour={() => setTour(true)} onKey={() => void openExternal("key")} onSite={() => void openExternal("site")} />
              : detail ? <section id="detail" className="detail" aria-labelledby="detail-title">
                <Button variant="ghost" size="sm" className="back" label={ui.back} onClick={() => closeDetail()}><span className="button-content"><Icon name="back" />{ui.back}</span></Button>
                <div className="detail-grid">
                  <Artwork item={detail} locale={locale} />
                  <div className="detail-copy">
                    <div className="card-category">{detail.category[locale]}{badge(detail)}</div>
                    <h1 id="detail-title" tabIndex={-1} data-long={detail.name[locale].length > 12 || undefined}>{detail.name[locale]}</h1>
                    <p>{detail.description[locale]}</p>
                    {isDevelopment(detail) ? <>
                      <span className="development-status">{ui.development}</span>
                      <p className="detail-meta">{ui.developmentInfo}</p>
                      {webAction(detail)}
                    </> : <>
                      <div className="detail-meta">v{detail.version} · {displayDownloadSize(detail)} {detailInstalled ? `· ${ui.installed}` : ""}</div>
                      <div className="card-actions">{action(detail, "detail-action")}{detailUpdate && action(detailUpdate, undefined, true)}
                        {!inStore && <Button variant="ghost" size="sm" label={t.remove} isDisabled={Boolean(operations[detail.id])} onClick={() => confirmRemoval(detail)} />}</div>
                    </>}
                  </div>
                </div>
                {!isDevelopment(detail) && <RatingsSection key={detail.id} appId={detail.id} locale={locale}
                  onSignIn={() => void openExternal("account")} onChange={loadSummaries} />}
              </section> : <>
                <div className="page-heading">
                  <div><h1 id="page-title" tabIndex={-1}>{inStore ? t.store : t.library}</h1>
                    <p>{inStore ? (kaya.platform === "win32" ? t.openInfo : ui.nativeTrial) : t.libraryLead}</p></div>
                  {inStore && <TabList size="sm" role="tablist" value={filter} onChange={(value) => setFilter(value as Filter)} aria-label={ui.filters}>
                    <Tab value="all" label={ui.all} panelId="catalog-panel" /><Tab value="agent" label={ui.agents} panelId="catalog-panel" /><Tab value="app" label={ui.apps} panelId="catalog-panel" />
                  </TabList>}
                </div>
                {featured && <section id="hero" className="hero" aria-labelledby="featured-name">
                  <Artwork item={featured} locale={locale} featured />
                  <div className="hero-copy">
                    <p className="feature-label">{ui.featured}</p>
                    <h2 id="featured-name" data-long={featured.name[locale].length > 12 || undefined}>{featured.name[locale]}</h2>
                    <p className="feature-lead">{featured.id === "vibetest" ? t.heroLead : featured.category[locale]}</p>
                    <p className="feature-description">{featured.description[locale]}</p>
                    <div className="hero-actions">{action(featured, "hero-action")}
                      <Button id="hero-detail" variant="secondary" size="sm" label={t.details} onClick={() => showDetail(featured, "hero")}><span className="button-content">{t.details}<Icon name="arrow" /></span></Button></div>
                  </div>
                </section>}
                <div id="catalog-panel" role={inStore ? "tabpanel" : undefined} aria-label={inStore ? t.store : t.installed}>
                  {showAvailable && <section aria-labelledby="catalog-heading" className="catalog">
                  <div className="section-heading"><h2 id="catalog-heading">{inStore ? t.available : t.installed}</h2>
                    <div className="section-actions"><span>{t.count(matching.length)}</span>
                      {previews.length > 0 && !query && <Button variant="ghost" size="sm" label={ui.projects} onClick={() => document.getElementById("development-heading")?.focus()} />}
                    </div>
                  </div>
                  {matching.length ? <div className="cards">{matching.map(card)}</div> : <div className="empty">
                    <Icon name={inStore ? "search" : "library"} />
                    <h3>{loading && inStore ? t.loading : t[emptyKey]}</h3>
                    {(!loading || !inStore) && <p>{t[`${emptyKey}Info`]}</p>}
                    {emptyKey === "emptyLibrary" && <Button size="sm" label={t.toStore} onClick={() => navigate("store")} />}
                    {emptyKey === "emptySearch" && <Button size="sm" label={ui.reset} variant="secondary" onClick={() => { setFilter("all"); setQuery(""); }} />}
                    {emptyKey === "emptyStore" && !loading && <Button size="sm" label={t.refresh} variant="secondary" onClick={() => void refresh()} />}
                  </div>}
                  </section>}
                  {previews.length > 0 && <section className="catalog development-catalog" aria-labelledby="development-heading">
                    <div className="section-heading"><h2 id="development-heading" tabIndex={-1}>{ui.projects}</h2><span>{ui.projectCount(allPreviews.length)}</span></div>
                    <div className="cards">{previews.map(card)}</div>
                    {allPreviews.length > 4 && !query && <Button className="show-more" variant="ghost" size="sm" label={allProjects ? ui.showLess : ui.showAll(allPreviews.length)} onClick={() => setAllProjects(!allProjects)} />}
                  </section>}
                </div>
              </>}
            </div>
          </main>
        </div>
      </div>
      <Onboarding locale={locale} open={tour} onClose={() => setTour(false)} />
      <UpdateDialog update={appUpdate} locale={locale} onClose={nextUpdate}
        onUpdate={(update) => void acceptUpdate(update)} onLater={(update) => void postponeUpdate(update)} />
      <Dialog isOpen={Boolean(remove)} onOpenChange={(open) => { if (!open) setRemove(undefined); }} width={420}>
        {remove && <><DialogHeader title={t.confirm(remove.name[locale])} />
          <div className="confirm-copy"><p>{remove.id === "voiceme" ? t.voiceRemoveInfo : remove.id === "vibepdf" ? t.fileRemoveInfo : t.confirmInfo}</p>
            {remove.id === "voiceme" && <label><input type="checkbox" checked={deleteVoice} onChange={event => setDeleteVoice(event.target.checked)} /> {t.deleteVoice}</label>}
            <div className="card-actions">
            <Button variant="secondary" label={t.cancel} onClick={() => setRemove(undefined)} />
            <Button variant="destructive" label={t.remove} onClick={() => { setRemove(undefined); void run("remove", remove, undefined, deleteVoice); }} />
          </div></div></>}
      </Dialog>
    </div>
  </Theme>;
}

createRoot(document.getElementById("root")!).render(<App />);

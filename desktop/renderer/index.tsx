import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowLeft, ArrowUpRight, Compass, Cpu, Download, Ellipsis, Gauge, Globe, HardDrive, LayoutGrid, LifeBuoy, Moon, Play,
  RefreshCw, Search, Settings as SettingsIcon, Sparkles, Star, Sun, Trash2, UserRound, WifiOff, Zap,
} from "lucide-react";
import "../kx-ui/tokens.css";
import "../kx-ui/base.css";
import "../kx-ui/components.css";
import "../kx-ui/fx.css";
import "./store.css";
import { Badge, Button, Dialog, IconButton, Kbd, Menu, ProgressBar, ProgressRing, SegmentedTabs, Skeleton, Tooltip, TooltipProvider, trackPointer } from "../kx-ui/components";
import { AgentCover, AgentEmblem, PrismeLogo, accentStyle, identity } from "../kx-ui/fx/identity";
import { AgentRibbon, DecryptedText, Reveal, SplitTitle, burstFrom, flyPixels } from "../kx-ui/fx/motion-fx";
import { Intro, introDue } from "../kx-ui/fx/Intro";
import { KLoader, KMark } from "../kx-ui/fx/KMark";
import { getPrefs, isDark, reducedMotion, setPrefs, useEffectsLevel, usePrefs } from "../kx-ui/prefs";
import { spring } from "../kx-ui/motion";
import { prismPointer } from "../kx-ui/three/pointer";
import { changeScene } from "../ui/motion.js";
import { mountWaveform } from "../ui/waveform.js";
import { aiKind, catalogMatches, downloadSize, isDevelopment, isNewer, storeBranding, type AppUpdate, type CatalogItem, type Command, type DesktopUpdate, type Filter, type Locale, type RatingSummary, type StoreAccess, type StoreListing, type View } from "./catalog";
import { developmentProjects } from "./development-projects";
import { dictionary } from "./copy";
import { Settings, accessLabel, type SettingsTab } from "./Settings";
import { Onboarding, onboardingSeen } from "./Onboarding";
import { Help } from "./Help";
import { OwnRatingsPanel, RatingLine, RatingsSection, ratingCopy } from "./Ratings";
import { ProvidersPanel, UsagePanel, aiBadges, budgetAlert, useGoogleUsage, usePaidProvider } from "./AiPanels";
import { UpdateDialog, updateCopy } from "./UpdateDialog";

const PrismScene = lazy(() => import("../kx-ui/three/PrismScene"));
const MeshBackdrop = lazy(() => import("../kx-ui/fx/MeshBackdrop"));

const labels = {
  fr: {
    featured: "À la une",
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
    ribbon: "Les agents du studio", ribbonLead: "Survolez un agent pour le découvrir.",
    light: "Passer en thème clair", dark: "Passer en thème sombre", shortcuts: "Raccourcis", more: "Plus d’options",
    details: "Voir la fiche", version: "Version", download: "Téléchargement", ai: "Intelligence artificielle", rating: "Note",
    noRating: "Pas encore notée", labStatus: "En développement", labLead: "Les prochains logiciels du studio, en préparation.",
    greeting: (hour: number) => hour < 6 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir",
    discoverLead: "Des agents IA et des logiciels pensés pour faire le travail, installés en un clic.",
  },
  en: {
    featured: "Featured",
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
    ribbon: "The studio’s agents", ribbonLead: "Hover an agent to discover it.",
    light: "Switch to light theme", dark: "Switch to dark theme", shortcuts: "Shortcuts", more: "More options",
    details: "View details", version: "Version", download: "Download", ai: "Artificial intelligence", rating: "Rating",
    noRating: "Not rated yet", labStatus: "In development", labLead: "The studio’s next software, in the making.",
    greeting: (hour: number) => hour < 6 ? "Good night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening",
    discoverLead: "AI agents and software built to do the work, installed in one click.",
  },
};

type Operation = { command: Command; progress?: number };
type OfferedUpdate = AppUpdate & { open?: boolean };
type Notice = { message: string; error?: boolean; action?: { label: string; run: () => void } };
const updateCheckMs = 4 * 60 * 60_000;
const webProjects = new Set(["nomadrent", "gmailvibe"]);
const { kaya } = window;
const aiIcons = { free: Sparkles, usage: Gauge, local: Cpu };

function localeFromDevice(): Locale {
  const saved = localStorage.getItem("locale");
  return saved === "en" || saved === "fr" ? saved : navigator.language.startsWith("fr") ? "fr" : "en";
}

/** The Electron window follows the chosen theme (title bar buttons, window background). */
function syncNativeTheme() {
  void kaya.action("theme", getPrefs().theme).catch(() => {});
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
  const [intro, setIntro] = useState(introDue);
  const [tour, setTour] = useState(() => !onboardingSeen());
  const [allProjects, setAllProjects] = useState(false);
  const [usage, reloadUsage] = useGoogleUsage();
  const [provider, setProvider] = usePaidProvider();
  const budgetWarned = useRef(false);
  const [summaries, setSummaries] = useState<Record<string, RatingSummary>>({});
  const [appUpdate, setAppUpdate] = useState<OfferedUpdate>();
  const [dark, setDark] = useState(isDark);
  const updateQueue = useRef<OfferedUpdate[]>([]);
  const loadSummaries = () => void kaya.action("ratings", "summaries").then((value) => setSummaries(value.summaries)).catch(() => {});
  useEffect(loadSummaries, []);
  const active = useRef(new Set<string>());
  const refreshing = useRef(false);
  const main = useRef<HTMLElement>(null);
  const origin = useRef<{ anchor: string; scroll: number } | undefined>(undefined);
  const clearCoverName = useRef<() => void>(() => {});
  const effects = useEffectsLevel();
  const prefs = usePrefs();
  const t = dictionary[locale];
  const ui = labels[locale];

  useEffect(() => kaya.updateStatus(setUpdate), []);
  useEffect(() => {
    syncNativeTheme();
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => setDark(isDark());
    scheme.addEventListener("change", follow);
    return () => scheme.removeEventListener("change", follow);
  }, []);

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
    setNotice({ message: code === "VIDEO_RUNTIME_INVALID" ? t.videoRuntimeInvalid : t.videoStartFailed, error: true });
  }), [t]);

  function setLanguage(language: Locale) {
    setLocale(language);
    setNotice(undefined);
    localStorage.setItem("locale", language);
  }
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  /** Bascule clair / sombre: a circular reveal from the toggle (View Transitions), then Electron follows. */
  function toggleTheme(event: MouseEvent<HTMLElement>) {
    const next = isDark() ? "light" : "dark";
    const apply = () => {
      flushSync(() => {
        setPrefs({ theme: next });
        setDark(next === "dark");
      });
      syncNativeTheme();
    };
    if (!document.startViewTransition || reducedMotion() || document.hidden) return apply();
    const root = document.documentElement;
    const box = event.currentTarget.getBoundingClientRect();
    root.style.setProperty("--kx-reveal-x", `${box.left + box.width / 2}px`);
    root.style.setProperty("--kx-reveal-y", `${box.top + box.height / 2}px`);
    root.dataset.themeSwitch = "";
    const transition = document.startViewTransition(apply);
    transition.finished.catch(() => {}).finally(() => delete root.dataset.themeSwitch);
  }

  function scene(apply: () => void, direction: "back" | "forward", before?: Element | null, after?: () => Element | null) {
    if (!main.current) return apply();
    clearCoverName.current();
    const name = "application-cover";
    const motion = !reducedMotion() && !document.hidden;
    if (before instanceof HTMLElement && motion) before.style.viewTransitionName = name;
    let next: Element | null | undefined;
    const clean = () => {
      if (before instanceof HTMLElement) before.style.removeProperty("view-transition-name");
      if (next instanceof HTMLElement) next.style.removeProperty("view-transition-name");
    };
    clearCoverName.current = clean;
    window.setTimeout(() => {
      if (clearCoverName.current === clean) clean();
    }, 460);
    changeScene(main.current, () => {
      flushSync(apply);
      next = after?.();
      if (next instanceof HTMLElement && motion) next.style.viewTransitionName = name;
      if (before instanceof HTMLElement && before !== next) before.style.removeProperty("view-transition-name");
    }, direction, 340);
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
      if (remove || tour) return;
      if (event.key === "Escape" && selected) { event.preventDefault(); closeDetail(); }
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (selected) closeDetail(true);
        else document.getElementById("search")?.focus();
      }
      if (modifier && event.key === ",") { event.preventDefault(); navigate("settings"); }
      if (modifier && ["1", "2", "3", "4"].includes(event.key)) {
        event.preventDefault();
        navigate((["store", "library", "settings", "help"] as const)[Number(event.key) - 1]);
      }
      if (event.key === "F5") { event.preventDefault(); void refresh(); }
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
        if (trigger?.isConnected) {
          burstFrom(trigger);
          flyPixels(trigger, document.querySelector("#library-tab .nav-icon"));
        }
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
      const code = String(error).match(/\b(ACCOUNT_REQUIRED|SUBSCRIPTION_REQUIRED|VIDEO_ACCOUNT_REQUIRED|API_KEY_REQUIRED|SIGN_IN_REQUIRED|EMAIL_NOT_VERIFIED|TRIAL_RESERVED|ACCESS_UNAVAILABLE|ENGINE_UPDATE_REQUIRED|VOICEME_INSTALL_FAILED|VOICEME_CLOSE_FIRST|APP_CLOSE_FIRST|VIDEO_DOWNLOAD_FAILED|VIDEO_RUNTIME_INVALID|VIDEO_START_FAILED|UNSUPPORTED_PLATFORM|APP_BUSY)\b/)?.[0];
      const errors: Record<string, string> = {
        ACCOUNT_REQUIRED: t.accountRequired, SUBSCRIPTION_REQUIRED: t.subscriptionRequired,
        VIDEO_ACCOUNT_REQUIRED: t.videoAccountRequired,
        API_KEY_REQUIRED: t.keyRequired, SIGN_IN_REQUIRED: t.verifyEmail, EMAIL_NOT_VERIFIED: t.verifyEmail, TRIAL_RESERVED: t.trialReserved,
        ACCESS_UNAVAILABLE: t.accessUnavailable, ENGINE_UPDATE_REQUIRED: t.incompatible,
        VOICEME_INSTALL_FAILED: t.voiceMeInstallFailed, VOICEME_CLOSE_FIRST: t.voiceMeCloseFirst, APP_CLOSE_FIRST: t.appCloseFirst(item.name[locale]),
        VIDEO_DOWNLOAD_FAILED: t.videoRetry, VIDEO_RUNTIME_INVALID: t.videoRuntimeInvalid, VIDEO_START_FAILED: t.videoStartFailed,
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

  function action(item: CatalogItem, id?: string, updating = false, size: "sm" | "md" | "lg" = "sm") {
    const installed = library.find((entry) => entry.id === item.id);
    const operation = operations[item.id];
    const open = installed && !updating && (view === "library" || !isNewer(item.version, installed.version) || offline);
    const label = open ? t.open : installed ? t.update : t.install;
    const verifying = operation?.command === "open" && operation.progress !== undefined && operation.progress < 100;
    const shown = verifying ? `${t.videoVerifying} · ${operation.progress} %`
      : operation?.command === "open" ? t.opening : operation?.command === "remove" ? ui.removing
      : operation ? `${t.busy} ${operation.progress ?? 0}%` : label;
    const icon = operation ? <ProgressRing value={operation.command === "install" ? operation.progress : undefined} size={16} />
      : open ? <Play /> : <Download />;
    return <div className="action">
      <Button id={id} variant={open || updating ? "primary" : "prisme"} size={size} data-control={updating ? "update" : "primary"} icon={icon}
        disabled={Boolean(operation || (!open && offline))} data-busy={operation ? "" : undefined}
        onClick={(event) => void run(open ? "open" : "install", item, event.currentTarget)}>{shown}</Button>
      {operation?.command === "install" && <ProgressBar label={`${t.busy} ${item.name[locale]}`} value={operation.progress ?? 0} />}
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
  const updatesAvailable = library.filter((item) => catalog.some((entry) => entry.id === item.id && isNewer(entry.version, item.version))).length;
  const ribbonItems = [...catalog, ...developmentProjects.filter((item) => !publishedIds.has(item.id))]
    .map((item) => ({ id: item.id, name: item.name[locale], hint: item.category[locale] }));
  const hour = new Date().getHours();

  const navButton = (key: View, icon: ReactNode, name: string, badge?: number) => {
    const current = view === key && !detail;
    return <Tooltip content={name} side="right">
      <button id={key + "-tab"} type="button" className="nav-button" aria-current={current ? "page" : undefined} aria-label={name}
        onClick={() => navigate(key)}>
        {current && <motion.span layoutId="nav-pill" className="nav-pill" transition={spring.smooth} />}
        <span className="nav-icon">{icon}</span><span className="nav-text">{name}</span>
        {badge ? <span className="nav-badge kx-num" aria-hidden="true">{badge}</span> : null}
      </button>
    </Tooltip>;
  };
  const webAction = (item: StoreListing) => webProjects.has(item.id)
    ? <><Badge tone="success" className="web-status"><Globe />{ui.onWeb}</Badge><Button size="sm" variant="secondary" iconAfter={<ArrowUpRight />}
        onClick={() => void kaya.action("project", item.id, locale).catch(() => setNotice({ message: t.failed, error: true }))}>{ui.openWeb}</Button></>
    : null;
  const badge = (item: StoreListing) => {
    const kind = isDevelopment(item) ? null : aiKind(item);
    if (!kind) return null;
    const Icon = aiIcons[kind];
    return <Badge tone={kind === "free" ? "success" : kind === "usage" ? "warning" : "info"} className="ai-badge"><Icon />{aiBadges[locale][kind]}</Badge>;
  };
  const card = (item: StoreListing, index: number): ReactNode => {
    const anchor = `card-${item.id}`;
    const development = isDevelopment(item);
    const update = !development && !inStore && catalog.find((entry) => entry.id === item.id && isNewer(entry.version, item.version));
    const installedCopy = !development && library.find((entry) => entry.id === item.id);
    const newVersion = installedCopy && catalog.some((entry) => entry.id === item.id && isNewer(entry.version, installedCopy.version));
    return <motion.article layout="position" id={anchor} className="app-card" data-app={item.id} data-agent={item.id}
      data-development={development || undefined} key={item.id} style={accentStyle(item.id)} onPointerMove={trackPointer}
      initial={reducedMotion() ? false : { opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring.smooth, delay: Math.min(index, 8) * .035 }}>
      <AgentCover id={item.id} size={64}>
        {installedCopy && inStore && <Badge tone="primary" className="cover-chip">{ui.installed}</Badge>}
        {development && <span className="cover-chip lab-chip"><DecryptedText text={ui.labStatus} /></span>}
      </AgentCover>
      <div className="card-body">
        <div className="card-category"><span className="kx-label">{item.category[locale]}</span>{newVersion && <span className="update-badge">{updateCopy[locale].badge}</span>}</div>
        <h3><button type="button" className="card-title" data-control="title" onClick={() => showDetail(item, anchor)}>{item.name[locale]}<ArrowUpRight aria-hidden="true" /></button></h3>
        <p className="card-description">{item.description[locale]}</p>
        <div className="card-meta">
          {badge(item)}
          {!development && <RatingLine summary={summaries[item.id]} locale={locale} />}
          {inStore && !development && downloadSize(item, locale) >= 1_000_000_000 &&
            <span className="card-download-size"><HardDrive />{t.downloadSize(displayDownloadSize(item))}</span>}
        </div>
        {development ? <div className="card-actions">{webAction(item) ?? <span className="development-status">{ui.development}</span>}</div> : <div className="card-actions">
          {action(item)}
          {update && action(update, undefined, true)}
          {!inStore && <Menu trigger={<IconButton label={ui.more} size="sm" tooltip={false}><Ellipsis /></IconButton>} items={[
            { label: ui.details, icon: <ArrowUpRight />, onSelect: () => showDetail(item, anchor) },
            "separator",
            { label: t.remove, icon: <Trash2 />, danger: true, disabled: Boolean(operations[item.id]), onSelect: () => confirmRemoval(item) },
          ]} />}
        </div>}
      </div>
    </motion.article>;
  };

  function heroPointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - .5;
    const y = (event.clientY - box.top) / box.height - .5;
    prismPointer.x = x * 2;
    prismPointer.y = y * 2;
    if (event.pointerType !== "mouse" || reducedMotion()) return;
    event.currentTarget.style.setProperty("--art-x", `${x * 12}px`);
    event.currentTarget.style.setProperty("--art-y", `${y * 8}px`);
  }

  const featuredIdentity = featured ? identity(featured.id) : null;
  const hero = featured && featuredIdentity && <div className="hero-stage" data-agent={featured.id} style={accentStyle(featured.id)}>
    <div className="hero-backdrop" aria-hidden="true">
      {/* The WebGL layers wait for the intro to end: it covers them, and they would cost it frames. */}
      {effects !== "eco" && !intro && <Suspense fallback={null}>
        <MeshBackdrop colors={dark ? ["#08090f", featuredIdentity.b, "#4c5cff", "#12c6ee", "#0c0e16"] : ["#f7f5f0", featuredIdentity.a, "#9aa4ff", "#8ef0d0", "#fbfaf7"]}
          speed={effects === "high" ? .22 : 0} />
      </Suspense>}
    </div>
    <div className="hero-3d" aria-hidden="true">
      {effects === "high" && !intro && <Suspense fallback={<KLoader size={72} className="hero-loader" />}><PrismScene accent={[featuredIdentity.a, featuredIdentity.b]} running={!reducedMotion()} /></Suspense>}
      {effects !== "high" && <div className="hero-3d-fallback"><PrismeLogo size={220} animated={effects === "balanced"} /></div>}
    </div>
    <section id="hero" className="hero" aria-labelledby="featured-name">
      <div className="hero-copy">
        <Badge tone="accent" className="feature-label"><Star />{ui.featured}</Badge>
        <SplitTitle id="featured-name" text={featured.name[locale]} className="kx-display-hero hero-title" />
        <p className="feature-lead">{featured.id === "vibetest" ? t.heroLead : featured.category[locale]}</p>
        <p className="feature-description">{featured.description[locale]}</p>
        <div className="hero-actions">{action(featured, "hero-action", false, "lg")}
          <Button id="hero-detail" variant="secondary" size="lg" iconAfter={<ArrowUpRight />} onClick={() => showDetail(featured, "hero")}>{t.details}</Button></div>
        <div className="hero-meta">{badge(featured)}<RatingLine summary={summaries[featured.id]} locale={locale} /></div>
      </div>
      <HeroCover id={featured.id} onPointerMove={heroPointer} />
    </section>
  </div>;

  const accessText = accessLabel(access, locale);
  // Motion follows Windows' setting, or the stricter choice made in Réglages > Apparence.
  return <MotionConfig reducedMotion={prefs.motion === "reduced" ? "always" : "user"}><TooltipProvider>
    <div className="desktop" data-platform={kaya.platform}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="kx-brand-logo"><PrismeLogo size={30} animated /></span>
          <span className="wordmark">kaya<b>X</b>studio</span>
        </div>
        <nav aria-label={ui.navigation} className="nav">
          {navButton("store", <Compass />, t.store)}
          {navButton("library", <LayoutGrid />, t.library, updatesAvailable || undefined)}
        </nav>
        {library.length > 0 && <section className="sidebar-shortcuts" aria-labelledby="shortcuts-heading">
          <h2 id="shortcuts-heading" className="kx-label">{ui.shortcuts}</h2>
          {library.slice(0, 4).map((item) => <Tooltip key={item.id} content={`${t.open} ${item.name[locale]}`} side="right">
            <button type="button" className="shortcut" data-agent={item.id} aria-label={`${t.open} ${item.name[locale]}`}
              disabled={Boolean(operations[item.id])} onClick={(event) => void run("open", item, event.currentTarget)}>
              <AgentEmblem id={item.id} size={28} state={operations[item.id] ? "busy" : "idle"} /><span className="nav-text">{item.name[locale]}</span>
            </button>
          </Tooltip>)}
        </section>}
        <div className="sidebar-bottom">
          {navButton("settings", <SettingsIcon />, t.settings)}
          {navButton("help", <LifeBuoy />, t.help)}
          <Tooltip content={t.account} side="right">
            <button type="button" className="nav-button" aria-label={t.account} onClick={() => void openExternal("account")}>
              <span className="nav-icon"><UserRound /></span><span className="nav-text">{ui.account}</span>
            </button>
          </Tooltip>
          {accessText && <button type="button" className="trial-card" data-state={access?.status} onClick={() => openSettings("subscription")}>
            <ProgressRing value={access?.status === "trial" ? access.daysLeft / 3 * 100 : 0} size={28} />
            <span className="nav-text">{accessText}</span>
          </button>}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="search-wrap">
            <Search aria-hidden="true" />
            <input id="search" type="search" className="kx-input search-input" aria-label={t.search} placeholder={t.search}
              value={query} autoComplete="off" spellCheck={false} onChange={(event) => {
                setQuery(event.target.value);
                if (selected) closeDetail(true);
              }} />
            <Kbd>{kaya.platform === "darwin" ? "⌘ K" : "Ctrl K"}</Kbd>
          </div>
          <div className="topbar-controls">
            <Tooltip content={offline ? t.offline : t.refresh}>
              <Button id="refresh" className="sync-button" size="sm" variant="ghost" aria-label={t.refresh} disabled={loading} onClick={() => void refresh()}
                icon={offline ? <WifiOff /> : <span className="online-dot" data-offline={offline} />}
                iconAfter={loading ? <KMark size={18} variant="loader" className="sync-k" /> : <RefreshCw />}>
                <span className="sync-text">{loading ? t.loading : offline ? t.offline : ui.connection}</span>
              </Button>
            </Tooltip>
            <IconButton label={dark ? ui.light : ui.dark} onClick={toggleTheme} className="theme-toggle">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={dark ? "moon" : "sun"} className="theme-icon" initial={{ rotate: -90, scale: .4, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: .4, opacity: 0 }} transition={spring.snappy}>
                  {dark ? <Moon /> : <Sun />}
                </motion.span>
              </AnimatePresence>
            </IconButton>
            <div className="languages" role="group" aria-label="Langue / Language">{(["fr", "en"] as const).map((language) =>
              <button key={language} id={language} type="button" aria-pressed={locale === language} onClick={() => setLanguage(language)}>
                {locale === language && <motion.span layoutId="language-pill" className="language-pill" transition={spring.snappy} />}
                <span>{language.toUpperCase()}</span>
              </button>)}</div>
          </div>
        </header>
        <main ref={main} id="main" className="main-scroll">
          <div className="scene">
            <AnimatePresence initial={false}>
              {update.status !== "idle" && <motion.div key="update" className="notice update-notice" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                <span role="status">{update.status === "ready" ? ui.updateReady(update.version) :
                  update.status === "downloading" ? ui.updateDownloading(update.version) : ui.updateInstalling}</span>
                {update.status === "ready" && <Button size="sm" variant="primary" onClick={() => void installUpdate()}>{ui.updateRestart}</Button>}
              </motion.div>}
              {notice && <motion.div key={notice.message} id="notice" role={notice.error ? "alert" : "status"} className="notice" data-error={Boolean(notice.error)}
                initial={{ opacity: 0, y: -10, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={spring.smooth}>
                <span>{notice.message}</span>{notice.action && <Button size="sm" variant="secondary" onClick={() => { const action = notice.action!; setNotice(undefined); action.run(); }}>{notice.action.label}</Button>}
              </motion.div>}
            </AnimatePresence>
            {view === "settings" ? <Settings locale={locale} tab={settingsTab} access={access} onTab={setSettingsTab}
              onLanguage={setLanguage} onRefresh={loadAccess} onTour={() => setTour(true)} onAccount={() => void openExternal("account")}
              onTerms={() => void openExternal("legal")} onTheme={(theme) => { setPrefs({ theme }); setDark(isDark()); syncNativeTheme(); }} panels={{
                providers: <ProvidersPanel locale={locale} usage={usage} reloadUsage={reloadUsage} provider={provider} setProvider={setProvider}
                  onAccount={() => void openExternal("account")} onKey={() => void openExternal("key")} onProviderSite={() => void openExternal("provider-site")} />,
                reviews: <OwnRatingsPanel locale={locale} onSignIn={() => void openExternal("account")} />,
                usage: <UsagePanel locale={locale} usage={usage} reloadUsage={reloadUsage} provider={provider} setProvider={setProvider} />,
              }} />
            : view === "help" ? <Help locale={locale} onTour={() => setTour(true)} onKey={() => void openExternal("key")} onSite={() => void openExternal("site")} />
            : detail ? <section id="detail" className="detail" aria-labelledby="detail-title" data-agent={detail.id} style={accentStyle(detail.id)}>
              <Button variant="ghost" size="sm" className="back" icon={<ArrowLeft />} onClick={() => closeDetail()}>{ui.back}</Button>
              <div className="detail-hero">
                <div className="detail-backdrop" aria-hidden="true">{effects !== "eco" && <Suspense fallback={null}>
                  <MeshBackdrop colors={dark ? ["#0c0e16", identity(detail.id).a, identity(detail.id).b, "#11131d"] : ["#fbfaf7", identity(detail.id).a, identity(detail.id).b, "#ffffff"]}
                    speed={effects === "high" ? .12 : 0} />
                </Suspense>}</div>
                <AgentCover id={detail.id} size={132} className="detail-cover" />
                <div className="detail-copy">
                  <div className="card-category"><span className="kx-label">{detail.category[locale]}</span>{badge(detail)}</div>
                  <h1 id="detail-title" className="kx-display" tabIndex={-1}>{detail.name[locale]}</h1>
                  <p className="detail-description">{detail.description[locale]}</p>
                  {isDevelopment(detail) ? <>
                    <div className="detail-lab"><span className="development-status">{ui.development}</span><p className="detail-meta">{ui.developmentInfo}</p></div>
                    <div className="card-actions">{webAction(detail)}</div>
                  </> : <>
                    <div className="card-actions">{action(detail, "detail-action", false, "lg")}{detailUpdate && action(detailUpdate, undefined, true, "lg")}
                      {!inStore && <Button variant="ghost" size="lg" icon={<Trash2 />} disabled={Boolean(operations[detail.id])} onClick={() => confirmRemoval(detail)}>{t.remove}</Button>}</div>
                  </>}
                </div>
              </div>
              {!isDevelopment(detail) && <dl className="detail-facts">
                <Reveal index={0} className="fact"><dt><Zap />{ui.version}</dt><dd className="kx-num">v{detail.version}{detailInstalled ? <Badge tone="primary">{ui.installed}</Badge> : null}</dd></Reveal>
                <Reveal index={1} className="fact"><dt><HardDrive />{ui.download}</dt><dd className="kx-num">{displayDownloadSize(detail)}</dd></Reveal>
                <Reveal index={2} className="fact"><dt><Sparkles />{ui.ai}</dt><dd>{badge(detail) ?? "—"}</dd></Reveal>
                <Reveal index={3} className="fact"><dt><Star />{ui.rating}</dt><dd>{summaries[detail.id]?.count ? <RatingLine summary={summaries[detail.id]} locale={locale} /> : <span className="kx-subtle">{ui.noRating}</span>}</dd></Reveal>
              </dl>}
              {!isDevelopment(detail) && <RatingsSection key={detail.id} appId={detail.id} locale={locale}
                onSignIn={() => void openExternal("account")} onChange={loadSummaries} />}
            </section> : <>
              <div className="page-heading">
                <div>
                  {inStore && <p className="kx-label page-kicker"><span className="kx-gradient-text">{ui.greeting(hour)}</span></p>}
                  <h1 id="page-title" className="kx-h1" tabIndex={-1}>{inStore ? t.store : t.library}</h1>
                  <p className="page-lead">{inStore ? (kaya.platform === "win32" ? t.openInfo : ui.nativeTrial) : t.libraryLead}</p>
                </div>
                {inStore && <SegmentedTabs label={ui.filters} panelId="catalog-panel" value={filter} onChange={(value) => setFilter(value)} items={[
                  { value: "all" as Filter, label: ui.all }, { value: "agent" as Filter, label: ui.agents }, { value: "app" as Filter, label: ui.apps },
                ]} />}
              </div>
              {hero}
              {inStore && !query && filter === "all" && ribbonItems.length > 0 && <section className="ribbon-section" aria-labelledby="ribbon-heading">
                <div className="section-heading compact"><h2 id="ribbon-heading" className="kx-h3">{ui.ribbon}</h2><span>{ui.ribbonLead}</span></div>
                <AgentRibbon label={ui.ribbon} items={ribbonItems} onSelect={(id) => {
                  const item = catalog.find((entry) => entry.id === id) ?? developmentProjects.find((entry) => entry.id === id);
                  if (item) showDetail(item, `card-${id}`);
                }} />
              </section>}
              <div id="catalog-panel" role={inStore ? "tabpanel" : undefined} aria-label={inStore ? t.store : t.installed}>
                {showAvailable && <section aria-labelledby="catalog-heading" className="catalog">
                  <div className="section-heading"><h2 id="catalog-heading" className="kx-h2">{inStore ? t.available : t.installed}</h2>
                    <div className="section-actions"><span className="kx-num">{t.count(matching.length)}</span>
                      {previews.length > 0 && !query && <Button variant="ghost" size="sm" onClick={() => document.getElementById("development-heading")?.focus()}>{ui.projects}</Button>}
                    </div>
                  </div>
                  {loading && inStore && !matching.length ? <div className="catalog-loading">
                    <KLoader size={64} label={t.loading} />
                    <div className="cards" aria-hidden="true">{[0, 1, 2].map((index) => <Skeleton key={index} className="card-skeleton" />)}</div>
                  </div>
                  : matching.length ? <div className="cards">{matching.map(card)}</div> : <motion.div className="empty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                    <div className="empty-emblems" aria-hidden="true">{["vibetest", "voiceme", "vibepdf"].map((id, index) =>
                      <motion.span key={id} animate={reducedMotion() ? undefined : { y: [0, -6, 0] }} transition={{ duration: 3.2, repeat: Infinity, delay: index * .4, ease: "easeInOut" }}>
                        <AgentEmblem id={id} size={44} state="sleep" /></motion.span>)}</div>
                    <h3 className="kx-h3">{loading && inStore ? t.loading : t[emptyKey]}</h3>
                    {(!loading || !inStore) && <p>{t[`${emptyKey}Info`]}</p>}
                    {emptyKey === "emptyLibrary" && <Button variant="primary" icon={<Compass />} onClick={() => navigate("store")}>{t.toStore}</Button>}
                    {emptyKey === "emptySearch" && <Button variant="secondary" onClick={() => { setFilter("all"); setQuery(""); }}>{ui.reset}</Button>}
                    {emptyKey === "emptyStore" && !loading && <Button variant="secondary" icon={<RefreshCw />} onClick={() => void refresh()}>{t.refresh}</Button>}
                  </motion.div>}
                </section>}
                {previews.length > 0 && <section className="catalog development-catalog" aria-labelledby="development-heading">
                  <div className="section-heading"><div><h2 id="development-heading" className="kx-h2" tabIndex={-1}>{ui.projects}</h2><p className="section-lead">{ui.labLead}</p></div><span className="kx-num">{ui.projectCount(allPreviews.length)}</span></div>
                  <div className="cards">{previews.map(card)}</div>
                  {allPreviews.length > 4 && !query && <Button className="show-more" variant="soft" size="sm" onClick={() => setAllProjects(!allProjects)}>{allProjects ? ui.showLess : ui.showAll(allPreviews.length)}</Button>}
                </section>}
              </div>
            </>}
          </div>
        </main>
      </div>
      {intro && <Intro locale={locale} target={() => document.querySelector(".kx-brand-logo")} onDone={() => setIntro(false)} />}
      <Onboarding locale={locale} open={tour && !intro} onClose={() => setTour(false)} />
      <UpdateDialog update={appUpdate} locale={locale} onClose={nextUpdate}
        onUpdate={(update) => void acceptUpdate(update)} onLater={(update) => void postponeUpdate(update)} />
      <Dialog isOpen={Boolean(remove)} onClose={() => setRemove(undefined)} width={440} role="alertdialog"
        title={remove ? t.confirm(remove.name[locale]) : undefined}>
        {remove && <div className="confirm-copy" data-agent={remove.id}>
          <div className="confirm-lead"><AgentEmblem id={remove.id} size={44} /><p>{remove.id === "voiceme" ? t.voiceRemoveInfo : remove.id === "vibepdf" ? t.fileRemoveInfo : t.confirmInfo}</p></div>
          {remove.id === "voiceme" && <label className="check"><input type="checkbox" checked={deleteVoice} onChange={event => setDeleteVoice(event.target.checked)} /> <span>{t.deleteVoice}</span></label>}
          <div className="kx-dialog-actions">
            <Button variant="secondary" onClick={() => setRemove(undefined)}>{t.cancel}</Button>
            <Button variant="danger" icon={<Trash2 />} onClick={() => { setRemove(undefined); void run("remove", remove, undefined, deleteVoice); }}>{t.remove}</Button>
          </div>
        </div>}
      </Dialog>
    </div>
  </TooltipProvider></MotionConfig>;
}

/** The hero's art area: transparent over the 3D scene, it carries TestMe's live waveform and the pointer parallax. */
function HeroCover({ id, onPointerMove }: { id: string; onPointerMove: (event: PointerEvent<HTMLDivElement>) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) return mountWaveform(canvas.current);
  }, [id]);
  return <div className="cover hero-cover" aria-hidden="true" onPointerMove={onPointerMove} onPointerLeave={(event) => {
    event.currentTarget.style.removeProperty("--art-x");
    event.currentTarget.style.removeProperty("--art-y");
    prismPointer.x = 0;
    prismPointer.y = 0;
  }}>
    {id === "vibetest" && <canvas ref={canvas} id="waveform" />}
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);

"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  Star,
} from "lucide-react";
import { RatingsModeration } from "./RatingsModeration";
import type { managementData } from "@/lib/management/data";
type Data = ReturnType<typeof managementData>;
type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: number;
  acquisitionSource: string;
  newsletterConsent: number;
  createdAt: number;
  trialUsed: number;
  configured: number;
};
type Detail = {
  user: User;
  likes: { app: string; at: number }[];
  reviews: { app: string; quote: string; at: number }[];
  activity: { at: number; kind: string; app: string }[];
  labels: Record<string, string>;
};
const number = (n: number | null | undefined) =>
  n == null ? "Non disponible" : new Intl.NumberFormat("fr-FR").format(n);
const date = (at: number) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(at);
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.now());
const sourceNames: Record<string, string> = {
  instagram: "Instagram",
  internet: "Internet",
  youtube: "YouTube",
  friends: "Amis",
  other: "Autre",
};
function Card({
  title,
  value,
  caption,
  previous,
}: {
  title: string;
  value: number | null | undefined;
  caption: string;
  previous?: number;
}) {
  const change =
    previous && value != null
      ? Math.round(((value - previous) / previous) * 100)
      : null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight">
        {number(value)}
      </p>
      <p className="mt-3 text-xs text-slate-500">{caption}</p>
      {change !== null && (
        <p
          className={`mt-2 flex items-center gap-1 text-xs font-semibold ${change >= 0 ? "text-emerald-700" : "text-amber-700"}`}
        >
          {change >= 0 ? (
            <ArrowUpRight size={14} />
          ) : (
            <ArrowDownRight size={14} />
          )}{" "}
          {change > 0 ? "+" : ""}
          {change} % par rapport à la période précédente
        </p>
      )}
    </div>
  );
}
function Ranking({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; count: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? (
        <div className="mt-6 space-y-5">
          {rows.slice(0, 10).map((row) => (
            <div key={row.label}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="break-all">{row.label}</span>
                <strong>{number(row.count)}</strong>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100">
                <div
                  className="h-1.5 rounded-full bg-[#5665e9]"
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-6 text-sm text-slate-500">
          Aucune donnée mesurée sur cette période.
        </p>
      )}
    </section>
  );
}
export function ManagementDashboard({
  authenticated,
}: {
  authenticated: boolean;
}) {
  const [signedIn, setSignedIn] = useState(authenticated),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [loginBusy, setLoginBusy] = useState(false),
    [error, setError] = useState("");
  const [view, setView] = useState("overview"),
    [preset, setPreset] = useState("30"),
    [from, setFrom] = useState(() =>
      new Date(Date.parse(today()) - 29 * 86400000).toISOString().slice(0, 10),
    ),
    [to, setTo] = useState(today),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [userId, setUserId] = useState(""),
    [data, setData] = useState<Data | null>(null),
    [loading, setLoading] = useState(false),
    [refresh, setRefresh] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const query = new URLSearchParams({
          view,
          from,
          to,
          search,
          page: String(page),
          userId,
        });
        const response = await fetch(`/api/management/data?${query}`, {
          cache: "no-store",
          signal,
        });
        if (response.status === 401) {
          setSignedIn(false);
          setData(null);
          return;
        }
        if (!response.ok)
          throw new Error(
            response.status === 400
              ? "Choisissez une période valide, limitée à un an et sans date future."
              : "Les données sont momentanément indisponibles. Réessayez.",
          );
        setData(await response.json());
      } catch (e) {
        if (!signal.aborted) {
          setData(null);
          setError(e instanceof Error ? e.message : "Chargement impossible.");
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [view, from, to, search, page, userId],
  );
  useEffect(() => {
    if (!signedIn) return;
    const control = new AbortController();
    const timer = setTimeout(() => void load(control.signal), search ? 250 : 0);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [signedIn, load, refresh, search]);
  useEffect(() => {
    if (!userId || !data?.detail || (data.detail as Detail).user.id !== userId)
      return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserId("");
      if (e.key === "Tab" && dialog) {
        const elements = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button, a[href], input, select, textarea, [tabindex="0"]',
          ),
        );
        const first = elements[0],
          last = elements.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [userId, data?.detail]);
  async function signIn(e: FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    setError("");
    try {
      const r = await fetch("/api/management/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe: false }),
      });
      if (!r.ok)
        throw new Error(
          r.status === 429
            ? "Trop de tentatives. Attendez une minute."
            : "Identifiant ou mot de passe incorrect.",
        );
      setPassword("");
      setSignedIn(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connexion impossible.");
    } finally {
      setLoginBusy(false);
    }
  }
  async function signOut() {
    const r = await fetch("/api/management/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (r.ok) {
      setSignedIn(false);
      setData(null);
      setUserId("");
    } else setError("Déconnexion impossible. Réessayez.");
  }
  function choose(value: string) {
    setPreset(value);
    if (value !== "custom") {
      setTo(today());
      setFrom(
        new Date(Date.parse(today()) - (Number(value) - 1) * 86400000)
          .toISOString()
          .slice(0, 10),
      );
    }
  }
  if (!signedIn)
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <form
          onSubmit={signIn}
          className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/40"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <LockKeyhole size={23} />
          </div>
          <p className="mt-7 text-xs font-semibold uppercase tracking-widest text-indigo-600">
            kayaXstudio · Management
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            Votre espace privé.
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">
            Consultez l’activité du studio et de vos Labs.
          </p>
          <label
            className="mt-7 block text-sm font-medium"
            htmlFor="admin-email"
          >
            Identifiant
          </label>
          <input
            id="admin-email"
            autoComplete="username"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-indigo-500"
          />
          <label
            className="mt-5 block text-sm font-medium"
            htmlFor="admin-password"
          >
            Mot de passe
          </label>
          <input
            id="admin-password"
            autoComplete="current-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-indigo-500"
          />
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            disabled={loginBusy}
            className="mt-6 w-full rounded-xl bg-[#5665e9] px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {loginBusy ? "Connexion…" : "Accéder au tableau de bord"}
          </button>
          <p className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-400">
            <ShieldCheck size={14} /> Accès réservé à l’administrateur
          </p>
        </form>
      </main>
    );
  const userList = data?.users as {
      total: number;
      page: number;
      entries: User[];
    } | null,
    detail =
      data?.detail && (data.detail as Detail).user.id === userId
        ? (data.detail as Detail)
        : null;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-b border-slate-200 bg-white p-5 md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-b-0 md:border-r">
        <p className="px-3 py-4 text-xl font-semibold tracking-tight">
          kaya<span className="text-indigo-600">X</span>studio
        </p>
        <p className="px-3 text-[10px] font-bold uppercase tracking-[.2em] text-slate-400">
          Management privé
        </p>
        <nav
          aria-label="Administration"
          className="mt-8 flex flex-wrap gap-2 md:flex-col"
        >
          {[
            { id: "overview", label: "Vue d’ensemble", Icon: LayoutDashboard },
            { id: "users", label: "Utilisateurs", Icon: Users },
            { id: "labs", label: "Labs", Icon: FlaskConical },
            { id: "ratings", label: "Avis", Icon: Star },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => {
                setView(id);
                setUserId("");
                setPage(1);
              }}
              aria-current={view === id ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium ${view === id ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </nav>
        <button
          onClick={() => void signOut()}
          className="mt-5 flex items-center gap-3 px-3 py-3 text-sm text-slate-500 md:mt-auto"
        >
          <LogOut size={17} />
          Déconnexion
        </button>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-9 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Votre studio, en chiffres</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              {view === "overview"
                ? "Vue d’ensemble"
                : view === "users"
                  ? "Utilisateurs"
                  : view === "ratings"
                    ? "Avis des apps"
                    : "L’activité de vos Labs"}
            </h1>
          </div>
          <button
            onClick={() => setRefresh((n) => n + 1)}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Actualiser
          </button>
        </header>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <CalendarDays size={17} className="text-slate-400" />
          <select
            aria-label="Période"
            value={preset}
            onChange={(e) => choose(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
          >
            {[
              ["1", "Aujourd’hui"],
              ["7", "7 derniers jours"],
              ["30", "30 derniers jours"],
              ["90", "90 derniers jours"],
              ["custom", "Dates personnalisées"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {preset === "custom" && (
            <>
              <input
                aria-label="Date de début"
                type="date"
                max={to}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <span className="text-xs text-slate-400">au</span>
              <input
                aria-label="Date de fin"
                type="date"
                min={from}
                max={today()}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </>
          )}
          <span className="text-xs text-slate-500">Heure de Paris</span>
        </div>
        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {loading && !data && (
          <p className="mt-12 text-slate-500">Chargement des données…</p>
        )}
        {data && (
          <>
            <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-xs leading-5 text-indigo-900">
              Suivi des visites depuis le {date(data.trackingStartedAt)}.{" "}
              {!data.complete &&
                "La période comprend des jours non mesurés : les chiffres sont partiels. "}
              Les visiteurs sont estimés par navigateur ; ils ne correspondent
              pas à des personnes identifiées.
              {data.unavailable.length > 0 &&
                ` Sources indisponibles : ${data.unavailable.join(", ")}.`}
            </div>
            {view === "overview" && (
              <>
                <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card
                    title="Visiteurs"
                    value={data.visitors}
                    caption="Navigateurs distincts sur la période"
                    previous={data.comparison?.visitors}
                  />
                  <Card
                    title="Visites"
                    value={data.visits}
                    caption="Nouvelle visite après 30 minutes d’absence"
                  />
                  <Card
                    title="Pages vues"
                    value={data.views}
                    caption="Sur la période sélectionnée"
                    previous={data.comparison?.views}
                  />
                  <Card
                    title="Comptes"
                    value={data.accounts?.total}
                    caption={`${number(data.accounts?.new)} nouveaux sur la période`}
                  />
                </div>
                <section className="mt-6 rounded-2xl border border-indigo-100 bg-white p-6">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Activity size={18} className="text-indigo-600" />
                    Ce qu’il faut retenir
                  </h2>
                  <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
                    {data.insights.map((text) => (
                      <li key={text}>• {text}</li>
                    ))}
                  </ul>
                </section>
                <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="font-semibold">Évolution des pages vues</h2>
                  {data.trend.length ? (
                    <>
                      <div className="mt-6 flex h-40 items-end gap-1 overflow-x-auto">
                        {data.trend.map((r) => (
                          <div
                            key={r.day}
                            className="group flex h-full min-w-[12px] flex-1 items-end"
                            title={`${r.day} : ${r.count} vues`}
                          >
                            <div
                              className="w-full rounded-t bg-[#5665e9]"
                              style={{
                                height: `${Math.max(2, (r.count / Math.max(...data.trend.map((d) => d.count))) * 100)}%`,
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 flex justify-between text-xs text-slate-400">
                        <span>{data.trend[0]?.day || data.dates.from}</span>
                        <span>{data.dates.to}</span>
                      </div>
                      <details className="mt-4 text-xs text-slate-500">
                        <summary className="cursor-pointer">
                          Lire les valeurs du graphique
                        </summary>
                        <div className="mt-3 flex flex-wrap gap-4">
                          {data.trend.map((r) => (
                            <span key={r.day}>
                              {r.day} : {r.count}
                            </span>
                          ))}
                        </div>
                      </details>
                    </>
                  ) : (
                    <p className="mt-6 text-sm text-slate-500">
                      Aucune visite mesurée sur cette période.
                    </p>
                  )}
                </section>
                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                  <Ranking
                    title="Pages les plus consultées"
                    rows={data.pages}
                  />
                  <Ranking
                    title="Provenance des pages vues"
                    rows={data.sources}
                  />
                  <Ranking title="Appareils · pages vues" rows={data.devices} />
                  <Ranking
                    title="Comment les inscrits nous ont connus · total"
                    rows={(
                      (data.accounts?.acquisition || []) as {
                        label: string;
                        count: number;
                      }[]
                    ).map((r) => ({
                      ...r,
                      label: sourceNames[r.label] || r.label,
                    }))}
                  />
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <Card
                    title="Emails validés"
                    value={data.accounts?.verified}
                    caption="État actuel des comptes"
                  />
                  <Card
                    title="IA configurée"
                    value={data.accounts?.configured}
                    caption="Comptes ayant enregistré une clé"
                  />
                  <Card
                    title="Newsletter"
                    value={data.accounts?.newsletter}
                    caption="Abonnements actuellement acceptés"
                  />
                </div>
              </>
            )}
            {view === "users" && (
              <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h2 className="font-semibold">
                    {number(userList?.total)} compte
                    {userList?.total === 1 ? "" : "s"}
                  </h2>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                    <Search size={16} className="text-slate-400" />
                    <input
                      aria-label="Rechercher un compte"
                      placeholder="Prénom ou email"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      className="min-w-0 text-sm outline-none"
                    />
                  </label>
                </div>
                <p className="mt-3 text-xs text-slate-400">
                  Liste de tous les comptes. La période filtre l’activité dans
                  leur fiche.
                </p>
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b text-xs text-slate-400">
                      <tr>
                        {[
                          "Utilisateur",
                          "Inscription",
                          "Email",
                          "IA",
                          "Newsletter",
                        ].map((h) => (
                          <th key={h} className="px-3 py-3 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {userList?.entries.map((u) => (
                        <tr key={u.id} className="border-b border-slate-100">
                          <td className="px-3 py-4">
                            <button
                              onClick={() => setUserId(u.id)}
                              className="text-left font-semibold text-indigo-700 hover:underline"
                            >
                              {u.name}
                            </button>
                            <p className="mt-1 text-xs text-slate-500">
                              {u.email}
                            </p>
                          </td>
                          <td className="px-3 py-4 whitespace-nowrap">
                            {date(u.createdAt)}
                          </td>
                          <td className="px-3 py-4">
                            {u.emailVerified ? "Validé" : "En attente"}
                          </td>
                          <td className="px-3 py-4">
                            {u.configured ? "Configurée" : "À configurer"}
                          </td>
                          <td className="px-3 py-4">
                            {u.newsletterConsent ? "Oui" : "Non"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!userList?.entries.length && (
                    <p className="py-8 text-sm text-slate-500">
                      {data.unavailable.includes("Comptes")
                        ? "Source des comptes indisponible."
                        : "Aucun compte trouvé."}
                    </p>
                  )}
                </div>
                {userList && userList.total > 20 && (
                  <div className="mt-5 flex items-center justify-end gap-4 text-sm">
                    <button
                      aria-label="Page précédente"
                      disabled={page === 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="disabled:opacity-30"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <span>Page {page}</span>
                    <button
                      aria-label="Page suivante"
                      disabled={page * 20 >= userList.total}
                      onClick={() => setPage((p) => p + 1)}
                      className="disabled:opacity-30"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                )}
              </section>
            )}
            {view === "ratings" && <RatingsModeration />}
            {view === "labs" && (
              <>
                <div className="mt-7 grid gap-4 sm:grid-cols-3">
                  <Card
                    title="Pages Labs vues"
                    value={data.labsVisits}
                    caption="Pages d’accueil Labs, français et anglais"
                  />
                  <Card
                    title="Sessions connectées"
                    value={data.labs.reduce((n, l) => n + l.connected, 0)}
                    caption="Connexions effectives sur la période"
                  />
                  <Card
                    title="Quotas atteints"
                    value={data.labs.reduce((n, l) => n + l.quotas, 0)}
                    caption="Blocages enregistrés sur la période"
                  />
                </div>
                <p className="mt-6 text-sm text-slate-500">
                  Les étapes représentent des volumes distincts, pas un parcours
                  attribué à chaque visiteur. Likes et avis indiquent les totaux
                  actuels.
                </p>
                <div className="mt-5 grid gap-5 lg:grid-cols-2">
                  {data.labs.map((l) => (
                    <section
                      key={l.app}
                      className="rounded-2xl border border-slate-200 bg-white p-6"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-lg font-semibold">{l.app}</h2>
                        <span
                          className={`rounded-full px-3 py-1 text-[10px] font-semibold ${l.available ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                        >
                          {l.available ? "Bêta ouverte" : "En développement"}
                        </span>
                      </div>
                      <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 text-sm">
                        {(
                          (l.available
                            ? [
                                ["Ouvertures", l.openings],
                                ["Démarrages autorisés", l.authorized],
                                ["Sessions connectées", l.connected],
                                ["Sessions terminées", l.ended],
                                ["Bilans produits", l.reports],
                                ["Erreurs", l.errors],
                                ["Quotas atteints", l.quotas],
                                ["Compte / IA requis", l.accessBlocked],
                              ]
                            : []) as (string | number | null)[][]
                        )
                          .concat([
                            ["Consultations des avis", l.reviewsOpened],
                            ["Likes · total", l.likes],
                            ["Avis · total", l.reviews],
                          ])
                          .map(([label, value]) => (
                            <div key={String(label)}>
                              <p className="text-xs text-slate-500">{label}</p>
                              <p className="mt-1 font-semibold">
                                {number(value as number | null)}
                              </p>
                            </div>
                          ))}
                      </div>
                      {!l.available && (
                        <p className="mt-5 text-xs leading-5 text-slate-400">
                          Tests indisponibles : aucun usage d’application n’est
                          attribué à ce projet.
                        </p>
                      )}
                      {l.app === "GmailVibe" && (
                        <p className="mt-4 text-xs text-slate-400">
                          GmailVibe ne produit pas de bilan d’entretien.
                        </p>
                      )}
                    </section>
                  ))}
                </div>
              </>
            )}
            <p className="mt-8 text-xs leading-5 text-slate-400">
              Données stockées sur votre VPS. Activité détaillée conservée 90
              jours ; audience anonyme 12 mois. Les données antérieures au début
              du suivi restent non mesurées.
            </p>
          </>
        )}
      </main>
      {userId && detail && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          onClick={() => setUserId("")}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-detail-title"
            className="h-full w-full max-w-xl overflow-y-auto bg-white p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              autoFocus
              aria-label="Fermer la fiche"
              onClick={() => setUserId("")}
              className="float-right rounded-full bg-slate-100 p-2"
            >
              <X size={18} />
            </button>
            <h2 id="user-detail-title" className="mt-5 text-2xl font-semibold">
              {detail.user.name}
            </h2>
            <p className="mt-2 text-sm text-slate-500">{detail.user.email}</p>
            <dl className="mt-6 grid grid-cols-2 gap-5 text-sm">
              {[
                ["Inscription", date(detail.user.createdAt)],
                [
                  "Provenance",
                  sourceNames[detail.user.acquisitionSource] ||
                    detail.user.acquisitionSource,
                ],
                ["Email", detail.user.emailVerified ? "Validé" : "En attente"],
                ["IA", detail.user.configured ? "Configurée" : "À configurer"],
                ["Newsletter", detail.user.newsletterConsent ? "Oui" : "Non"],
                [
                  "Essai sans clé",
                  detail.user.trialUsed
                    ? "Consommé"
                    : "Non marqué comme consommé",
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-400">{label}</dt>
                  <dd className="mt-1 font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-9 font-semibold">Likes actuels</h3>
            <p className="mt-3 text-sm text-slate-500">
              {detail.likes.map((l) => l.app).join(", ") || "Aucun like."}
            </p>
            <h3 className="mt-8 font-semibold">Avis publiés</h3>
            {detail.reviews.length ? (
              detail.reviews.map((r, i) => (
                <blockquote
                  key={i}
                  className="mt-3 rounded-xl bg-slate-50 p-4 text-sm leading-6"
                >
                  <p className="mb-2 text-xs font-semibold text-indigo-700">
                    {r.app} · {date(r.at)}
                  </p>
                  {r.quote}
                </blockquote>
              ))
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                Aucun avis lié à ce compte.
              </p>
            )}
            <h3 className="mt-8 font-semibold">Activité sur la période</h3>
            {detail.activity.length ? (
              <ul className="mt-4 space-y-4">
                {detail.activity.map((a, i) => (
                  <li
                    key={i}
                    className="border-l-2 border-indigo-100 pl-4 text-sm"
                  >
                    <p>
                      {detail.labels[a.kind] || a.kind}
                      {a.app && ` · ${a.app}`}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {new Intl.DateTimeFormat("fr-FR", {
                        timeZone: "Europe/Paris",
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(a.at)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                Aucune activité enregistrée sur cette période.
              </p>
            )}
            <p className="mt-8 text-xs leading-5 text-slate-400">
              Cette fiche ne contient aucun historique nominatif de navigation
              ni contenu privé des applications.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

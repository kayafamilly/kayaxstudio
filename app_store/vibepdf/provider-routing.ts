import "server-only";
import { createHash } from "node:crypto";
export const HYDROGEN = "gemini-4-hydrogen";
export const FLASH_LITE = "gemini-3.5-flash-lite";
const reasoningModels = [HYDROGEN, "gemini-3.8-flash", "gemini-3.6-flash", FLASH_LITE];
const modelAliases = new Map([
  ["gemini-3.7-flash", "gemini-3.8-flash"],
  ["gemini-3.5-flash", "gemini-3.6-flash"],
]);

export function vibepdfModels(fastLayout = false, configured = process.env.VIBEPDF_MODELS || "") {
  const overrides = configured.split(",").map(value => value.trim())
    .filter(value => /^gemini-[a-z0-9.-]+$/.test(value))
    .map(model => modelAliases.get(model) ?? model);
  if (overrides.length) return [...new Set(overrides)].slice(0, 4);
  return fastLayout ? [FLASH_LITE, ...reasoningModels.filter(model => model !== FLASH_LITE)] : reasoningModels;
}

export function vibepdfStudioKeys() {
  return [...new Set([process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_Fallback, process.env.GEMINI_API_KEY_Fallback2]
    .flatMap(key => key?.trim() ? [key.trim()] : []))];
}

type Route = { model: string; keyIndex: number };
type Cooldown = { until: number; status: number; failures: number; failedAt: number };
type State = {
  credentials: string[];
  preferredKeys: Map<string, { keyIndex: number; until: number }>;
  cooling: Map<string, Cooldown>;
};
const routeId = (route: Route) => `${route.model}:${route.keyIndex}`;
const credentialRoute = (state: State, route: Route) => `${state.credentials[route.keyIndex]}:${route.model}`;

export function geminiFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const status = Number((error as { status?: number })?.status)
    || (/timeout|timed out|aborted/i.test(message) ? 504 : /fetch failed|network error|ECONNRESET/i.test(message) ? 502 : 0);
  const credentialRejected = status === 401 || /API_KEY_INVALID|API key not valid|API key.*expired|API_KEY_SERVICE_BLOCKED/i.test(message);
  let retryAfterMs: number | undefined;
  if (status === 429 || status === 503) {
    try {
      const payload = JSON.parse(message);
      const details = payload.error?.details;
      const delay = Array.isArray(details)
        ? details.find(detail => detail?.["@type"] === "type.googleapis.com/google.rpc.RetryInfo")?.retryDelay
        : undefined;
      if (typeof delay === "string" && /^\d+(?:\.\d+)?s$/.test(delay)) {
        retryAfterMs = Math.min(3_600_000, Math.ceil(Number(delay.slice(0, -1)) * 1000));
      }
    } catch { /* The SDK also returns errors without a structured body. */ }
  }
  return { status, credentialRejected, retryAfterMs };
}

/** Test a different model before trying another key for a stalled model. */
export function deferAlternateKey(routes: Route[], model: string, start: number) {
  const index = routes.findIndex((route, index) => index >= start && route.model === model);
  if (index >= 0 && routes.slice(index + 1).some(route => route.model !== model)) {
    routes.push(...routes.splice(index, 1));
  }
}

export function preferFastFallback(routes: Route[], start: number) {
  const fast = routes.slice(start).filter(route => route.model === FLASH_LITE);
  if (!fast.length) return;
  const others = routes.slice(start).filter(route => route.model !== FLASH_LITE);
  routes.splice(start, fast.length + others.length, ...fast, ...others);
}

/** Explicit provider failures follow the key/model. Client timeouts depend
 * on the workload, so a long document cannot disable a short chat call. */
export class ProviderRouting {
  private readonly groups = new Map<string, State>();
  private readonly sharedCooling = new Map<string, Cooldown>();
  private readonly credentialCooling = new Map<string, Cooldown>();
  constructor(private readonly now = () => Date.now()) {}
  clear() {
    this.groups.clear();
    this.sharedCooling.clear();
    this.credentialCooling.clear();
  }
  order(keys: string[], models: string[], workload = "agent") {
    const id = createHash("sha256").update(JSON.stringify([keys, models, workload])).digest("hex");
    const credentials=keys.map(key=>createHash("sha256").update(key).digest("hex"));
    let state = this.groups.get(id);
    if (!state) {
      if (this.groups.size >= 128) this.groups.delete(this.groups.keys().next().value!);
      state = { credentials, preferredKeys: new Map(), cooling: new Map() }; this.groups.set(id, state);
    }
    const now = this.now();
    // A successful fallback never displaces a higher-priority model once it recovers.
    const routes = models.flatMap(model => {
      const preferred = state.preferredKeys.get(model);
      const indices = keys.map((_, keyIndex) => keyIndex);
      if (preferred && preferred.until > now) {
        indices.splice(preferred.keyIndex, 1);
        indices.unshift(preferred.keyIndex);
      }
      return indices.map(keyIndex => ({ model, keyIndex }));
    });
    const cooling = (route: Route) => this.blocked(state, route, now);
    return {
      id,
      routes: routes.filter(route => !cooling(route)),
      deferred: routes.filter(route => cooling(route)),
      blockedByQuota: routes.length > 0 && routes.every(route => [402, 429].includes(cooling(route) || 0)),
      blockedByCredentials: keys.length > 0 && credentials.every(key => {
        const cooldown = this.credentialCooling.get(key);
        return cooldown?.status === 401 && cooldown.until > now;
      }),
    };
  }
  private blocked(state: State, route: Route, now: number) {
    const scope = [
      this.credentialCooling.get(state.credentials[route.keyIndex]),
      this.sharedCooling.get(credentialRoute(state, route)),
      state.cooling.get(routeId(route)),
    ];
    return scope.find(cooldown => cooldown && cooldown.until > now)?.status;
  }
  allows(id: string, route: Route) {
    const state = this.groups.get(id);
    return !state || !this.blocked(state, route, this.now());
  }
  succeeded(id: string, route: Route) {
    const state = this.groups.get(id);
    if (state) {
      state.preferredKeys.set(route.model, { keyIndex: route.keyIndex, until: this.now() + 300_000 });
      state.cooling.delete(routeId(route));
      const key = credentialRoute(state, route);
      if ((this.sharedCooling.get(key)?.status ?? 0) >= 500) this.sharedCooling.delete(key);
    }
  }
  failed(id: string, route: Route, status: number, retryAfterMs = 0) {
    if (![401, 402, 403, 404, 408, 429, 500, 502, 503, 504].includes(status)) return;
    const state = this.groups.get(id);
    if (!state) return;
    const credentialFailure = status === 401 || status === 402;
    const workloadFailure = status === 408 || status === 504;
    const cache = credentialFailure ? this.credentialCooling : workloadFailure ? state.cooling : this.sharedCooling;
    const key = credentialFailure ? state.credentials[route.keyIndex] : workloadFailure ? routeId(route) : credentialRoute(state, route);
    const now = this.now();
    const previous = cache.get(key);
    const failures = previous?.status === status && now - previous.failedAt < 180_000 ? previous.failures + 1 : 1;
    const base = status <= 404 ? 300_000 : status === 429 ? 60_000
      : status === 503 ? Math.min(90_000, 15_000 * 2 ** Math.min(failures - 1, 3)) : 30_000;
    if (!cache.has(key) && cache.size >= 4096) cache.delete(cache.keys().next().value!);
    cache.set(key, { until: now + (retryAfterMs ? Math.max(1_000, retryAfterMs) : base), status, failures, failedAt: now });
    if (state.preferredKeys.get(route.model)?.keyIndex === route.keyIndex) state.preferredKeys.delete(route.model);
  }
}

export const providerRouting = new ProviderRouting();

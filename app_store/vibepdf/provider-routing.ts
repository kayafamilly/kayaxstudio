import "server-only";
import { createHash } from "node:crypto";
// 3.7 now routes to 3.8: repeating that alias is not an independent fallback.
export const VIBEPDF_DEFAULT_MODELS=["gemini-3.6-flash","gemini-3.8-flash","gemini-3.5-flash-lite"];

type Route = { model: string; keyIndex: number };
type State = { credentials:string[]; preferred?: Route & { until: number }; cooling: Map<string, { until: number; quota: boolean }> };
const routeId = (route: Route) => `${route.model}:${route.keyIndex}`;

/** Preferences are pool-specific. Quotas follow the exact credential/model
 * across workloads, reordered keys and model lists; never another credential. */
export class ProviderRouting {
  private readonly groups = new Map<string, State>();
  private readonly quotaCooling = new Map<string,number>();
  constructor(private readonly now = Date.now) {}
  clear() { this.groups.clear();this.quotaCooling.clear(); }
  order(keys: string[], models: string[], workload = "agent") {
    const id = createHash("sha256").update(JSON.stringify([keys, models, workload])).digest("hex");
    const credentials=keys.map(key=>createHash("sha256").update(key).digest("hex"));
    let state = this.groups.get(id);
    if (!state) {
      if (this.groups.size >= 128) this.groups.delete(this.groups.keys().next().value!);
      state = { credentials,cooling: new Map() }; this.groups.set(id, state);
    }
    const now = this.now();
    for(const [key,until]of this.quotaCooling)if(until<=now)this.quotaCooling.delete(key);
    for (const [key, value] of state.cooling) if (value.until <= now) state.cooling.delete(key);
    const routes = models.flatMap(model => keys.map((_, keyIndex) => ({ model, keyIndex })));
    // Preserve model/key fallback order, but reuse the successful model and key first.
    if (state.preferred && state.preferred.until > now) {
      const preferred = state.preferred;
      routes.sort((a, b) => Number(b.model === preferred.model) - Number(a.model === preferred.model)
        || (a.model === preferred.model ? Number(b.keyIndex === preferred.keyIndex) - Number(a.keyIndex === preferred.keyIndex) : 0));
    }
    const quota=(route:Route)=>this.quotaCooling.has(`${credentials[route.keyIndex]}:${route.model}`)||Boolean(state.cooling.get(routeId(route))?.quota);
    return { id, routes: routes.filter(route => !state.cooling.has(routeId(route))&&!quota(route)), blockedByQuota: routes.length>0&&routes.every(quota) };
  }
  succeeded(id: string, route: Route) {
    const state = this.groups.get(id);
    if (state) { state.preferred = { ...route, until: this.now() + 300_000 }; state.cooling.delete(routeId(route)); }
  }
  failed(id: string, route: Route, status: number) {
    if (![429, 503, 504].includes(status)) return;
    const state = this.groups.get(id);
    if (!state) return;
    if(status===429){if(this.quotaCooling.size>=4096)this.quotaCooling.delete(this.quotaCooling.keys().next().value!);this.quotaCooling.set(`${state.credentials[route.keyIndex]}:${route.model}`,this.now()+60_000);}
    state.cooling.set(routeId(route), { until: this.now() + (status === 429 ? 60_000 : 15_000), quota: status === 429 });
    if (state.preferred && routeId(state.preferred) === routeId(route)) state.preferred = undefined;
  }
}

export const providerRouting = new ProviderRouting();

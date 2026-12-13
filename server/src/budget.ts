// Global budget for Open-Meteo requests (cache misses), shared by all users.
//
// Why: the free Open-Meteo API allows about 600 calls a minute, 5,000 an hour
// and 10,000 a day, and all users of this server fetch through Cloudflare's
// IPs. A per-IP limit does not help (hosts like ChatGPT share IPs, and
// Cloudflare's rate-limit binding only counts approximately per location), so
// the server counts what it sends upstream in one place, a Durable Object,
// and stops fetching new data when a window is used up. Cached data is still
// served. This keeps the server inside Open-Meteo's terms and gives callers a
// clear error instead of a ban; it cannot stop one person from using up the
// day's budget, which would need sign-in.

import { DurableObject } from "cloudflare:workers";

/** Open-Meteo counts a location with more than 10 variables as several calls. */
export const unitsFor = (locations: number, variables: number, days: number) =>
  locations * Math.ceil(variables / 10) * Math.ceil(days / 14);

export interface Limits { minute: number; hour: number; day: number }

/** Half of Open-Meteo's free limits: the egress IPs are shared with others. */
export const DEFAULT_LIMITS: Limits = { minute: 300, hour: 2500, day: 5000 };

/** "minute,hour,day" -> Limits; anything invalid falls back to the defaults. */
export function parseLimits(s: string | undefined): Limits {
  const n = (s ?? "").split(",").map((x) => Number(x.trim()));
  return n.length === 3 && n.every((x) => Number.isInteger(x) && x > 0)
    ? { minute: n[0], hour: n[1], day: n[2] } : DEFAULT_LIMITS;
}

const WINDOWS = [
  ["minute", 60_000],
  ["hour", 3_600_000],
  ["day", 86_400_000],
] as const;

export interface Decision { ok: boolean; retryAfterS: number; used: Record<keyof Limits, number> }

/** Fixed-window counters; state is a plain map so it can live in DO storage. */
export function decide(state: Map<string, number>, units: number, now: number,
  limits: Limits = DEFAULT_LIMITS): Decision {
  const used = {} as Record<keyof Limits, number>;
  let retryAfterS = 0;
  for (const [name, ms] of WINDOWS) {
    const key = `${name}:${Math.floor(now / ms)}`;
    const count = state.get(key) ?? 0;
    used[name] = count;
    if (count + units > limits[name]) {
      retryAfterS = Math.max(retryAfterS, Math.ceil((ms - (now % ms)) / 1000));
    }
  }
  if (retryAfterS > 0) return { ok: false, retryAfterS, used };
  for (const [name, ms] of WINDOWS) {
    const key = `${name}:${Math.floor(now / ms)}`;
    state.set(key, (state.get(key) ?? 0) + units);
    used[name] += units;
  }
  // drop windows that are over
  for (const key of [...state.keys()]) {
    const [name, idx] = key.split(":");
    const ms = WINDOWS.find(([n]) => n === name)?.[1];
    if (!ms || Number(idx) < Math.floor(now / ms)) state.delete(key);
  }
  return { ok: true, retryAfterS: 0, used };
}

/** One global instance (idFromName("global")); calls are serialized by the runtime. */
export class UpstreamBudget extends DurableObject {
  private state: Map<string, number> | null = null;

  async take(units: number, limits?: Limits): Promise<Decision> {
    if (!this.state) {
      this.state = new Map(Object.entries((await this.ctx.storage.get<Record<string, number>>("w")) ?? {}));
    }
    const d = decide(this.state, units, Date.now(), limits ?? DEFAULT_LIMITS);
    if (d.ok) await this.ctx.storage.put("w", Object.fromEntries(this.state));
    return d;
  }
}

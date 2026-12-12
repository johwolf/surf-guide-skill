// TypeScript port of the analysis in plugin/skills/surf-guide/scripts/forecast.py.
// Both are tested against tests/fixtures/*.json; any difference is a bug.
// Keep function names and order close to the Python file so they can be
// compared side by side.

export const MARINE_VARS = [
  "wave_height", "wave_period", "wave_direction",
  "swell_wave_height", "swell_wave_period", "swell_wave_direction",
  "secondary_swell_wave_height", "secondary_swell_wave_period",
  "secondary_swell_wave_direction",
  "wind_wave_height", "wind_wave_period", "wind_wave_direction",
  "sea_surface_temperature", "sea_level_height_msl",
].join(",");
export const WEATHER_VARS =
  "wind_speed_10m,wind_direction_10m,wind_gusts_10m," +
  "temperature_2m,precipitation,cloud_cover";

export const MAX_DAYS = 7;
const GLASSY_KN = 5;
const LIGHT_KN = 8;
const TIDE_MIN_SWING = 0.05;

const WIND_RANK: Record<string, number> = {
  glassy: 0, offshore: 0, "cross-off": 1, "cross-on": 2, onshore: 3,
};

export const NOTES = [
  "open-water model values, not face height on the peak",
  "tide times from model sea level; they tend to run early (about 15-45 min " +
    "depending on coast), cross-check when the call hinges on the tide; not " +
    "for navigation",
];

type Num = number | null;
type Series = Array<number | null> | undefined | null;
type Hourly = Record<string, unknown[] | undefined>;
export interface ApiResponse { hourly?: Hourly | null }
export interface Spot { name: string; lat: number; lon: number; facing: number | null }

// ---------------------------------------------------------------- helpers

/** Python's % for floats: result has the sign of the divisor. */
const pmod = (a: number, b: number) => ((a % b) + b) % b;

/**
 * Python's round(x, nd): correctly rounded on the exact binary value, with
 * exact ties going to the even neighbour.
 */
export function pyRound(x: number, nd = 0): number {
  if (!Number.isFinite(x)) return x;
  const s = Math.abs(x).toFixed(100);
  const [ip, fp = ""] = s.split(".");
  const rest = fp.slice(nd);
  const tie = rest[0] === "5" && /^0*$/.test(rest.slice(1));
  if (!tie) return Number(x.toFixed(nd));
  const kept = nd > 0 ? fp.slice(0, nd) : "";
  const last = Number(nd > 0 ? kept[nd - 1] : ip[ip.length - 1]);
  const truncated = Number(nd > 0 ? `${ip}.${kept}` : ip);
  const mag = last % 2 === 0 ? truncated : Number((truncated + 10 ** -nd).toFixed(nd));
  return x < 0 ? -mag : mag;
}

const r = (x: Num | undefined, nd = 1): Num =>
  x === null || x === undefined ? null : pyRound(x, nd);

/** Python's built-in sum() over floats (compensated since Python 3.12). */
function pySum(xs: number[]): number {
  let total = 0;
  let c = 0;
  for (const x of xs) {
    const t = total + x;
    c += Math.abs(total) >= Math.abs(x) ? (total - t) + x : (x - t) + total;
    total = t;
  }
  return c !== 0 && Number.isFinite(c) ? total + c : total;
}

/** Python's series[i] with negative indices, None on a missing series/index. */
function at(series: unknown, i: number): Num {
  if (!Array.isArray(series)) return null;
  const j = i < 0 ? i + series.length : i;
  if (j < 0 || j >= series.length) return null;
  const v = series[j];
  return typeof v === "number" ? v : null;
}

export function compass(deg: Num): string {
  if (deg === null) return "?";
  const pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return pts[Math.floor(pmod(deg, 360) / 22.5 + 0.5) % 16];
}

export function windState(fromDeg: Num, facing: Num, speedKn: Num = null): string {
  if (speedKn !== null && speedKn < GLASSY_KN) return "glassy";
  if (facing === null || fromDeg === null) return "?";
  const diff = Math.abs(pmod(fromDeg - (facing + 180) + 180, 360) - 180);
  if (diff <= 45) return "offshore";
  if (diff <= 90) return "cross-off";
  if (diff <= 135) return "cross-on";
  return "onshore";
}

// Times are naive local times from Open-Meteo ("YYYY-MM-DDTHH:MM"); treat them
// as UTC so no time zone ever shifts them.
const parseT = (s: string) =>
  Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10),
    +s.slice(11, 13), +s.slice(14, 16));
const pad = (n: number) => String(n).padStart(2, "0");
function fmt(ms: number): { date: string; hm: string } {
  const d = new Date(Math.floor(ms / 60000) * 60000); // strftime truncates
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

// ------------------------------------------------------------------ tides

interface Extreme { type: "high" | "low"; time: number; height: number }

export function tideExtremes(times: string[], heights: Series): Extreme[] {
  const hs = heights ?? [];
  const n = Math.min(times.length, hs.length);
  const pts: Array<[string, number]> = [];
  for (let i = 0; i < n; i++) {
    const h = hs[i];
    if (typeof h === "number") pts.push([times[i], h]);
  }
  const found: Extreme[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1][1], [t, b] = pts[i], c = pts[i + 1][1];
    let kind: "high" | "low";
    if (b >= a && b > c) kind = "high";
    else if (b <= a && b < c) kind = "low";
    else continue;
    const denom = a - 2 * b + c;
    const off = denom === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
    const height = b - 0.25 * (a - c) * off;
    // timedelta(hours=off) is exact to the microsecond
    const when = parseT(t) + Math.round(off * 3600 * 1e6) / 1000;
    found.push({ type: kind, time: when, height });
  }
  const kept: Extreme[] = [];
  for (const e of found) {
    const last = kept[kept.length - 1];
    if (last && last.type === e.type) {
      const better = e.type === "high" ? e.height > last.height : e.height < last.height;
      if (better) kept[kept.length - 1] = e;
    } else if (last && Math.abs(e.height - last.height) < TIDE_MIN_SWING) {
      continue;
    } else {
      kept.push(e);
    }
  }
  return kept;
}

function tideAt(heights: Series, i: number): [Num, string | null] {
  const h = at(heights, i);
  if (h === null) return [null, null];
  const nxt = at(heights, i + 1);
  const prv = at(heights, i - 1);
  if (nxt !== null) return [h, nxt > h ? "rising" : "falling"];
  if (prv !== null) return [h, h > prv ? "rising" : "falling"];
  return [h, null];
}

// --------------------------------------------------------------- analysis

interface Comp { h: Num; p: Num; d: Num }
export interface Row {
  time: string; wave_h: number; wave_p: Num;
  swell: Comp; swell2: Comp; windsea: Comp;
  wind_kn: number; gust_kn: Num; wind_dir: Num; wind_state: string;
  air_c: Num; rain_mm: number; tide_m: Num; tide_trend: string | null;
}

function buildRows(spot: Spot, m: ApiResponse, w: ApiResponse, hours: [number, number]): Row[] {
  const mh = (m.hourly ?? {}) as Hourly;
  const wh = (w.hourly ?? {}) as Hourly;
  const widx = new Map<string, number>();
  ((wh.time ?? []) as string[]).forEach((t, i) => widx.set(t, i));
  const sea = (mh.sea_level_height_msl ?? []) as Series;
  const rows: Row[] = [];
  const mtimes = (mh.time ?? []) as string[];
  mtimes.forEach((t, i) => {
    const hr = Number(t.slice(11, 13));
    if (!(hours[0] <= hr && hr <= hours[1])) return;
    const j = widx.get(t);
    if (j === undefined) return;
    const g = (k: string) => at(mh[k], i);
    const v = (k: string) => at(wh[k], j);
    let height = g("wave_height");
    if (height === null) height = g("swell_wave_height");
    const ws = v("wind_speed_10m");
    if (height === null || ws === null) return;
    const [tideH, tideTrend] = tideAt(sea, i);
    rows.push({
      time: t,
      wave_h: height, wave_p: g("wave_period"),
      swell: { h: g("swell_wave_height"), p: g("swell_wave_period"), d: g("swell_wave_direction") },
      swell2: { h: g("secondary_swell_wave_height"), p: g("secondary_swell_wave_period"),
        d: g("secondary_swell_wave_direction") },
      windsea: { h: g("wind_wave_height"), p: g("wind_wave_period"), d: g("wind_wave_direction") },
      wind_kn: ws, gust_kn: v("wind_gusts_10m"), wind_dir: v("wind_direction_10m"),
      wind_state: windState(v("wind_direction_10m"), spot.facing, ws),
      air_c: v("temperature_2m"), rain_mm: v("precipitation") || 0,
      tide_m: tideH, tide_trend: tideTrend,
    });
  });
  return rows;
}

function runsOf(rows: Row[]): Row[][] {
  const runs: Row[][] = [];
  let cur: Row[] = [];
  for (const row of rows) {
    if (cur.length && parseT(row.time) - parseT(cur[cur.length - 1].time) !== 3600000) {
      runs.push(cur);
      cur = [];
    }
    cur.push(row);
  }
  if (cur.length) runs.push(cur);
  return runs;
}

const rank = (row: Row) => WIND_RANK[row.wind_state] ?? 9;
const maxBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((b, x) => (f(x) > f(b) ? x : b));
const minBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((b, x) => (f(x) < f(b) ? x : b));

export function windows(dayRows: Row[], facing: Num) {
  const tiers: Array<(row: Row) => boolean> = facing === null
    ? [(row) => row.wind_kn < LIGHT_KN]
    : [(row) => rank(row) <= 1, (row) => rank(row) <= 2];
  tiers.push(() => true);
  let good: Row[] = [];
  for (const ok of tiers) {
    good = dayRows.filter(ok);
    if (good.length) break;
  }
  const runs = runsOf(good);
  const meanWind = (run: Row[]) => pySum(run.map((x) => x.wind_kn)) / run.length;
  runs.sort((a, b) => b.length - a.length || meanWind(a) - meanWind(b));
  const out: Array<Record<string, unknown>> = [];
  for (const run of runs.slice(0, 2)) {
    if (out.length && run.length < 2) continue;
    const winds = run.map((x) => x.wind_kn);
    const states: string[] = [];
    for (const x of run) if (!states.includes(x.wind_state)) states.push(x.wind_state);
    const tides = run.map((x) => x.tide_m).filter((x): x is number => x !== null);
    out.push({
      start: run[0].time.slice(11, 16),
      end: run[run.length - 1].time.slice(11, 16),
      hours: run.length,
      wind_kn: [r(Math.min(...winds), 0), r(Math.max(...winds), 0)],
      wind_states: states,
      wave_m: r(Math.max(...run.map((x) => x.wave_h))),
      tide_m: tides.length ? [r(tides[0], 2), r(tides[tides.length - 1], 2)] : null,
    });
  }
  return out;
}

function summarizeDay(date: string, rows: Row[], facing: Num, tidesAll: Extreme[],
  seaByDay: Map<string, number[]>) {
  const peak = maxBy(rows, (x) => x.wave_h);
  const winds = rows.map((x) => x.wind_kn);
  const airs = rows.map((x) => x.air_c).filter((x): x is number => x !== null);
  const rain = pySum(rows.map((x) => x.rain_mm));
  const lo = minBy(rows, (x) => x.wind_kn);
  const hi = maxBy(rows, (x) => x.wind_kn);
  const dayTides = tidesAll.filter((e) => fmt(e.time).date === date);
  const levels = seaByDay.get(date) ?? [];
  const tideRange = levels.length > 1 ? Math.max(...levels) - Math.min(...levels) : null;
  const comp = (c: Comp) => (c.h === null || c.h < 0.1 ? null : {
    height_m: r(c.h), period_s: r(c.p, 0), dir: compass(c.d),
  });
  return {
    date,
    waves_max_m: r(peak.wave_h),
    at_peak: { swell: comp(peak.swell), secondary_swell: comp(peak.swell2), wind_sea: comp(peak.windsea) },
    wind_kn: [r(Math.min(...winds), 0), r(Math.max(...winds), 0)],
    wind_dir: [compass(lo.wind_dir), compass(hi.wind_dir)],
    air_c: airs.length ? [r(Math.min(...airs), 0), r(Math.max(...airs), 0)] : null,
    rain_mm: r(rain),
    windows: windows(rows, facing),
    tides: dayTides.map((e) => ({ type: e.type, time: fmt(e.time).hm, height_m: r(e.height, 2) })),
    tide_range_m: r(tideRange, 2),
  };
}

export function analyze(spot: Spot, m: ApiResponse, w: ApiResponse, hours: [number, number]) {
  const mh = (m.hourly ?? {}) as Hourly;
  const times = (mh.time ?? []) as string[];
  const sea = (mh.sea_level_height_msl ?? []) as Series;
  const sst = ((mh.sea_surface_temperature ?? []) as unknown[])
    .filter((x): x is number => typeof x === "number");
  const result = {
    name: spot.name, lat: spot.lat, lon: spot.lon, facing: spot.facing,
    facing_compass: spot.facing !== null ? compass(spot.facing) : null,
    water_c: sst.length ? r(pySum(sst) / sst.length) : null,
    has_tide_data: (sea ?? []).some((h) => h !== null && h !== undefined),
    days: [] as Array<ReturnType<typeof summarizeDay>>,
    error: null as string | null,
  };
  if (!times.length) {
    result.error = "no wave data returned; coordinates may sit inland " +
      "or in a sheltered harbour, move them into open water";
    return result;
  }
  const rows = buildRows(spot, m, w, hours);
  if (!rows.length) {
    result.error = "no data in the requested hour range";
    return result;
  }
  const tidesAll = tideExtremes(times, sea);
  const seaByDay = new Map<string, number[]>();
  const hs = sea ?? [];
  for (let i = 0; i < Math.min(times.length, hs.length); i++) {
    const h = hs[i];
    if (typeof h !== "number") continue;
    const d = times[i].slice(0, 10);
    if (!seaByDay.has(d)) seaByDay.set(d, []);
    seaByDay.get(d)!.push(h);
  }
  let i = 0;
  while (i < rows.length) {
    const date = rows[i].time.slice(0, 10);
    const day: Row[] = [];
    while (i < rows.length && rows[i].time.slice(0, 10) === date) day.push(rows[i++]);
    result.days.push(summarizeDay(date, day, spot.facing, tidesAll, seaByDay));
  }
  return result;
}

/** Same shape as `forecast.py --json --compact`. */
export function report(spots: Spot[], marine: ApiResponse[], weather: ApiResponse[],
  hours: [number, number], fetchedAt: string) {
  return {
    units: { wave: "m", wind: "kn", temp: "C", tide: "m (MSL)" },
    source: "Open-Meteo (CC BY 4.0)",
    fetched_at: fetchedAt,
    notes: NOTES,
    spots: spots.map((s, k) => analyze(s, marine[k], weather[k], hours)),
  };
}

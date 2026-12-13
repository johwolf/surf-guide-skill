// MCP Apps view for get_surf_forecast. Shows the forecast data as a spot x day
// grid with details for the selected cell. It displays data only: no ratings
// or recommendations, those stay with the model (see the skill).
//
// Bundled by scripts/build-widget.mjs into one inline HTML document, so it
// needs no external scripts and no CSP exceptions.

import {
  App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";

// ------------------------------------------------------------------ types

type Range = [number | null, number | null];
interface Comp { height_m: number | null; period_s: number | null; dir: string }
interface Window {
  start: string; end: string; hours: number; wind_kn: Range;
  wind_states: string[]; wave_m: number | null; tide_m: Range | null;
}
interface Tide { type: "high" | "low"; time: string; height_m: number | null }
interface Day {
  date: string; waves_max_m: number | null;
  at_peak: { swell: Comp | null; secondary_swell: Comp | null; wind_sea: Comp | null };
  wind_kn: Range; wind_dir: [string, string]; air_c: Range | null; rain_mm: number | null;
  windows: Window[]; tides: Tide[]; tide_range_m: number | null;
}
interface SpotResult {
  name: string; facing: number | null; facing_compass: string | null;
  water_c: number | null; has_tide_data: boolean; days: Day[]; error: string | null;
}
export interface Forecast { source: string; fetched_at: string; notes: string[]; spots: SpotResult[] }

// ------------------------------------------------------------------ text

const TEXT = {
  en: {
    title: "Surf forecast", empty: "Waiting for forecast data…", noData: "no data",
    swell: "Swell", swell2: "2nd swell", windSea: "Wind sea", wind: "Wind",
    window: "Best wind window", windows: "Wind windows", tides: "Tides", air: "Air",
    water: "Water", rain: "Rain", facing: "faces", high: "High", low: "Low",
    tideAt: "tide", modelNote: "Open-water model values, not face height. Model tide times tend to run early.",
    states: { glassy: "glassy", offshore: "offshore", "cross-off": "cross-off", "cross-on": "cross-on", onshore: "onshore", "?": "light/unknown" } as Record<string, string>,
  },
  de: {
    title: "Surf-Vorhersage", empty: "Warte auf Vorhersagedaten…", noData: "keine Daten",
    swell: "Swell", swell2: "2. Swell", windSea: "Windsee", wind: "Wind",
    window: "Bestes Windfenster", windows: "Windfenster", tides: "Gezeiten", air: "Luft",
    water: "Wasser", rain: "Regen", facing: "Ausrichtung", high: "Hoch", low: "Niedrig",
    tideAt: "Pegel", modelNote: "Modellwerte für offenes Wasser, keine Wellenhöhe am Peak. Modell-Gezeiten sind oft etwas zu früh.",
    states: { glassy: "glatt", offshore: "ablandig", "cross-off": "seitl.-ablandig", "cross-on": "seitl.-auflandig", onshore: "auflandig", "?": "schwach/unbekannt" } as Record<string, string>,
  },
};
type Lang = keyof typeof TEXT;

// ------------------------------------------------------------------ state

let data: Forecast | null = null;
let selected = { spot: 0, day: -1 }; // day -1: pick the first spot's first day
let locale = "en";
const t = () => TEXT[(locale.slice(0, 2) as Lang)] ?? TEXT.en;

// ------------------------------------------------------------------ helpers

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string, text?: string | number | null,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = String(text);
  return e;
};
const fmtNum = (x: number) => {
  try { return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(x); } catch { return String(x); }
};
const num = (x: number | null | undefined, unit = "") => (x === null || x === undefined ? "–" : `${fmtNum(x)}${unit}`);
const range = (r: Range | null | undefined, unit = "") =>
  !r ? "–" : r[0] === r[1] ? num(r[0], unit) : `${num(r[0])}–${num(r[1], unit)}`;
const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
const comp = (c: Comp | null) => (c ? `${num(c.height_m, " m")} · ${num(c.period_s, " s")} ${c.dir}` : "–");

function dayLabel(date: string): { wd: string; d: string } {
  const dt = new Date(`${date}T12:00:00Z`);
  try {
    return {
      wd: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(dt),
      d: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(dt),
    };
  } catch {
    return { wd: "", d: date.slice(5) };
  }
}

/** Wind class of a day: the best class in its first window (that is what the window was chosen by). */
const dayState = (d: Day) => d.windows[0]?.wind_states[0] ?? "?";

/** Bar height for wave size, capped at 4 m. */
const barPct = (m: number | null) => (m === null ? 0 : Math.max(6, Math.min(100, (m / 4) * 100)));

// ------------------------------------------------------------------ render

export function render(root: HTMLElement) {
  root.replaceChildren();
  const tx = t();
  if (!data || !data.spots?.length) {
    root.append(el("p", "empty", tx.empty));
    return;
  }
  const spots = data.spots;
  const dates = [...new Set(spots.flatMap((s) => s.days.map((d) => d.date)))].sort();
  if (selected.spot >= spots.length) selected.spot = 0;
  if (selected.day < 0 || selected.day >= dates.length) {
    selected.day = Math.max(0, dates.indexOf(spots[selected.spot].days[0]?.date ?? ""));
  }

  // Grid: spots x days
  const grid = el("div", "grid");
  grid.style.gridTemplateColumns = `minmax(7rem, 1.2fr) repeat(${dates.length}, minmax(4.2rem, 1fr))`;
  grid.setAttribute("role", "grid");
  grid.append(el("div", "corner"));
  for (const date of dates) {
    const { wd, d } = dayLabel(date);
    const h = el("div", "colhead");
    h.append(el("span", "wd", wd), el("span", "dm", d));
    grid.append(h);
  }
  spots.forEach((s, si) => {
    const name = el("div", "rowhead");
    name.append(el("span", "spot", s.name));
    if (s.facing_compass) name.append(el("span", "meta", `${tx.facing} ${s.facing_compass}`));
    grid.append(name);
    dates.forEach((date, di) => {
      const day = s.days.find((d) => d.date === date);
      const cell = el("button", "cell");
      cell.type = "button";
      if (si === selected.spot && di === selected.day) cell.classList.add("sel");
      if (!day) {
        cell.classList.add("none");
        cell.append(el("span", "meta", s.error ? "!" : "–"));
        cell.title = s.error ?? tx.noData;
      } else {
        const st = dayState(day);
        cell.dataset.state = st;
        const bar = el("span", "bar");
        const fill = el("span", "fill");
        fill.style.height = `${barPct(day.waves_max_m)}%`;
        bar.append(fill);
        const info = el("span", "info");
        info.append(el("span", "wave", num(day.waves_max_m, " m")));
        const w = day.windows[0];
        info.append(el("span", "win", w ? span(w.start, w.end) : "–"));
        info.append(el("span", "state", tx.states[st] ?? st));
        cell.append(bar, info);
        cell.setAttribute("aria-label",
          `${s.name}, ${date}: ${num(day.waves_max_m, " m")}, ${tx.states[st] ?? st}`);
      }
      cell.addEventListener("click", () => { selected = { spot: si, day: di }; render(root); });
      grid.append(cell);
    });
  });

  const scroller = el("div", "scroll");
  scroller.append(grid);
  root.append(scroller, detail(spots[selected.spot], dates[selected.day]));

  const foot = el("p", "foot");
  foot.textContent = `${tx.modelNote} ${data.source} · ${data.fetched_at.replace("T", " ")}`;
  root.append(foot);
}

function detail(s: SpotResult, date: string | undefined): HTMLElement {
  const tx = t();
  const box = el("section", "detail");
  const day = date ? s.days.find((d) => d.date === date) : undefined;
  const { wd, d } = date ? dayLabel(date) : { wd: "", d: "" };
  const head = el("h2", undefined, date ? `${s.name} · ${wd} ${d}` : s.name);
  box.append(head);
  if (!day) {
    box.append(el("p", "meta", s.error ?? tx.noData));
    return box;
  }
  const facts = el("dl", "facts");
  const add = (k: string, v: string) => { facts.append(el("dt", undefined, k), el("dd", undefined, v)); };
  add(tx.swell, comp(day.at_peak.swell));
  if (day.at_peak.secondary_swell) add(tx.swell2, comp(day.at_peak.secondary_swell));
  if (day.at_peak.wind_sea) add(tx.windSea, comp(day.at_peak.wind_sea));
  add(tx.wind, `${range(day.wind_kn, " kn")} ${day.wind_dir[0]}${day.wind_dir[1] !== day.wind_dir[0] ? `→${day.wind_dir[1]}` : ""}`);
  add(tx.air, range(day.air_c, " °C"));
  if (s.water_c !== null) add(tx.water, num(s.water_c, " °C"));
  if (day.rain_mm) add(tx.rain, num(day.rain_mm, " mm"));
  box.append(facts);

  if (day.windows.length) {
    box.append(el("h3", undefined, day.windows.length > 1 ? tx.windows : tx.window));
    const ul = el("ul", "windows");
    for (const w of day.windows) {
      const li = el("li");
      li.dataset.state = w.wind_states[0] ?? "?";
      li.append(el("strong", undefined, span(w.start, w.end)));
      const bits = [
        `${range(w.wind_kn, " kn")} ${w.wind_states.map((x) => tx.states[x] ?? x).join(", ")}`,
        num(w.wave_m, " m"),
      ];
      if (w.tide_m) {
        bits.push(w.tide_m[0] === w.tide_m[1] ? `${tx.tideAt} ${num(w.tide_m[0], " m")}`
          : `${tx.tideAt} ${num(w.tide_m[0])}→${num(w.tide_m[1], " m")}`);
      }
      li.append(el("span", undefined, bits.join(" · ")));
      ul.append(li);
    }
    box.append(ul);
  }

  if (day.tides.length) {
    box.append(el("h3", undefined, tx.tides));
    const ul = el("ul", "tides");
    for (const x of day.tides) {
      const li = el("li", x.type);
      li.append(el("span", "arrow", x.type === "high" ? "▲" : "▼"),
        el("span", undefined, `${x.type === "high" ? tx.high : tx.low} ${x.time}`),
        el("span", "meta", num(x.height_m, " m")));
      ul.append(li);
    }
    box.append(ul);
  }
  return box;
}

// ------------------------------------------------------------------ host

export function setLocale(l: string) { locale = l; }

export function setData(next: unknown) {
  if (next && typeof next === "object" && Array.isArray((next as Forecast).spots)) {
    data = next as Forecast;
    selected = { spot: 0, day: -1 };
  }
}

function applyContext(ctx: McpUiHostContext | undefined) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  if (ctx.locale) locale = ctx.locale;
}

function main() {
  const root = document.getElementById("root")!;
  render(root);
  const app = new App({ name: "Surf forecast", version: "1.0.0" });
  app.ontoolresult = (result) => {
    setData(result.structuredContent);
    render(root);
  };
  app.onhostcontextchanged = (ctx) => {
    applyContext({ ...app.getHostContext(), ...ctx });
    render(root);
  };
  app.connect().then(() => {
    applyContext(app.getHostContext());
    render(root);
  }).catch((e) => console.error("surf widget: connect failed", e));
}

if (typeof document !== "undefined" && document.getElementById("root")) main();

// Surf Guide MCP server: one read-only tool, `get_surf_forecast`, that returns
// the same analysis as `forecast.py --json --compact`. Stateless Streamable
// HTTP on Cloudflare Workers, no auth (Open-Meteo needs no key).
//
// The server only delivers deterministic data. Rating spots for a surfer's
// level, warnings and tone stay in the skill / the model.

import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import * as z from "zod";
import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { WIDGET_HTML } from "./widget.generated";
import { PRIVACY, SUPPORT, TERMS } from "./pages";
import { ORIGIN, WIDGET_URI } from "./config";
import { parseLimits, unitsFor, type Decision, type UpstreamBudget } from "./budget";

export { UpstreamBudget } from "./budget";
import { MARINE_VARS, MAX_DAYS, WEATHER_VARS, report, type ApiResponse, type Spot } from "./analysis";

export interface Env {
  /** Token from the OpenAI plugin portal's domain-verification step (wrangler secret). */
  OPENAI_APPS_CHALLENGE?: string;
  /** Global Open-Meteo budget (Durable Object, one instance). */
  BUDGET?: DurableObjectNamespace<UpstreamBudget>;
  /** Optional overrides of the budget, e.g. "300,2500,5000" (minute, hour, day). */
  BUDGET_LIMITS?: string;
}

const VERSION = "1.3.0";
const MAX_SPOTS = 6;
const MARINE = "https://marine-api.open-meteo.com/v1/marine";
const WEATHER = "https://api.open-meteo.com/v1/forecast";
const CACHE_ORIGIN = "https://cache.surf-guide.internal/v1";
const CACHE_TTL_S = 3600;

const INSTRUCTIONS =
  "Surf forecast data (Open-Meteo) for up to 6 spots per call: waves and " +
  "swell, wind with offshore/onshore class (pass the beach facing), best " +
  "wind windows, high/low water. No ratings. Before recommending a spot, " +
  "know the surfer's level; if the conversation does not say, ask (e.g. " +
  "whitewater beginner, green waves, intermediate, advanced). Judge size, " +
  "break type and hazards against it and never recommend a spot above it. " +
  "Tide times run 15-45 min early; heights are open-water, not face height.";

const TOOL_DESCRIPTION =
  "Surf forecast for up to 6 spots in one call (Open-Meteo, CC BY 4.0). " +
  "Returns per spot and day: max wave height (m) with primary swell, secondary " +
  "swell and wind sea (height m, period s, direction), wind range (kn) and " +
  "direction, air temperature (°C), rain (mm), up to two contiguous best wind " +
  "windows with tide level, and high/low water times with heights in m " +
  "relative to mean sea level; plus mean water temperature (°C). Times are " +
  "local to the spot. `facing` is the direction the beach looks out to sea in " +
  "degrees (0=N, 90=E, 180=S, 270=W); without it wind can only be rated as " +
  "light or not. Values are open-water model estimates, not face height on " +
  "the peak; tide times tend to run early. No ratings: match spots to the " +
  "surfer's level yourself and ask for it first if unknown. Read-only, no " +
  "side effects.";

const inputSchema = z.object({
  spots: z.array(z.object({
    name: z.string().min(1).max(80).describe("Spot name, used to label the result"),
    lat: z.number().min(-90).max(90).describe("Latitude in decimal degrees"),
    lon: z.number().min(-180).max(180).describe("Longitude in decimal degrees"),
    facing: z.number().min(0).max(360).nullish()
      .describe("Direction the beach faces out to sea, degrees (0=N, 270=W)"),
  })).min(1).max(MAX_SPOTS).describe(`1 to ${MAX_SPOTS} spots`),
  days: z.number().int().min(1).max(MAX_DAYS).default(3).describe("Forecast days, 1-7"),
  hours: z.tuple([z.number().int().min(0).max(23), z.number().int().min(0).max(23)])
    .optional().describe("Local hour range [from, to] used for days and windows; default [6, 20]"),
});

// ---------------------------------------------------------------- fetching

class UpstreamError extends Error {}
class BudgetError extends Error {
  constructor(public retryAfterS: number) { super(`budget exhausted, retry in ${retryAfterS} s`); }
}
export type TakeBudget = (units: number) => Promise<Decision>;
const MARINE_N = MARINE_VARS.split(",").length;
const WEATHER_N = WEATHER_VARS.split(",").length;

async function getJson(url: string, attempts = 3): Promise<ApiResponse[]> {
  let last = "";
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { "User-Agent": `surf-guide-mcp/${VERSION}` } });
    if (res.ok) {
      const data = (await res.json()) as ApiResponse | ApiResponse[];
      return Array.isArray(data) ? data : [data];
    }
    last = `${res.status} ${res.statusText}`;
    if (![429, 500, 502, 503, 504].includes(res.status)) break;
    const wait = Number(res.headers.get("Retry-After"));
    await new Promise((ok) => setTimeout(ok, Math.min(Number.isFinite(wait) && wait > 0 ? wait * 1000 : 1000 * 2 ** i, 8000)));
  }
  throw new UpstreamError(`Open-Meteo: ${last}`);
}

const round2 = (x: number) => Math.round(x * 100) / 100;
const hourKey = (d = new Date()) => d.toISOString().slice(0, 13);

export interface CacheStats { hits: number; misses: number }

/**
 * Raw Open-Meteo responses per spot, cached per rounded coordinate (2 decimal
 * places, about 1 km), forecast days and UTC hour. All users share one server
 * IP towards Open-Meteo, so this keeps the shared free quota intact. Misses are
 * fetched together in one multi-location request per API.
 */
export async function fetchSpots(spots: Spot[], days: number, cache: Cache | null,
  now = new Date(), budget: TakeBudget | null = null): Promise<{ marine: ApiResponse[]; weather: ApiResponse[]; stats: CacheStats }> {
  const stats: CacheStats = { hits: 0, misses: 0 };
  const coords = spots.map((s) => ({ lat: round2(s.lat), lon: round2(s.lon) }));
  const key = (kind: string, c: { lat: number; lon: number }) =>
    new Request(`${CACHE_ORIGIN}/${kind}?lat=${c.lat}&lon=${c.lon}&days=${days}&h=${hourKey(now)}`);

  const out: Record<"marine" | "weather", Array<ApiResponse | null>> = {
    marine: spots.map(() => null), weather: spots.map(() => null),
  };
  for (const kind of ["marine", "weather"] as const) {
    const missing: number[] = [];
    for (let i = 0; i < coords.length; i++) {
      const hit = cache ? await cache.match(key(kind, coords[i])) : undefined;
      if (hit) {
        out[kind][i] = (await hit.json()) as ApiResponse;
        stats.hits++;
      } else {
        missing.push(i);
        stats.misses++;
      }
    }
    if (!missing.length) continue;
    if (budget) {
      const d = await budget(unitsFor(missing.length, kind === "marine" ? MARINE_N : WEATHER_N, days));
      if (!d.ok) throw new BudgetError(d.retryAfterS);
    }
    const params = new URLSearchParams({
      latitude: missing.map((i) => coords[i].lat).join(","),
      longitude: missing.map((i) => coords[i].lon).join(","),
      timezone: "auto",
      forecast_days: String(days),
      hourly: kind === "marine" ? MARINE_VARS : WEATHER_VARS,
      ...(kind === "weather" ? { wind_speed_unit: "kn" } : {}),
    });
    const got = await getJson(`${kind === "marine" ? MARINE : WEATHER}?${params}`);
    if (got.length !== missing.length) {
      throw new UpstreamError(`Open-Meteo returned ${got.length} results for ${missing.length} spots`);
    }
    for (let k = 0; k < missing.length; k++) {
      const i = missing[k];
      out[kind][i] = got[k];
      if (cache) {
        await cache.put(key(kind, coords[i]), new Response(JSON.stringify(got[k]), {
          headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_TTL_S}` },
        }));
      }
    }
  }
  return { marine: out.marine as ApiResponse[], weather: out.weather as ApiResponse[], stats };
}

// ------------------------------------------------------------------ server

export function buildServer(cache: Cache | null, budget: TakeBudget | null = null): McpServer {
  const server = new McpServer({ name: "surf-guide", version: VERSION }, { instructions: INSTRUCTIONS });
  // MCP Apps view: hosts that support it (claude.ai, Claude Desktop, ChatGPT)
  // show the result as a spot x day grid; others use the JSON text.
  registerAppResource(server, "Surf forecast view", WIDGET_URI, {
    description: "Spot x day grid of the forecast data with details per day",
  }, async () => ({
    contents: [{
      uri: WIDGET_URI,
      mimeType: RESOURCE_MIME_TYPE,
      text: WIDGET_HTML,
      // ChatGPT wants the app's domain; ui.domain is left unset because Claude
      // derives its own sandbox domain and expects a different value there.
      _meta: {
        ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } },
        "openai/widgetDomain": ORIGIN,
      },
    }],
  }));

  registerAppTool(server, "get_surf_forecast", {
    title: "Surf forecast",
    description: TOOL_DESCRIPTION,
    inputSchema,
    annotations: {
      title: "Surf forecast",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    _meta: {
      ui: { resourceUri: WIDGET_URI },
      "openai/outputTemplate": WIDGET_URI,
      "openai/toolInvocation/invoking": "Fetching surf forecast…",
      "openai/toolInvocation/invoked": "Surf forecast ready",
    },
  }, async ({ spots, days, hours }) => {
    const list: Spot[] = spots.map((s) => ({
      name: s.name, lat: s.lat, lon: s.lon, facing: s.facing == null ? null : s.facing % 360,
    }));
    const range: [number, number] = hours ? [Math.min(...hours), Math.max(...hours)] : [6, 20];
    try {
      const { marine, weather, stats } = await fetchSpots(list, days, cache, new Date(), budget);
      const result = report(list, marine, weather, range,
        new Date().toISOString().slice(0, 16) + "Z");
      console.log(JSON.stringify({ event: "forecast", spots: list.length, days, cache: stats }));
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result,
        _meta: { "surf-guide/cache": stats },
      };
    } catch (e) {
      if (e instanceof BudgetError) {
        console.log(JSON.stringify({ event: "budget", retryAfterS: e.retryAfterS }));
        const mins = Math.max(1, Math.round(e.retryAfterS / 60));
        return {
          isError: true,
          content: [{ type: "text" as const, text: `The forecast server has used its shared data budget for now ` +
            `(new data in about ${mins} min; spots fetched recently still work). Fall back to a web forecast ` +
            `source and say the data is missing.` }],
        };
      }
      const msg = e instanceof UpstreamError ? e.message : "unexpected error";
      console.error(JSON.stringify({ event: "error", message: e instanceof Error ? e.name : "unknown" }));
      return {
        isError: true,
        content: [{ type: "text" as const, text: `${msg}. Fall back to a web forecast source and say the data is missing.` }],
      };
    }
  });
  return server;
}

const ABOUT = `Surf Guide MCP server ${VERSION}
MCP endpoint: POST /mcp (Streamable HTTP, stateless, no auth)
Tool: get_surf_forecast (read-only), view: ${WIDGET_URI}
Forecast data: Open-Meteo (https://open-meteo.com), CC BY 4.0
Source: https://github.com/johwolf/surf-guide-skill
Privacy: ${ORIGIN}/privacy · Terms: ${ORIGIN}/terms · Support: ${ORIGIN}/support
`;

const PAGES: Record<string, string> = { "/privacy": PRIVACY, "/terms": TERMS, "/support": SUPPORT };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") {
      return new Response(ABOUT, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const page = PAGES[url.pathname];
    if (page && request.method === "GET") {
      return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname === "/.well-known/openai-apps-challenge" && request.method === "GET") {
      return env.OPENAI_APPS_CHALLENGE
        ? new Response(env.OPENAI_APPS_CHALLENGE.trim(), { headers: { "Content-Type": "text/plain; charset=utf-8" } })
        : new Response("Not found", { status: 404 });
    }
    if (url.pathname !== "/mcp") return new Response("Not found", { status: 404 });

    const cache = typeof caches !== "undefined" ? caches.default : null;
    const ns = env.BUDGET;
    const limits = parseLimits(env.BUDGET_LIMITS);
    const budget: TakeBudget | null = ns
      ? async (units) => {
        try {
          return await ns.get(ns.idFromName("global")).take(units, limits);
        } catch (e) {
          // fail open: a Durable Object hiccup should not break forecasts
          console.error(JSON.stringify({ event: "budget-error", message: e instanceof Error ? e.name : "unknown" }));
          return { ok: true, retryAfterS: 0, used: { minute: 0, hour: 0, day: 0 } };
        }
      }
      : null;
    const server = buildServer(cache, budget);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(request);
  },
};

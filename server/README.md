# Surf Guide MCP server

Remote MCP server behind the Surf Guide plugin, live at
`https://surf-guide-mcp.surf-guide-mcp.workers.dev/mcp`. One read-only tool,
`get_surf_forecast`, returning the same analysis as
`plugin/skills/surf-guide/scripts/forecast.py --json --compact`.

- Cloudflare Workers, official MCP TypeScript SDK (`@modelcontextprotocol/server`),
  stateless Streamable HTTP at `POST /mcp`, JSON responses, no auth
- Data: Open-Meteo (no key; free tier is for non-commercial use, credited as
  CC BY 4.0 in every result)
- Not part of the plugin package: users never download this folder

## Forecast view (MCP Apps)

The tool links to `ui://surf-guide/forecast-v1.html`, a self-contained HTML
view (no external scripts, empty CSP) that hosts with MCP Apps support
(claude.ai, Claude Desktop, ChatGPT) show next to the answer: a spot x day
grid with wave height, best wind window and wind class, and details per day
(swell components, wind, air and water, windows with tide level, high/low
water). It shows data only, no ratings. It follows the host theme and locale.
Claude Code and other text-only hosts ignore it and use the JSON text.

Source in `widget/` (`main.ts`, `style.css`); `npm run build:widget` bundles
it with the official `@modelcontextprotocol/ext-apps` client into
`src/widget.generated.ts` (runs before dev, test and deploy). Bump the URI
version when the view changes, hosts cache by URI. Local preview with fixture
data, no host needed:

```bash
node scripts/preview-widget.mjs /tmp/surf-preview biscay-canaries-3d.json de-DE
```

## What it does with requests

- Rounds each spot to 2 decimal places (~1 km) and caches the raw Open-Meteo
  response per rounded coordinate, forecast days and UTC hour in the Workers
  Cache API (per data centre, 1 h). Misses are fetched in one multi-location
  request per API. The tool result carries `_meta["surf-guide/cache"]` with
  hits and misses.
- Limits: at most 6 spots per call, 1–7 days. A global budget for
  Open-Meteo requests (Durable Object `UpstreamBudget`, `src/budget.ts`):
  300 per minute, 2,500 per hour, 5,000 per day, counted the way Open-Meteo
  counts (locations x variables over 10). When a window is used up, cached
  spots still work and other calls get an error telling the model to fall
  back to the web. No per-IP limit: hosts share IPs and Cloudflare's
  rate-limit binding only counts approximately per location.
- Logs: spot count, days, cache stats and budget refusals only. No
  coordinates, spot names or IPs. Cloudflare sees the caller's IP like any
  web request.

## Develop

```bash
cd server
npm install
npm test            # parity with forecast.py (tests/fixtures) + cache logic
npx tsc --noEmit
npx wrangler dev    # http://localhost:8787/mcp
```

Refresh fixtures after changing the analysis (Python is the reference):

```bash
python3 tools/make_fixtures.py          # recompute expected output
python3 tools/make_fixtures.py --fetch  # also download new raw data
```

## Deploy (needs the owner's Cloudflare login)

1. `cd server && npx wrangler login` (opens the browser).
2. `npx wrangler deploy`. Wrangler prints the URL,
   `https://surf-guide-mcp.<account-subdomain>.workers.dev`.
3. Check: `curl https://…workers.dev/` shows the about text.
4. Put `https://…workers.dev/mcp` into `plugin/.mcp.json` (see below) and
   release a new plugin version.

`plugin/.mcp.json`:

```json
{
  "mcpServers": {
    "surf-guide-forecast": {
      "type": "http",
      "url": "https://surf-guide-mcp.<account-subdomain>.workers.dev/mcp"
    }
  }
}
```

A custom domain is optional and needs DNS on the Cloudflare account; the URL
should not change after an OpenAI submission (their update flow cannot change
the MCP URL).

## Test after deploy

- Claude Code: `claude --plugin-dir ./plugin`, then `/mcp` should list
  `surf-guide-forecast` as connected with `get_surf_forecast`.
- claude.ai: upload the plugin ZIP; the server appears under Connectors on the
  plugin's page.
- ChatGPT: Settings → Apps → Developer mode → add the `/mcp` URL, no auth.

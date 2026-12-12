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

## What it does with requests

- Rounds each spot to 2 decimal places (~1 km) and caches the raw Open-Meteo
  response per rounded coordinate, forecast days and UTC hour in the Workers
  Cache API (per data centre, 1 h). Misses are fetched in one multi-location
  request per API. The tool result carries `_meta["surf-guide/cache"]` with
  hits and misses.
- Limits: at most 6 spots per call, 1–7 days; 60 requests per minute per
  client IP (Workers rate-limiting binding).
- Logs: spot count, days and cache stats only. No coordinates or spot names
  are logged. Cloudflare sees the caller's IP like any web request.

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

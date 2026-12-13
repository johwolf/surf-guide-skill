# 🏄 Surf Guide — plugin for Claude, ChatGPT & Codex

A plugin for [Claude](https://claude.ai) (chat, Cowork, Claude Code), ChatGPT, and Codex. Give it a location and your ability level, and it pulls live forecast data to tell you which spots are worth paddling out at — and when.

It has two parts: a **skill** (how to judge spots for your level, warnings, tone) and a small **forecast server** that delivers the data and, in apps that support it, shows a grid of spots and days.

<p align="center">
  <img src="docs/images/surf-guide-overview.jpg" alt="Surf Guide overview: find spots, live waves and wind, planning by swell, tide and wind, data from Open-Meteo; example answer for an intermediate surfer in Bali" width="560">
</p>

## What it does

1. **Asks for your surf level** in one short message. If your host has memory and you allow it, it can keep the level so you don't repeat it; saving is optional
2. **Finds spots** near your location, filters out anything above your level or unsuitable for the conditions
3. **Pulls live data** — swell (all components), wind with offshore/onshore class, best wind windows, estimated tides, water temperature — from [Open-Meteo](https://open-meteo.com/) through the plugin's forecast server (falls back to a bundled script or web sources)
4. **Shows a forecast grid** of spots and days in apps with interactive views (claude.ai, Claude Desktop, ChatGPT); click a cell for swell, wind, windows and tides
5. **Rates and ranks** what's left, with a time window and honest uncertainty
6. **Can reuse verified spot details** through the host's memory, if available and allowed, so repeat checks are faster

Built for surfers of all levels. Beginners get plain-language explanations and conservative safety filters. Experienced surfers get the full picture without hand-holding.

## Example

> **You:** How's it looking in Sagres today? I'm on a softtop, just finished my first week of lessons.
>
> **Surf Guide:** *Sagres, nice — give me a minute to check what's running.*
>
> *[researches spots, pulls forecast, checks tides]*
>
> **Tonel is your spot** — 1.0 m at 6 s with the wind blowing off the land, best window 9am to 1pm while the tide drops. Small and soft, but on the softtop you'll catch plenty. 3/2 mm wetsuit at 18.5 °C water...

## Install

### claude.ai and Cowork

1. Open **Customize → Plugins** (<https://claude.ai/customize/plugins>).
2. Either **Add → Add marketplace** and enter `johwolf/surf-guide-skill`, then
   install **Surf Guide**; or download `surf-guide.zip` from
   [Releases](../../releases) and use **Add → Upload plugin**.
3. The forecast server comes with the plugin as a connector
   (**surf-guide-forecast**); keep it enabled for live data and the grid.

### Claude Code

```text
/plugin install surf-guide --marketplace johwolf/surf-guide-skill
```

On versions before 2.1.275, add the marketplace first:

```text
/plugin marketplace add johwolf/surf-guide-skill
/plugin install surf-guide@surf-guide
```

To try a local checkout: `claude --plugin-dir ./plugin`.

### ChatGPT

The full plugin (skill plus forecast server and grid) is prepared for the
ChatGPT plugin directory. Until it is listed:

1. Download `surf-guide-skill.zip` (the skill folder only) from
   [Releases](../../releases) and import it under **Skills** in the ChatGPT
   desktop app.
2. Optional, for live data and the grid: in developer mode, add the forecast
   server `https://surf-guide-mcp.surf-guide-mcp.workers.dev/mcp` (no auth).

Use both: the server alone delivers data and asks for your level, but the
level matching, warnings and answer format live in the skill.

### Codex

Ask Codex to install the skill folder with `$skill-installer`:

```text
$skill-installer install https://github.com/johwolf/surf-guide-skill/tree/main/plugin/skills/surf-guide
```

Invoke it explicitly with `$surf-guide`; Codex can also activate it
automatically when the request matches the skill description.

### Repository layout

```
.claude-plugin/marketplace.json   # lets Claude add this repo as a marketplace
plugin/                           # the plugin, exactly what gets installed
├── .claude-plugin/plugin.json    # Claude manifest
├── .mcp.json                     # Claude: forecast server connector
├── plugin.json                   # OpenAI (Agent Plugins) manifest, listing and review data
├── mcp.json                      # OpenAI: forecast server, no auth
├── assets/icon.png               # listing icon (tools/make_icon.py)
├── LICENSE
├── evals/                    # eval cases (not in the release ZIP)
└── skills/surf-guide/
    ├── SKILL.md                  # main skill instructions
    ├── agents/openai.yaml        # ChatGPT/Codex UI metadata
    ├── references/guide.md       # levels, scoring, data sources, glossary
    ├── references/voice.md       # tone and jargon by level
    ├── references/answer-format.md  # answer template and rules
    └── scripts/forecast.py       # Open-Meteo fetcher (swell, wind, weather, tides)
server/                           # remote MCP server, Cloudflare Workers (not shipped)
tests/                            # unit and parity tests, shared fixtures (not shipped)
docs/                             # tide check, evals, platform and submission notes, images (not shipped)
```

## Development

```bash
python3 -m unittest discover -s tests      # offline, no network needed
claude plugin validate plugin              # plugin manifest and skill
claude plugin validate .                   # marketplace manifest
./tools/build-zips.sh                      # dist/surf-guide.zip and dist/surf-guide-skill.zip
```

Behaviour evals live in `plugin/evals/` and need a signed-in Claude Code
(`cd plugin && claude plugin eval . --no-publish`; real model calls, about
$5 for the full suite with and without the plugin). Results: [docs/evals.md](docs/evals.md).

## Setup for best results

### Network allowlist (optional but recommended)

The skill includes a Python script that pulls forecast data directly from Open-Meteo — much faster and cheaper than scraping forecast websites. Allow network access to these domains when your host asks:

- `marine-api.open-meteo.com`
- `api.open-meteo.com`

In Claude, add them under **Settings → Capabilities → Code execution and file
creation → Domain allowlist**. ChatGPT and Codex use their own network permission
controls. Without script access, the skill falls back to current web forecast
sources.

### Memory (optional)

If the host provides memory and saving is permitted, the skill can retain your
surf level, usual board, home region, driving radius, and verified spot data.
It does not require Claude-specific `/topics/...` paths, so the same workflow is
portable across supported hosts. Without memory, it simply researches fresh.

## What data goes where

- **Open-Meteo** (`api.open-meteo.com`, `marine-api.open-meteo.com`): when the
  bundled script runs, it sends the latitude and longitude of the candidate
  surf spots, the number of forecast days and the list of requested variables
  over HTTPS. No name, account, API key or surf level is sent. Like any web
  request, Open-Meteo sees the IP address of the machine running the script.
- **Surf Guide forecast server** (when the plugin's connector is enabled):
  the spot names, coordinates, beach facing and number of days go to the
  plugin's server on Cloudflare Workers, which forwards the coordinates
  (rounded to about 1 km) to Open-Meteo and caches the raw forecast for an
  hour. It logs only the number of spots and cache hits, never coordinates or
  names. Cloudflare sees the IP address of the calling host. Source in
  [server/](server/). Details: [privacy policy](https://surf-guide-mcp.surf-guide-mcp.workers.dev/privacy),
  [terms](https://surf-guide-mcp.surf-guide-mcp.workers.dev/terms), [support](https://surf-guide-mcp.surf-guide-mcp.workers.dev/support).
- **Web search and forecast pages**: the skill asks the host to search for spot
  guides, webcams and tide tables (spot or region names) through the host's own
  web tools. What those tools send is governed by the host.
- **Memory**: your level, board, home region and verified spot details are only
  kept if your host has a memory feature and you allow it. The plugin itself
  stores nothing and sends nothing to the author.

## How it rates spots

The skill uses a weighted scoring system after filtering out anything that fails safety checks:

| Factor | Weight |
|---|---|
| Wind (direction + strength) | 35% |
| Swell quality (period + cleanliness) | 25% |
| Size matched to your level | 25% |
| Tide window at the right time | 15% |

Spots above your level are **excluded**, not downgraded — even if they're the best wave of the day.

## Data sources

| Source | What for | Access |
|---|---|---|
| [Open-Meteo Marine API](https://open-meteo.com/) | Swell, wind, water temp | Free, CC BY 4.0 |
| Open-Meteo sea level | Estimated high/low water | Free, CC BY 4.0 |
| Web search | Tide cross-check, fallback | Free |
| [Surfline](https://www.surfline.com/) | Spot descriptions, level notes | Public pages only (no paywall bypass) |
| [surf-forecast.com](https://www.surf-forecast.com/) | Spot orientation, fallback forecast | Free |

## Limitations

- **Wave models aren't cameras.** They run on multi-km grids and don't know sandbanks or local refraction. The skill says this when it matters and points you to a webcam.
- **Complex coasts** (peninsulas, island lees) can fool the model systematically. The skill switches to local forecast sources when it recognises this.
- **Tides** are estimated from Open-Meteo's modelled sea level. Checked against official tables, the times run early by about 15–45 minutes depending on the coast (see [docs/tide-check.md](docs/tide-check.md)). On tide-critical calls the skill cross-checks with published tide tables and flags missing data. Not for navigation.
- **Beyond 3 days**, wind and wave-shape predictions lose reliability fast. The skill says so instead of faking precision.

## License

[MIT](LICENSE)

## Credits

Forecast data by [Open-Meteo](https://open-meteo.com/) under CC BY 4.0.

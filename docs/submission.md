# Submission checklist

Prepared on 2026-12-13 against the official docs (sources at the end).
Nothing here has been submitted. Submitting is done by the owner, in the
portals, after re-checking the docs: they change often.

Fixed facts for both directories:

| | |
|---|---|
| MCP server | `https://surf-guide-mcp.surf-guide-mcp.workers.dev/mcp` (Streamable HTTP, no auth, one read-only tool) |
| Privacy policy | `https://surf-guide-mcp.surf-guide-mcp.workers.dev/privacy` |
| Terms | `https://surf-guide-mcp.surf-guide-mcp.workers.dev/terms` |
| Support | `https://surf-guide-mcp.surf-guide-mcp.workers.dev/support` (points to GitHub issues) |
| Website | `https://github.com/johwolf/surf-guide-skill` |
| Icon | `plugin/assets/icon.png`, 1024 x 1024 PNG |
| License | MIT |

The MCP URL is final: OpenAI's update flow cannot change it after approval
(only support can), and Claude's listing slug is permanent once published.

## Before either submission (owner)

- [ ] Merge the Phase 5 PR and deploy the server (pages and challenge route
      ship with server 1.2.0).
- [ ] Open the three legal pages in a browser and read them. They are written
      for a private, non-commercial project; if in doubt, have them checked.
      If an imprint (Impressum) or a postal address is required for you,
      add it to `server/src/pages.ts` and redeploy.
- [ ] Look at `plugin/assets/icon.png`. On Claude the icon is taken **once**,
      on the first save in the portal; changing it later does not change the
      listing.
- [x] Tag release `v2.0.0` with both ZIPs; the demo video goes on this
      release (the URL below points here).
- [x] Release `v2.0.1` (security fixes in the skill) with both ZIPs; submit
      this version.

## Claude: plugin directory

Portal: `claude.ai/directory/manage` → Submit new → **Plugin bundle**.

| Step | What to enter | Status |
|---|---|---|
| Source | repo `johwolf/surf-guide-skill`, plugin path `plugin`, tag `v2.0.1` (or `main`) | ready |
| Validate | runs the same checks as `claude plugin validate plugin` | passes with no warnings |
| Listing | read from `plugin/.claude-plugin/plugin.json` (name, description, author, icon, `privacyPolicyUrl`) and `README.md` | ready |
| Data handling | the forecast server receives spot names, coordinates, facing and day count; coordinates (rounded) go to Open-Meteo; no accounts, no personal data stored; logs 7 days | answer from README "What data goes where" |
| Compliance | contact email (not public) and four acknowledgements | owner |

Checks done here: README over 40 words with data disclosure, MIT license,
no `bin/`, all files under 256 KiB, no symlinks or `.DS_Store`, remote server
over HTTPS with `type: http`.

## Claude: connector directory (the forecast server)

Anthropic asks to submit a plugin's server as a connector too. Portal:
`claude.ai/directory/manage` → Submit new → **MCP connector**.

| Step | What to enter | Status |
|---|---|---|
| Connection | the MCP URL above | ready |
| Tools | synced from the server; `get_surf_forecast` has a `title` and `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true` | ready |
| Listing | name "Surf Guide forecast" (≤100), one-liner (≤200), description (≤2000), 1–5 categories, documentation URL (repo), privacy URL, support contact, icon, URL slug (permanent) | texts below |
| Use cases | the five positive prompts from `plugin/plugin.json` | ready |
| Authentication | none | ready |
| MCP Apps screenshots | **3–5 PNG, at least 1000 px wide**, only the app response (no prompt in the image), one prompt per screenshot; no video or GIF | owner: take in claude.ai |
| Test & launch | run the tool as a custom connector in Claude | done in Phase 3/4 |
| Compliance | seven acknowledgements | owner |

Suggested listing texts:

- One-liner: "Surf forecast for up to 6 spots: waves, swell, wind class, best
  wind windows and tides, from Open-Meteo."
- Description: "Returns deterministic surf forecast data for the spots you
  name: maximum wave height with primary and secondary swell and wind sea,
  wind range with offshore/onshore class, up to two best wind windows per day
  with tide level, and estimated high and low water. In apps that support MCP
  Apps, results show as a grid of spots and days. The server delivers data
  only; ratings and recommendations come from the assistant. Data: Open-Meteo
  (CC BY 4.0). Read-only, no sign-in."

## OpenAI: ChatGPT and Codex plugin directory

Portal: `platform.openai.com/plugins` → Upload plugin. Requires identity
verification of the OpenAI organization (individual is enough) before
publishing under a name.

Package: `dist/surf-guide.zip` from `tools/build-zips.sh`, which zips the
`plugin/` folder: root `plugin.json` (Agent Plugins manifest with
`extensions.com.openai`), `mcp.json`, `skills/`, `assets/`. The Claude files
in the same ZIP are ignored by OpenAI.

| Item | Where | Status |
|---|---|---|
| Name, version, description, author, license, keywords | `plugin/plugin.json` root | ready |
| `interface`: displayName, shortDescription (≤30), longDescription, developerName, category, capabilities, website/support/privacy/terms URLs, composerIcon, logo, brand colours, defaultPrompt | `extensions.com.openai.interface` | ready; **check that "Lifestyle" exists in the dashboard's category list**, else pick the closest |
| MCP server, `auth.type: "none"` | `plugin/mcp.json` | ready (see note) |
| 5 positive + 3 negative test cases | `extensions.com.openai.review.test_cases` | ready |
| Demo recording | `extensions.com.openai.review.demo_recording_url` = `https://github.com/johwolf/surf-guide-skill/releases/download/v2.0.0/surf-guide-demo.mp4` | **owner**: record (script below); the file is attached to the v2.0.0 release under exactly that name |
| Countries | `extensions.com.openai.publication.countries` | left out: no restriction intended; set in the dashboard if asked |
| Tool annotations | server | `readOnlyHint`, `destructiveHint`, `openWorldHint` set explicitly |
| Widget CSP and domain | server | empty CSP (no external requests), `openai/widgetDomain` = server origin |
| Domain verification | `/.well-known/openai-apps-challenge` on the server | **owner**: copy the token from the portal's "Connect MCP server" step, then `cd server && npx wrangler secret put OPENAI_APPS_CHALLENGE` (paste the token), redeploy is not needed for secrets; check with `curl https://surf-guide-mcp.surf-guide-mcp.workers.dev/.well-known/openai-apps-challenge` |

Note on `mcp.json`: OpenAI's docs place `extensions["com.openai"].auth` on
the server entry, while the published Agent Plugins schema 1.0.0 does not
allow `extensions` there. We follow OpenAI's docs because that is the
platform reading the file; `plugin.json` validates against the schema.

Not in the package on purpose: no `.app.json`, no hooks, no API keys or
headers (OpenAI rejects them for public no-auth servers).

## Demo video (OpenAI) and screenshots (Claude)

Record in a fresh chat with the plugin or connector enabled. macOS: Cmd+Shift+5
→ "Record selected portion", select the browser window, stop in the menu bar.
Keep it under 2 minutes, no personal data or other chats visible.

Demo script (ChatGPT, English UI if possible):

1. New chat. Type: "Where can I surf tomorrow near Ericeira?"
2. Show the assistant asking for your level. Answer: "Intermediate, fine up
   to about 1.5 m, 7'0 funboard."
3. Show the tool call `get_surf_forecast` and the forecast grid.
4. Click two cells in the grid (another spot, another day) so the details
   change.
5. Scroll through the answer: ranking, time window, tide, hazards.
6. Optional negative check: "What's the weather in Lisbon this weekend?" and
   show that the tool is not called.

Claude connector screenshots: 3–5 PNG, at least 1000 px wide, only the
assistant's response with the grid (no prompt in the image), in claude.ai.
macOS: Cmd+Shift+4, drag around the response. Suggested prompts, one
screenshot each (note the prompt for the form):

1. "Hossegor or El Cotillo tomorrow? I'm an intermediate." (two spots, grid
   with different time zones)
2. "Plan Tuesday to Thursday in Ericeira for an intermediate up to 1.5 m."
   (multi-day grid)
3. Same chat as 2, after clicking a later day: details with windows and tides.
4. "I'm a total beginner in Sagres tomorrow, where and when?" (beginner call)
5. Optional, dark mode version of 1.

## After approval

- OpenAI rescans hosted tools daily; server-only changes go live without a
  new ZIP. Changes to the skill, icon or listing need a new ZIP and review.
- Claude: each plugin version is reviewed before it goes live unless
  auto-publish is enabled.
- Bump the widget URI (`ui://surf-guide/forecast-vN.html`) when the view
  changes; hosts cache by URI.

## Sources

- OpenAI: https://developers.openai.com/plugins/build/plugins,
  https://developers.openai.com/apps-sdk/deploy/submission,
  https://developers.openai.com/apps-sdk/app-submission-guidelines,
  https://developers.openai.com/apps-sdk/build/chatgpt-ui,
  https://agent-plugins.org/schemas/1.0.0/plugin.schema.json
- Anthropic: https://claude.com/docs/plugins/submit,
  https://claude.com/docs/plugins/pre-submission-checklist,
  https://claude.com/docs/connectors/building/submission,
  https://claude.com/docs/connectors/building/mcp-apps/getting-started
- Cloudflare log retention: https://developers.cloudflare.com/observability/pricing/

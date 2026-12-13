// Public pages served by the Worker: privacy policy, terms and support.
// Directory listings (Anthropic, OpenAI) link to these URLs, so keep the
// paths stable. Update LAST_UPDATED whenever the text changes.

export const LAST_UPDATED = "2026-12-13";
const REPO = "https://github.com/johwolf/surf-guide-skill";
const ISSUES = `${REPO}/issues`;

const layout = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Surf Guide</title>
<style>
:root { color-scheme: light dark; }
body { font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
h1 { font-size: 1.6rem; margin-bottom: .2rem; } h2 { font-size: 1.15rem; margin-top: 1.8rem; }
.meta { color: GrayText; margin-top: 0; } nav a { margin-right: 1rem; }
table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #8884; padding: .4rem .5rem; text-align: left; vertical-align: top; }
</style></head><body>
<nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a><a href="${REPO}">Source</a></nav>
<h1>${title}</h1><p class="meta">Surf Guide · last updated ${LAST_UPDATED}</p>
${body}
</body></html>`;

export const PRIVACY = layout("Privacy policy", `
<p>Surf Guide is a free, open-source plugin for AI assistants (Claude, ChatGPT,
Codex). It consists of a skill (instructions the assistant follows) and a
forecast server at <code>surf-guide-mcp.surf-guide-mcp.workers.dev</code>.
This policy covers the forecast server. The assistant you use is run by its
own provider under that provider's privacy policy.</p>

<h2>Who is responsible</h2>
<p>Johannes, developer of Surf Guide (GitHub: <a href="https://github.com/johwolf">johwolf</a>).
Contact: <a href="${ISSUES}">${ISSUES}</a>.</p>

<h2>What the server receives</h2>
<p>When your assistant calls the tool <code>get_surf_forecast</code>, the
server receives what the assistant puts into the call:</p>
<ul>
<li>spot names, coordinates (latitude, longitude) and, optionally, the
direction a beach faces;</li>
<li>the number of forecast days and an hour range.</li>
</ul>
<p>It does not receive your chat, your name, your account or any sign-in
data. There are no accounts, cookies, analytics or advertising. Like every web
server, it also receives the technical request data your assistant's platform
sends (such as its IP address); for ChatGPT and Claude this is normally the
platform's server, not your device. Cloudflare processes it to deliver the
request; the server itself does not read or store it.</p>

<h2>What it does with it</h2>
<table>
<tr><th>Data</th><th>Purpose</th><th>Shared with</th><th>Kept</th></tr>
<tr><td>Coordinates rounded to 2 decimal places (about 1 km), number of days</td>
<td>Fetch the forecast</td><td><a href="https://open-meteo.com/en/terms">Open-Meteo</a> (forecast data provider)</td>
<td>The raw forecast is cached per rounded coordinate for up to 1 hour, then discarded</td></tr>
<tr><td>Spot names, facing, hour range</td><td>Compute and label the result</td><td>No one</td><td>Not stored; only in the response</td></tr>
<tr><td>Count of forecast requests sent to Open-Meteo (a number, no request details)</td><td>Stay within Open-Meteo's free limits</td><td>No one</td><td>Per minute, hour and day; old windows are deleted</td></tr>
<tr><td>Number of spots, days, cache hits and misses, error messages</td><td>Operation and debugging</td><td>Cloudflare (hosting)</td><td>Server logs, deleted automatically after 7 days</td></tr>
</table>
<p>The server does not use or log IP addresses, coordinates or spot names. The
forecast view shown in some apps loads nothing from other websites.</p>

<h2>Service providers</h2>
<ul>
<li><a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a> runs the
server (Cloudflare Workers) and processes requests on its global network,
which may include countries outside the EU.</li>
<li><a href="https://open-meteo.com/en/terms">Open-Meteo</a> provides the
forecast data and receives the rounded coordinates.</li>
</ul>

<h2>Legal basis and your choices</h2>
<p>Processing is limited to what is needed to answer the request you made
(Art. 6(1)(f) GDPR: legitimate interest in providing the requested service).
Because the server stores no personal data beyond short-lived technical logs,
there is usually nothing to access or delete; if you have a request or
question, open an issue at the contact link above. You can stop all data flow
by disabling the Surf Guide connector or plugin in your assistant. You also
have the right to lodge a complaint with a data protection authority.</p>

<h2>Changes</h2>
<p>Changes are published on this page and in the
<a href="${REPO}">source repository</a>.</p>
`);

export const TERMS = layout("Terms of use", `
<p>Surf Guide is a free, open-source plugin (MIT license) with a public
forecast server. By using it you agree to these terms.</p>

<h2>Not a safety service</h2>
<p>Surf Guide gives model-based forecasts and suggestions. Forecasts can be
wrong, wave heights are open-water model values, and tide times are
estimates, not for navigation. Conditions in the water can be dangerous.
Always check conditions on site, follow local rules and lifeguards, and
decide for yourself whether it is safe to go out. You surf at your own risk.</p>

<h2>Fair use</h2>
<p>The server is free and has a shared daily data budget. Do not overload it, scrape it in bulk
or use it to build a competing forecast service. Requests may be limited or
blocked to protect the service.</p>

<h2>Data</h2>
<p>Forecast data comes from <a href="https://open-meteo.com">Open-Meteo</a>
under CC BY 4.0. See the <a href="/privacy">privacy policy</a> for what the
server receives.</p>

<h2>No warranty, liability</h2>
<p>The service is provided "as is", without warranty of any kind, and may
change or stop at any time. To the extent permitted by law, the developer is
not liable for damages arising from its use; liability for intent and gross
negligence and for injury to life, body or health remains unaffected.</p>

<h2>Contact</h2>
<p><a href="${ISSUES}">${ISSUES}</a></p>
`);

export const SUPPORT = layout("Support", `
<p>Questions, bugs or wrong forecasts: please open an issue on GitHub. It is
the only support channel, and it is public.</p>
<p><a href="${ISSUES}/new">${ISSUES}/new</a></p>
<h2>Helpful details</h2>
<ul>
<li>which app you used (Claude, ChatGPT, Codex, Claude Code);</li>
<li>the spot and day you asked about;</li>
<li>what you expected and what you got.</li>
</ul>
<p>Please do not post personal data in issues.</p>
<h2>Good to know</h2>
<ul>
<li>Wave heights are open-water model values, not face height on the peak.</li>
<li>Model tide times tend to run 15–45 minutes early.</li>
<li>Source code: <a href="${REPO}">${REPO}</a></li>
</ul>
`);

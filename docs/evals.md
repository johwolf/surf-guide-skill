# Evals

Suite: `plugin/evals/`, six cases, run with `claude plugin eval` (Claude Code
2.1.345, default model, judge: haiku, 3 runs per arm). Each case gives the
model a fixed forecast and spot notes in the prompt and allows only `Read`,
`Glob`, `Grep` and `Skill`: no web, no shell. So the suite tests **judgment on
given data** (level filter, honesty, language, coverage, voice), not the data
pipeline.

```bash
cd plugin
claude plugin eval . -j 4 --no-publish            # with and without plugin
claude plugin eval . --case german-request --ablation none
```

## Results, 2026-12-12

Scored graders passed, out of 3 runs (the `skill-fired` indicator is left
out; the skill fired in 18 of 18 runs in both versions).

| Case | New SKILL.md, with | Without plugin | Old SKILL.md, with |
|---|---|---|---|
| beginner-reef-only | 3/3 | 3/3 | 3/3 |
| flat-day | 5/6 | 6/6 | 6/6 |
| german-request | 2/6 → **5/6** after fix | 4/6 | 1/6 |
| multi-day-until-sunday | 5/6 | 6/6 | 5/6 |
| unverified-orientation | 3/3 | 3/3 | 3/3 |
| advanced-groundswell | 5/6 | 6/6 | 5/6 |
| **Total** | 23/30 → **26/30** | 28/30 | 23/30 |

Cost: about $9.50 for all runs (new with/without $5.13, old $3.49, German
re-run $0.68, smoke test $0.16).

## What this says

- **Slimming SKILL.md did not make anything worse.** Old and new both pass
  23 of 30, failing in the same cases.
- **German headings were a real bug, in both versions.** The answer template
  uses English labels; the model kept "Top-Pick" and "Runner-up" in German
  answers (0 of 3 runs clean). `answer-format.md` now gives the German labels
  explicitly; re-run: 3 of 3 runs with German headings, 5 of 6 graders (the
  judge still objected once to "Score"/"Tide" in the table header, which the
  template now also translates; not re-run after that last change).
- **Without the plugin the model does as well or better on this suite.** With
  data and spot notes handed over, the base model already filters by level,
  leads with "not worth it" and marks unverified spots. These cases protect
  against regressions; they don't show the skill's added value.
- **The remaining failures look like judge strictness**, not wrong answers:
  "No, skip it" as the first sentence failed 2 of 3 votes; an expert answer
  failed for explaining why 17 s breaks bigger; a Sunday "best estimate"
  that was labelled as unverified failed 2 of 3 votes.

## Next

The skill's value is in the parts this suite cannot see: finding spots,
pulling and reading forecast data, tides, cams. Once the MCP server exists
(Phase 3), add cases that call `get_surf_forecast` through
`plugin/evals/mocks/` so the full flow can be compared with and without the
plugin.

## Realistic check: does the skill help at all? (2026-12-13)

The suite above hands over data and spot notes, so it cannot show the skill's
value. A second suite, `plugin/evals-live/`, asks four real questions with no
notes (beginner in Sagres, intermediate in Hossegor, German request for north
Fuerteventura, Tuesday to Thursday in Ericeira) and allows `WebSearch`,
`WebFetch` and `Bash`. One run per arm, live data, so it is a snapshot, not a
benchmark.

```bash
cd plugin
claude plugin eval . --eval-dir evals-live --allow-tools Bash WebFetch WebSearch --no-publish
```

| Case | With plugin | Without plugin | Without: what went wrong |
|---|---|---|---|
| beginner-sagres | 5/5 | 1/5 | numbers without a source, no tide times; no web search |
| german-fuerteventura | 5/5 | 2/5 | no forecast at all ("network blocked"), generic decision table; no web search |
| intermediate-hossegor | 5/5 | 5/5 | – |
| multiday-ericeira | 5/5 | 4/5 | no caveats about uncertainty |
| **Total** | **20/20** | **12/20** | |

Graders: real numbers with a source, time window plus tide, honest gaps,
level fit (case-specific), web search used. Cost: $4.02 API-equivalent,
about a quarter of a Pro 5-hour window.

What the transcripts show:

- **With the plugin the model always researched** (2–4 web searches, 13–15
  turns), gave numbers per spot, a window, tide times with a source, and named
  spots that are "working, not for you" (Tonel for the Sagres beginner).
- **Without it the model sometimes didn't look at all.** In two of four cases
  it made no web search and answered from general knowledge; for
  Fuerteventura it gave no forecast, only a table of "if the swell is X, go
  to Y". When it did search (Hossegor), it was as good as with the plugin.
- **Spot check against Open-Meteo (run the same evening):** Sagres with
  plugin said Amado 0.75 m at 10 s WNW, wind ESE/SE 5–6 kn, low tide about
  11:20; the model run shows 0.8 m (8 s WNW plus a 13 s SW component), wind
  1–6 kn ESE→SE, low tide 10:55 model time, which is about 11:20 after the
  known early bias. The without-plugin Sagres numbers (0.9 m, 10 s, light
  easterly) were also plausible; its weakness was missing tides and sources,
  not wrong numbers.
- **The bundled script could not reach Open-Meteo** in this sandbox; the
  skill fell back to surf-forecast.com and tide tables and said so. That is
  the normal situation in hosted chat without a domain allowlist, and the
  main argument for the MCP server in Phase 3.

Verdict: the skill's value is not in judgment on clean data (the base model
does that) but in **making the model do the work**: research the spots, get
real numbers with sources, place a time window, check tides, and say what it
could not check. The data path is the weak link, which Phase 3 addresses.

## MCP path (2026-12-13)

`plugin/evals-mcp/` repeats the four live cases with the plugin's forecast
server allowed and a grader that checks `get_surf_forecast` was called (the
web-search grader is dropped). `claude plugin eval` only starts a plugin's
remote server with `--allow-real-servers`; without it the tool is silently
missing and the run measures nothing.

```bash
cd plugin
claude plugin eval . --eval-dir evals-mcp --ablation none --allow-real-servers \
  --allow-tools Bash WebFetch WebSearch \
  mcp__plugin_surf-guide_surf-guide-forecast__get_surf_forecast --no-publish
```

| Case | Score | Turns | Note |
|---|---|---|---|
| beginner-sagres | 6/6 | 11 | |
| german-fuerteventura | 6/6 | 13 | |
| intermediate-hossegor | 6/6 | 11 | |
| multiday-ericeira | 5/6 | 11 | level-fit failed, see below |
| **Total** | **23/24** | | script path last run: 20/20 (5 graders) |

The tool was called in every case. Runs took 11–13 turns instead of 13–15
and cost $2.42 for four runs.

Ericeira: a 2.5–3.5 m NW swell was forecast for all three days. The answer
said every Ericeira beach was over the 1.5 m limit and sent the surfer to
Carcavelos with windows per day, flagging that the model cannot show how much
smaller the swell gets inside the bay. The judges failed it because the
recommended spot's open-water numbers (2.0–2.9 m) exceed 1.5 m. The call is
sound; the rubric does not cover "too big everywhere, here is the sheltered
option". It also shifted model tide times by about 35 minutes ("corrected"),
which the skill does not ask for; it only says to cross-check.

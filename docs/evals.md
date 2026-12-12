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

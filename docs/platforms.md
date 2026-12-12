# Platform notes

Checked against the official docs on 2026-12-12. These platforms change fast;
re-check before each submission.

## Layout decision: plugin in `plugin/`, marketplace at the root

- Claude allows the plugin folder (the one holding `.claude-plugin/plugin.json`)
  to be a subfolder of the repository. There is no ignore file for plugin
  packaging, so a subfolder is the clean way to keep `tests/`, `docs/`,
  `tools/` and the future `server/` out of what users install.
- `.claude-plugin/marketplace.json` at the repository root points to
  `./plugin`, so `johwolf/surf-guide-skill` works as a marketplace in
  claude.ai, Cowork and Claude Code.
- The directory validator falls back to the repository-root `README.md` when
  the plugin folder has none, so there is one README, not two.
- No top-level `bin/` in the plugin: it blocks installation in claude.ai and
  Cowork.

## OpenAI (ChatGPT / Codex): is the Claude manifest enough?

**Short answer: for the skill alone, yes. For the plugin we actually want
(skill plus MCP server), no. Recommendation: add an OpenAI manifest when the
server exists (Phase 3), and submit only then.**

Why:

1. The OpenAI portal accepts a Claude plugin archive and converts
   `.claude-plugin/plugin.json` into `.codex-plugin/plugin.json`. The
   conversion keeps skills (`skills/<name>/SKILL.md` with scripts and
   references) and fills in interface defaults.
2. It does **not** carry over `.mcp.json` or `marketplace.json`. An MCP server
   has to be declared in OpenAI's own MCP manifest (`mcp.json`).
3. A skills-only plugin cannot currently get an MCP server added later. The
   server must be in the first ZIP. Submitting now would lock us into a
   skills-only listing.
4. OpenAI's preferred format for new packages is a root `plugin.json`
   (agent-plugins.org schema) with OpenAI settings under
   `extensions.com.openai` (interface, auth, review metadata).
   `.codex-plugin/plugin.json` is still supported, but only as a fallback.
5. Writing our own manifest lets us set the listing text, `auth.type: "none"`
   and the review fields ourselves instead of reviewing a generated file.

Plan for Phase 3/5: inside `plugin/`, add `plugin.json` (portable root
manifest with `extensions.com.openai`) and `mcp.json` pointing to the
production server, next to Claude's `.claude-plugin/plugin.json` and `.mcp.json`.
Unknown files are ignored by the other platform, so both live in one folder.

Also needed for OpenAI's MCP review (not for skills-only): privacy policy,
terms and support URLs (HTTPS), a demo recording, 5 positive and 3 negative
test prompts, domain verification at `/.well-known/openai-apps-challenge`,
and explicit `readOnlyHint`, `destructiveHint` and `openWorldHint` on every
tool.

## Script paths in the skill

- Claude substitutes `${CLAUDE_SKILL_DIR}` in skill bodies.
- OpenAI documents no such variable for skills; it asks for package-relative
  paths.
- So `SKILL.md` names the script relative to its own folder
  (`scripts/forecast.py`) and mentions `${CLAUDE_SKILL_DIR}` as the Claude form.

## `agents/openai.yaml`

Still documented in OpenAI's skills guide (UI metadata and MCP tool
dependencies), kept inside the skill folder next to `SKILL.md`. Claude ignores
it. Once the root OpenAI manifest exists, the listing interface moves to
`extensions.com.openai.interface`; the yaml can stay for standalone skill
installs in Codex.

## Sources

- Claude: https://claude.com/docs/plugins/build,
  https://code.claude.com/docs/en/plugins-reference,
  https://claude.com/docs/plugins/pre-submission-checklist,
  https://claude.com/docs/plugins/platform-support
- OpenAI: https://developers.openai.com/plugins/build/plugins,
  https://developers.openai.com/plugins/guides/submit-claude-plugin,
  https://developers.openai.com/plugins/build/skills,
  https://developers.openai.com/plugins/deploy/submission

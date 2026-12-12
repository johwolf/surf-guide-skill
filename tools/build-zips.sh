#!/usr/bin/env bash
# Builds the release archives from committed files only (git archive), so
# local clutter such as .DS_Store or __pycache__ never ends up in them.
#   dist/surf-guide.zip        Claude plugin (claude.ai upload, Cowork)
#   dist/surf-guide-skill.zip  the skill folder alone (ChatGPT/Codex import)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mkdir -p dist
rm -f dist/surf-guide.zip dist/surf-guide-skill.zip
git archive --format=zip -o dist/surf-guide.zip HEAD:plugin -- . ":(exclude)evals" ":(exclude)evals-live" ":(exclude)evals-mcp"
git archive --format=zip --prefix=surf-guide/ -o dist/surf-guide-skill.zip \
  HEAD:plugin/skills/surf-guide
unzip -l dist/surf-guide.zip
unzip -l dist/surf-guide-skill.zip

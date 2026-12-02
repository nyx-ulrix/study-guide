# Study Guide project

This repo is the source of the `lecture-study-game` Claude Code skill. `~/.claude/skills/lecture-study-game` is a junction to `skill/` here (made by `install.ps1`), so editing `skill/` changes the live skill immediately. Commit and push to keep GitHub (public: nyx-ulrix/study-guide) in sync.

## Rules for this repo

- **Public repo. Never commit the school's files:** no PDFs/slides/handouts, and no game HTML with a filled `<script id="syllabus">` (the extracted PDF text). The template must keep `(filled by scripts/build_syllabus.py)`. Check before every commit: `git diff --cached --stat`.
- **Screenshots that questions need are kept** (owner's call, 2026-12-02): cropped figures a question can't be answered without (e.g. `t8q4`, `l8-slide9`) stay embedded in the template's `FIG`. Only crops of the figure itself, never whole pages or decorative slides; every `FIG` key must be used by a `figure(...)`/`QFIG` call.
- No secrets: no API keys, passwords, Deployer keys or project ids, no personal email.
- Real games are built in the course folder (e.g. `Downloads/<course>/`), not here. The full Neuron Quest lives in the private repo nyx-ulrix/neuron-quest.

## Adding on

- New requirement from the owner for future games → add it to the checklist in `skill/SKILL.md` §3 (or §4 for the AI tutor), short and imperative.
- Engine improvement made while building a game (drag engine, save/sync, AI chat, `tex`, `chainSvg`, `plot`, …) → port it into `skill/template/game-template.html` too, then strip any course text/images it pulled in.
- New pitfall → add one line under "Pitfalls met last time" in `SKILL.md`.
- Server change → update `skill/server/test.js` and run `node test.js` (it needs an `index.html` next to it: copy the template in, don't commit it).

## Checks

- Template syntax: extract the largest `<script>` from `skill/template/game-template.html` and run `node --check` on it.
- Preview the template: `preview_start` "template" (see `.claude/launch.json`), then open `/game-template.html`.

---
name: lecture-study-game
description: Turn a folder of lecture notes and tutorials (PDF, slides) into a single-file interactive study game like "Neuron Quest" (CEG2003) - drag-style games, guided hints that never give the answer away, explanations for every wrong answer, worked examples with diagrams, LaTeX formulas, practice questions with fresh numbers, a glossary, an exam quiz, saved progress and a built-in Claude tutor that reads the syllabus and critiques the student's work - and optionally deploy it behind a password. Use whenever the user uploads or points at lecture notes, slides or tutorials and asks for a study game, minigame, revision tool, practice questions, "something like Neuron Quest", or to "make a game from my notes", even if they don't name this skill.
---

# Lecture notes → study game

Builds a one-file HTML study game from a course folder, the way Neuron Quest was built for CEG2003 (Lectures 3–10, Tutorials 7–10). Everything the owner asked for over that build is folded in below, so the first version already has it.

Source and history: public repo nyx-ulrix/study-guide, cloned at `C:\Users\malco\Github\study-guide` (this skill folder is a junction to its `skill/`). Improvements to the engine, checklist or pitfalls go there; see its CLAUDE.md. Never commit course PDFs or a game with an embedded syllabus to it; cropped screenshots that questions need are fine.

Bundled files (this skill's folder):
- `template/game-template.html`: the full Neuron Quest game with its syllabus text stripped. It keeps the 4 cropped screenshots its questions need (`FIG`). Reuse its **engine** and replace its **content**.
- `scripts/build_syllabus.py`: embeds the PDFs' text (for the AI tutor) and the `figures/` images into the game.
- `server/`: optional Node server (no dependencies) for hosting: site password, 400-day session, progress sync to a Deployer MariaDB, Claude proxy with a server-held key, automatic takedown date. `node test.js` checks it.

## 1. Read the whole course first

1. List the course folder. Extract every PDF with `pdftotext -enc UTF-8 file.pdf -` (Git for Windows ships it). Convert .pptx/.docx to PDF first, or read them with the pptx/docx skills.
2. Read **every** lecture and tutorial in full, not samples. Write a coverage list: each topic, each technical term, each formula, each worked example with its numbers, and **every tutorial question** (number + full text + whether it needs a diagram).
3. Note the course's own conventions and use them everywhere (game, quiz, AI prompt). Ask the user only when the notes are ambiguous. Examples from CEG2003: the input layer counts as Layer 1; weight notation w<layer>₍source,destination₎; MSE written (ŷ − y)²; conv output ⌊(N + 2P − K)/S⌋ + 1.
4. Find the figures a question can't be answered without (network diagrams, given images, plotted data). Render those pages (pdf.js in the built-in browser, or any PDF renderer), crop to the figure, save as `.webp` in `<course>/figures/<short-name>.webp` (e.g. `l8-slide9`, `t8q4`). Skip decorative images.

## 2. Plan the levels

One tab per topic cluster, in course order, plus: 🏁 Start (what's covered and progress), 📐 Formulas, 📖 Glossary, 🎯 Exam quiz, ⚙️ Settings. Keep the nav one scrollable row and **no page header** (the owner wants the space). Map every coverage-list item to a level; show the map on the Start tab so gaps are visible. Re-check the syllabus for gaps once the game is built.

## 3. What every level contains (the owner's requirements)

- **Drag-style play first.** Sort chips into bins (`sortGame`), put steps in order (`reorderGame`), fill tables, drop parts onto diagrams. Mouse, touch, and click/Enter fallback all work.
- **Wrong answers explain themselves.** Each draggable item has a `why`: what it actually is and why it doesn't belong where it was dropped. Never just "wrong".
- **A guide that never gives the answer.** A "🧭 Guide: what am I looking at?" box per level (`GUIDES`): what's on screen, plus a hint ladder (`Give me a hint (0/3)`) that nudges towards the method. Wrong-answer messages for typed numbers say *why it could be wrong* (including "an earlier value may be wrong") without printing the number.
- **📋 Key concepts in plain words.** A two-column table, Concept | Simple explanation, per level (`CONCEPTS`). The same table style is used by the AI tutor.
- **Every tutorial question appears** with its full question text (not just "Tut 8 Q4"), its diagram right there (`figure('t8q4', caption)`) and a model answer in a collapsed `model(title, html)`. **Keep every screenshot a question needs** (the given diagram, network, image or plot) in the game, also when publishing; only the PDFs themselves and the extracted syllabus text stay private. Show the specs the student needs (e.g. a network-building challenge shows the question and the required layers).
- **Explain the why, not only the how.** Each worked step gets a 💡 plain-English "why" line, using the student's own numbers where possible (e.g. "negative because ŷ < y: the prediction is too low").
- **Illustrations wherever a picture explains it:** network diagrams (`drawNet`) plus the same network as a **table** (`netTables`), computational graphs with forward (blue) and backward (red) arrows (`chainSvg`), curve plots with the current point and tangent (`plot`), sliding-window grids for convolution/pooling, to-scale pipelines. Hand-written inline SVG in the game's colours; no image libraries.
- **Formulas in LaTeX** (KaTeX via the global `tex(src, display)`) with the LaTeX source shown under key formulas, plus a searchable Formulas tab. Show the full equation, also with the student's numbers substituted.
- **Practice with fresh numbers.** Generated questions, checked with a tolerance, "New question" and "Reveal answers (spoiler)" buttons.
- **Worked solutions behind spoilers** (`<details>` closed by default), after the exercise, never before it.
- **Every technical term** from the notes is in the Glossary (and a glossary drag game).
- **Exam quiz** covering every lecture and tutorial, with a hint per question (`QH`), filters, and a tally.
- **Progress is saved**: answers typed, games solved, quiz results and the selected challenge survive a reload (`store(section, key, value)`, `markDone(el, id)` shows ✅ Done on finished items so the student can see what's left). Settings has Export / Import / Reset.

## 4. The AI tutor (Claude only)

Already in the template (`askAI`, `systemPrompt`, `snapshot`, chat panel):
- Claude via `@anthropic-ai/sdk` (esm.sh) using the student's own key from Settings, or, when hosted, the server proxy at `/api/anthropic` with the key held on the server. Model: the latest Claude (check the claude-api skill for the current ID). No OpenAI.
- The system prompt includes the whole embedded syllabus (prompt-cached), the course conventions, and the answer format: one "Simply put:" ELI5 sentence, an optional Concept | Simple explanation table, one short paragraph. Short by default; full working only on request.
- Tutor mode guides instead of answering. "Ask AI to critique my work" sends a snapshot of the current level (typed values, right/wrong chips) so it can point at each mistake.
- The chat panel is resizable (drag the edge, remembered), like the Badnotes chat agent window; each question can be edited and regenerated; markdown tables and bold render.
- Update the `systemPrompt` text for the new course name, description and conventions.

## 5. Build from the template

1. Copy `template/game-template.html` into the course folder as `<Game-Name>.html`. Rename the title/branding ("Neuron Quest", CEG2003) throughout.
2. **Keep the engine** (top of the script): `h()`, `draggable`/`zone`, `sortGame`, `reorderGame`, SAVE/`store`/`markDone`, `card`/`refs`/`model`/`figure`, `tex`, `drawNet`/`netTables` (if the course has networks), the quiz runner, the glossary game, Settings, sync, AI tutor, `GUIDES`/`CONCEPTS` plumbing, global keys.
3. **Replace the content**: `TABS`, each level's IIFE (sections `// ---------------- N. …`), `FORMULAS`, `BANK` + `QH` (keep them the same length), `GLOSS`, `GUIDES`, `CONCEPTS`, `tabOf` (which saved ids belong to which tab), the Start-tab coverage map, and the course text in `systemPrompt`. Delete levels that don't apply.
4. Embed the syllabus and figures: `python <skill>/scripts/build_syllabus.py "<course>/<Game-Name>.html" "<course>" --skip "duplicate.pdf"`.
5. Follow the owner's global rules in CLAUDE.md (Esc goes back, standard keys, drag-to-reorder with a grip handle).

## 6. Check before showing it

- Serve the course folder (`python -m http.server 8765 --bind 127.0.0.1 --directory "<course>"` via `.claude/launch.json`) and open it in the built-in browser. Add `?v=N` to the URL after edits; the browser caches hard.
- Syntax: extract the biggest `<script>` and run `node --check` on it.
- In the page: no console errors, no stray `null`/`undefined`/`NaN` text, `.katex-error` count 0, every drag game solvable, every typed exercise accepts its own correct answers, figures load, progress survives a reload. Clear `localStorage` after testing.
- Check only the levels you changed when iterating (owner rule: scoped checks).

## 7. Deploy (optional, only when asked)

Use the deploy-website skill to ask where. For the owner's Deployer instance the Neuron Quest setup works:
1. New private GitHub repo with `server/` files + the game copied in as `index.html`. Rename "Neuron Quest", `nq_session`, `nq_progress`, `neuron-quest` in `server.js`, `test.js`, `README.md`, `package.json`. Change or remove the default `EXPIRES_AT`.
2. `node test.js` must pass. Deployer project + MariaDB, service key attached to the app, push-to-deploy from `main`, a hostname.
3. The user types `SITE_PASSWORD` and `ANTHROPIC_API_KEY` into the app's environment variables themselves. Never type passwords or keys; never ship the service key to the browser.
4. Each update: copy the HTML to `index.html` → `node test.js` → commit → push → confirm "Deployed … ago" on the app's Deploys page.

## Pitfalls met last time

- `h()` drops `null` children but `el.append(null)` / `replaceChildren(null)` print "null": pass `''`.
- `h()` attaches `on*` attributes as listeners, so `el.oninput` is not set: keep a named function if you need to call it.
- An apostrophe inside a JS single-quoted string written through a bash heredoc can lose its backslash: write "do not" or use the Edit tool.
- SVG text doesn't wrap: put long captions in HTML under the SVG, and give SVGs a `max-width`.
- Keep `BANK` and `QH` the same length, and give every saved exercise a unique id in `BADGES`/`tabOf`.
- Course material may be internal: keep repos private and don't publish it as a public page.

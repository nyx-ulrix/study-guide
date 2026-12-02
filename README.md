# Study Guide: lecture notes → study game

A [Claude Code](https://claude.com/claude-code) skill that turns a folder of lecture notes and tutorials into a single-file, interactive study game, with:

- drag-and-drop games where every wrong answer explains what the item really is and why it doesn't fit;
- a guide on every level that gives hints without giving the answer away;
- every tutorial question shown in full, with its diagram and a model answer behind a spoiler;
- plain-language concept tables, LaTeX formulas, and diagrams that explain the *why*;
- practice questions with fresh numbers, a glossary of every technical term, and an exam quiz;
- progress that survives reloads, with ✅ Done marks showing what's left;
- a built-in Claude tutor that reads the course text, critiques your current work and answers briefly;
- an optional Node server to host it behind a password, sync progress across devices and take itself down on a set date.

It grew out of **Neuron Quest**, built for a neural-networks module, and the template is that game with the course PDFs' text removed. It keeps the few cropped diagrams its questions can't be answered without.

## Layout

| Path | What |
|---|---|
| `skill/SKILL.md` | The instructions Claude follows: read the whole course, plan the levels, the requirements checklist, build, test, deploy, known pitfalls. |
| `skill/template/game-template.html` | The game engine plus Neuron Quest's levels as a worked example. Copy it, keep the engine, replace the content. |
| `skill/scripts/build_syllabus.py` | Embeds a course's PDF text (for the AI tutor) and `figures/` images into a game. Needs `pdftotext`. |
| `skill/server/` | Optional zero-dependency Node server: site password, long sessions, progress sync to a Deployer MariaDB, Claude proxy, scheduled takedown. `node test.js` runs its checks. |

## Install the skill

Claude Code loads personal skills from `~/.claude/skills/`. Link this repo's `skill/` folder there so edits here apply straight away:

```powershell
.\install.ps1
```

(It creates the junction `~/.claude/skills/lecture-study-game → <repo>/skill`. On macOS/Linux: `ln -s "$PWD/skill" ~/.claude/skills/lecture-study-game`.)

## Use it

Open Claude Code in any folder, point it at your notes, and ask, for example:

> Make a study game from the lecture notes and tutorials in `C:\Courses\XYZ1234`.

Claude reads every PDF, plans the levels, builds `<Game>.html` in the course folder, embeds the syllabus with:

```powershell
python skill/scripts/build_syllabus.py "<course>/<Game>.html" "<course>"
```

and checks it in a browser. Open the HTML file directly, or serve the folder (`python -m http.server`) and add your Claude API key under ⚙️ Settings for the tutor.

## Don't commit course files

Lecture PDFs and any game with an embedded syllabus (the extracted PDF text) stay out of this repo (see `.gitignore`). Cropped screenshots that a question needs are fine and are embedded in the game. Build games inside your course folder, not here.

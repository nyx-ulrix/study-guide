"""Embed a course's lecture + tutorial text and its figures into the study game HTML.

    python build_syllabus.py <game.html> <course_folder> [--skip "file name.pdf" ...]

- Text: every PDF under <course_folder> (recursively), lectures first, then tutorials, in numeric order,
  goes into <script type="text/plain" id="syllabus"> so the AI tutor can read the syllabus.
  Needs pdftotext (ships with Git for Windows: /ucrt64/bin/pdftotext). Convert .pptx/.docx to PDF first.
- Figures: every .webp/.png/.jpg in <course_folder>/figures becomes FIG[<file stem>] (a data URL)
  between the <!-- FIGS:START --> and <!-- FIGS:END --> markers; show one with figure('<stem>', 'caption').
Run it again whenever a PDF or figure changes. Run Python with -I when the PDFs came from elsewhere.
"""
import argparse, base64, json, pathlib, re, subprocess

ap = argparse.ArgumentParser()
ap.add_argument("html")
ap.add_argument("course")
ap.add_argument("--skip", nargs="*", default=[], help="PDF file names to leave out (e.g. duplicates)")
a = ap.parse_args()
HTML, COURSE = pathlib.Path(a.html), pathlib.Path(a.course)


def key(p):  # lectures before tutorials/labs, then by the first number in the name (Lecture 3 < Lecture 10)
    name = str(p.relative_to(COURSE)).lower()
    n = re.search(r"(\d+)", p.stem)
    return (not re.search(r"lec|week|chapter|slide", name), int(n.group(1)) if n else 0, name)


parts = []
for pdf in sorted(COURSE.rglob("*.pdf"), key=key):
    if pdf.name in a.skip:
        continue
    text = subprocess.run(["pdftotext", "-enc", "UTF-8", str(pdf), "-"], capture_output=True, check=True).stdout.decode("utf-8", "replace")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text).strip()
    parts.append(f"=== {pdf.relative_to(COURSE).with_suffix('').as_posix()} ===\n{text}")

body = "\n\n".join(parts).replace("</script", "<\\/script")
html = HTML.read_text(encoding="utf-8")
html, n = re.subn(r'(<script type="text/plain" id="syllabus">).*?(</script>)', lambda m: m.group(1) + "\n" + body + "\n" + m.group(2), html, flags=re.S)
assert n == 1, "syllabus placeholder not found"

figs = {p.stem: f"data:image/{p.suffix[1:].replace('jpg', 'jpeg')};base64," + base64.b64encode(p.read_bytes()).decode()
        for p in sorted((COURSE / "figures").glob("*.*")) if p.suffix.lower() in (".webp", ".png", ".jpg")}
html, n = re.subn(r"(<!-- FIGS:START[^>]*-->).*?(<!-- FIGS:END -->)", lambda m: f"{m.group(1)}\n<script>const FIG={json.dumps(figs)};</script>\n{m.group(2)}", html, flags=re.S)
assert n == 1, "figures placeholder not found"
HTML.write_text(html, encoding="utf-8")
print(f"Embedded {len(parts)} documents, {len(body):,} characters (~{len(body) // 4:,} tokens), and {len(figs)} figures.")

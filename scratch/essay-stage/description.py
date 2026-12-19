"""The essay's description for YouTube, as a file the owner pastes by hand: essay.json's "description"
paragraphs, then chapters, each at the essay time its first segment starts (essay.json "chapters":
{"<segment n>": "title"}; YouTube wants the first at 0:00 and each at least 10 s long).
Usage: python description.py <essay.json> <cut.json> <out.txt>"""
import json
import sys

E = json.load(open(sys.argv[1]))
C = json.load(open(sys.argv[2]))
mm = lambda x: "%d:%02d" % (int(x) // 60, int(x) % 60)
start = {str(t["n"]): t["pieces"][0]["t0"] for t in C["turns"] if t["pieces"]}
marks = sorted((0.0 if k == "1" and not E.get("opener") else start[k], title) for k, title in E["chapters"].items())
if E.get("opener"):  # the opener (a hook the owner recorded) is the first chapter, at 0:00
    marks.insert(0, (0.0, E.get("openerChapter", "The hook")))
assert marks and marks[0][0] == 0.0, "the first chapter starts at 0:00"
for (a, _), (b, _) in zip(marks, marks[1:]):
    assert b - a >= 10, "a chapter under 10 s"
out = "\n\n".join(E["description"]) + "\n\nChapters\n" + "\n".join(f"{mm(a)} {title}" for a, title in marks) + "\n"
open(sys.argv[3], "w").write(out)
print(out)

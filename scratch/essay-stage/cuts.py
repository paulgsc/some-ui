"""Where each cutaway lands: the phrase it starts on, in the essay's time, for how long, and the file
shown. A cutaway is a still (stills.mjs), a clip, or the demo day (demo.py), which fills its turn.
Usage: python cuts.py <essay.json> <cut.json> <out cuts.json>   (run from the essay's folder)"""
import json, os, re, sys
E = json.load(open(sys.argv[1]))
C = json.load(open(sys.argv[2]))
n = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())
seq = []
for t in C["turns"]:
    for p in t["pieces"]:
        for w, s, e in p["words"]:
            seq.append((n(w), p["t0"] + max(0, s - p["a"]) / p["f"], t["n"]))
flat = [s[0] for s in seq]
M = E.get("media", {})


def file_of(kind, name):
    if kind == "still":
        return os.path.join(M.get("extraStills", {}).get(name, M["stills"]), name + ".png")
    return os.path.join(M["clips"], name + ".mp4")


out = []
# A still's window: the cutaway's own fifth item, else essay.json media.window, else compose.py's default.
for phrase, kind, name, dur, *win in E.get("cutaways", []):  # [phrase it starts on, still | clip, name, seconds, window?]
    if phrase.startswith("@turn:"):  # "@turn:0+12": a turn's start plus seconds (the opener's visuals, say)
        n_, off = phrase[6:].split("+")
        tt = next(t for t in C["turns"] if str(t["n"]) == n_)
        c = {"at": round(tt["pieces"][0]["t0"] + float(off), 2), "dur": dur, "kind": kind, "name": name,
             "file": file_of(kind, name), "turn": tt["n"], "phrase": phrase}
        if win or M.get("window"):
            c["win"] = win[0] if win else M["window"]
        out.append(c)
        continue
    if phrase.startswith("@"):  # "@t003": on a synthetic line, from its start, for its length (dur None)
        tt = next(t for t in C["turns"] if t.get("file", "").endswith(f"/{phrase[1:]}.wav"))
        p = tt["pieces"][0]
        c = {"at": round(p["t0"] - 0.2, 2), "dur": dur or round(p["t1"] - p["t0"] + 0.6, 2), "kind": kind, "name": name,
             "file": file_of(kind, name), "turn": tt["n"], "phrase": phrase}
        if win or M.get("window"):
            c["win"] = win[0] if win else M["window"]
        out.append(c)
        continue
    target = "".join(n(x) for x in phrase.split())
    hit = None
    for i in range(len(flat)):
        j, buf = i, ""
        while j < len(flat) and len(buf) < len(target):
            buf += flat[j]
            j += 1
        if buf == target:
            hit = i
            break
    if hit is None:
        raise SystemExit("a cutaway's phrase is not in the kept words")
    c = {"at": round(seq[hit][1] - 0.2, 2), "dur": dur, "kind": kind, "name": name, "file": file_of(kind, name), "turn": seq[hit][2], "phrase": phrase}
    if win or M.get("window"):
        c["win"] = win[0] if win else M["window"]
    out.append(c)
# The demo day fills its turn, in a window of its own (a portrait one keeps the narrator in view).
for t in C["turns"]:
    if t["who"] == "demo":
        p = t["pieces"][0]
        d = E["demo"]
        out.append({"at": p["t0"], "dur": round(p["t1"] - p["t0"], 2), "kind": "promo", "name": "demo", "file": d["clip"], "turn": t["n"], "phrase": "(demo)",
                    "speed": 1, "win": d["window"], "tag": d["tag"]})
out.sort(key=lambda c: c["at"])
for a, b in zip(out, out[1:]):  # one at a time: each ends before the next begins
    if a["at"] + a["dur"] > b["at"] - 0.3:
        a["dur"] = round(b["at"] - 0.3 - a["at"], 2)
json.dump(out, open(sys.argv[3], "w"), indent=0)
print("cutaways", len(out), "seconds", round(sum(c["dur"] for c in out), 1), "of", C["dur"])

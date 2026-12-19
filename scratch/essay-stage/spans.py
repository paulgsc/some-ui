"""Voice spans from words.json: runs of one speaker's words (gap < 1.2 s), padded 0.1 s, one list per
speaker label diarize.py gave (-1, a word no window settled, is left out), plus the gaps between.
Usage: python spans.py words.json spans.json"""
import json, sys
W = json.load(open(sys.argv[1]))["words"]
out = {"gaps": []}
cur = None
for w in W:
    k = str(w["who"])
    if k == "-1":
        continue
    a, b = w["startMs"] / 1000, w["endMs"] / 1000
    out.setdefault(k, [])
    if cur and cur[0] == k and a - cur[2] < 1.2:
        cur[2] = b
    else:
        cur = [k, a, b]
        out[k].append(cur)
for k in [k for k in out if k != "gaps"]:
    out[k] = [[round(max(0, a - 0.1), 2), round(b + 0.1, 2)] for _, a, b in out[k]]
allw = sorted((w["startMs"] / 1000, w["endMs"] / 1000) for w in W)
for (a0, b0), (a1, b1) in zip(allw, allw[1:]):
    if a1 - b0 > 2.0:
        out["gaps"].append([round(b0 + 0.4, 2), round(a1 - 0.4, 2)])
json.dump(out, open(sys.argv[2], "w"))
print({k: (len(v), round(sum(b - a for a, b in v), 1)) for k, v in out.items()})
